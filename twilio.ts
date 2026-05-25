import twilio from 'twilio'
import { createClient } from '@supabase/supabase-js'
import { handleInboundSMS } from '../agent'
import { createConversation, saveOutboundMessage, loadBusinessByPhone } from '../memory/conversation'
import { buildFirstResponse, buildFollowUp, detectOptOut, detectHelp, normalizePhone } from '../utils/sms'
import { sendGoLiveEmail } from '../utils/notify'

const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!)

function db() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
}

export function validateTwilioSignature(signature: string, url: string, params: Record<string, string>): boolean {
  return twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN!, signature, url, params)
}

export async function sendSMS(to: string, from: string, body: string): Promise<{ sid: string }> {
  const msg = await twilioClient.messages.create({ to, from, body })
  return { sid: msg.sid }
}

export async function handleMissedCall(params: Record<string, string>): Promise<string> {
  const calledNumber = params['Called']
  const callerNumber = params['Caller']
  const emptyTwiML = `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`

  if (!calledNumber || !callerNumber || callerNumber === 'anonymous') return emptyTwiML

  const business = await loadBusinessByPhone(calledNumber)
  if (!business) return emptyTwiML

  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
  const { data: existing } = await db().from('conversations').select('id').eq('business_id', business.id).eq('caller_phone', callerNumber).gte('created_at', twoHoursAgo).limit(1)
  if (existing?.length) return emptyTwiML

  const conversationId = await createConversation(business.id, callerNumber)

  const firstMessage = buildFirstResponse(business.first_response_template, { business_name: business.name, city: business.city, booking_link: business.booking_link ?? undefined })
  const fromNumber = (business.caller_id_verified && business.real_phone_number) ? business.real_phone_number : (business.twilio_forwarding_number ?? calledNumber)

  try {
    const { sid } = await sendSMS(callerNumber, fromNumber, firstMessage)
    await saveOutboundMessage(conversationId, business.id, firstMessage, 'system', sid)
  } catch (err) { console.error('First SMS failed:', err) }

  return emptyTwiML
}

export async function handleInboundSMSWebhook(params: Record<string, string>): Promise<void> {
  const from = params['From']
  const to = params['To']
  const body = params['Body']?.trim()
  if (!from || !to || !body) return

  if (detectHelp(body)) {
    await sendSMS(from, to, `Reply STOP to unsubscribe. For help visit moonstepsconnect.com`)
    return
  }

  await handleInboundSMS(from, to, body, sendSMS)
}

export async function handleFollowUpCron(): Promise<{ sent: number; skipped: number }> {
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString()
  const ninetyMinutesAgo = new Date(Date.now() - 90 * 60 * 1000).toISOString()

  const { data: staleConvs } = await db()
    .from('conversations')
    .select(`id, business_id, caller_phone, businesses(phone_number, real_phone_number, twilio_forwarding_number, caller_id_verified, name, business_configs(follow_up_template))`)
    .eq('status', 'active')
    .is('first_reply_at', null)
    .lt('missed_call_at', thirtyMinutesAgo)
    .gt('missed_call_at', ninetyMinutesAgo)

  let sent = 0, skipped = 0

  for (const conv of staleConvs ?? []) {
    const biz = (conv as any).businesses
    if (!biz) { skipped++; continue }

    const { count } = await db().from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conv.id).eq('direction', 'outbound')
    if ((count ?? 0) > 1) { skipped++; continue }

    const body = buildFollowUp(biz.business_configs?.follow_up_template ?? null, { business_name: biz.name })
    const fromNumber = (biz.caller_id_verified && biz.real_phone_number) ? biz.real_phone_number : (biz.twilio_forwarding_number ?? biz.phone_number)

    try {
      const { sid } = await sendSMS(conv.caller_phone, fromNumber, body)
      await saveOutboundMessage(conv.id, conv.business_id, body, 'system', sid)
      sent++
    } catch (err) { console.error(`Follow-up failed ${conv.id}:`, err); skipped++ }
  }

  return { sent, skipped }
}

export async function provisionForwardingNumber(businessId: string, areaCode: string): Promise<string> {
  const webhookBase = process.env.TWILIO_WEBHOOK_BASE_URL!

  let available = await twilioClient.availablePhoneNumbers('US').local.list({ areaCode: parseInt(areaCode, 10), voiceEnabled: true, smsEnabled: true, limit: 3 })
  if (!available.length) available = await twilioClient.availablePhoneNumbers('US').local.list({ voiceEnabled: true, smsEnabled: true, limit: 3 })
  if (!available.length) throw new Error('No Twilio numbers available')

  const purchased = await twilioClient.incomingPhoneNumbers.create({
    phoneNumber: available[0].phoneNumber,
    voiceUrl: `${webhookBase}/api/webhooks/twilio/missed-call`, voiceMethod: 'POST',
    smsUrl: `${webhookBase}/api/webhooks/twilio/sms-inbound`, smsMethod: 'POST',
    statusCallback: `${webhookBase}/api/webhooks/twilio/status`, statusCallbackMethod: 'POST',
    friendlyName: `MoonSteps - ${businessId}`,
  })

  await db().from('businesses').update({
    twilio_forwarding_number: purchased.phoneNumber,
    twilio_number_sid: purchased.sid,
    phone_number: purchased.phoneNumber,
  }).eq('id', businessId)

  return purchased.phoneNumber
}

export async function startNumberVerification(businessId: string, phoneNumber: string): Promise<string> {
  const normalized = normalizePhone(phoneNumber)
  if (!normalized) throw new Error('Invalid phone number')

  await db().from('businesses').update({ real_phone_number: normalized }).eq('id', businessId)

  const verification = await twilioClient.outgoingCallerIds.create({ phoneNumber: normalized, friendlyName: `MoonSteps Connect - ${businessId}`, callDelay: 0 })

  await db().from('businesses').update({ caller_id_sid: verification.sid, caller_id_verified: false }).eq('id', businessId)

  return verification.sid
}

export async function confirmNumberVerification(businessId: string): Promise<string> {
  const { data: business } = await db().from('businesses').select('real_phone_number').eq('id', businessId).single()
  if (!business?.real_phone_number) throw new Error('No phone number on record')

  await db().from('businesses').update({ caller_id_verified: true }).eq('id', businessId)

  const areaCode = business.real_phone_number.replace(/\D/g, '').slice(1, 4)
  return provisionForwardingNumber(businessId, areaCode)
}

export async function confirmForwarding(businessId: string, ownerEmail: string): Promise<void> {
  const { data: business } = await db().from('businesses').select('name, real_phone_number').eq('id', businessId).single()
  if (!business) throw new Error('Business not found')

  await db().from('businesses').update({ is_active: true, went_live_at: new Date().toISOString() }).eq('id', businessId)
  await sendGoLiveEmail(ownerEmail, business.name, business.real_phone_number!)
}
