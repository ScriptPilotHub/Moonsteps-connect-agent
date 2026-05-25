import { createClient } from '@supabase/supabase-js'
import type { ConversationState, ConversationMessage, BusinessConfig, LeadData } from '../types'

function db() {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

export async function loadBusinessByPhone(phone: string): Promise<BusinessConfig | null> {
  const { data } = await db()
    .from('businesses')
    .select(`id, name, industry, city, timezone, real_phone_number, twilio_forwarding_number,
             twilio_number_sid, caller_id_verified, booking_link,
             business_configs (tone, ai_enabled, max_ai_turns, handoff_message, hours,
               services, faqs, after_hours_enabled, after_hours_message, emergency_available,
               emergency_message, first_response_template, follow_up_template)`)
    .eq('phone_number', phone)
    .eq('is_active', true)
    .single()

  if (!data) return null
  const cfg = (data as any).business_configs ?? {}

  return {
    id: data.id, name: data.name, industry: data.industry,
    city: data.city ?? '', timezone: data.timezone,
    real_phone_number: data.real_phone_number,
    twilio_forwarding_number: data.twilio_forwarding_number,
    twilio_number_sid: data.twilio_number_sid,
    caller_id_verified: data.caller_id_verified,
    booking_link: data.booking_link,
    tone: cfg.tone ?? 'friendly',
    services: cfg.services ?? [],
    hours: cfg.hours ?? {},
    faqs: cfg.faqs ?? [],
    after_hours_enabled: cfg.after_hours_enabled ?? true,
    after_hours_message: cfg.after_hours_message ?? null,
    emergency_available: cfg.emergency_available ?? false,
    emergency_message: cfg.emergency_message ?? null,
    handoff_message: cfg.handoff_message ?? null,
    max_ai_turns: cfg.max_ai_turns ?? 6,
    first_response_template: cfg.first_response_template ?? null,
    follow_up_template: cfg.follow_up_template ?? null,
    ai_enabled: cfg.ai_enabled ?? true,
  }
}

export async function loadConversationState(callerPhone: string, businessPhone: string): Promise<ConversationState | null> {
  const { data: conversations } = await db()
    .from('conversations')
    .select(`*, businesses!inner(phone_number, twilio_forwarding_number)`)
    .eq('caller_phone', callerPhone)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)

  const conversation = (conversations ?? []).find((c: any) =>
    c.businesses?.twilio_forwarding_number === businessPhone ||
    c.businesses?.phone_number === businessPhone
  )
  if (!conversation) return null

  const { data: messages } = await db()
    .from('messages')
    .select('direction, body, sent_by, created_at')
    .eq('conversation_id', conversation.id)
    .order('created_at', { ascending: true })

  const conversationMessages: ConversationMessage[] = (messages ?? []).map((m: any) => ({
    role: m.direction === 'inbound' ? 'user' : 'assistant',
    content: m.body,
    sentBy: m.sent_by,
    timestamp: new Date(m.created_at),
  }))

  return {
    id: conversation.id,
    businessId: conversation.business_id,
    callerPhone: conversation.caller_phone,
    callerName: conversation.caller_name,
    status: conversation.status,
    turnCount: conversation.turn_count,
    aiActive: conversation.ai_active,
    missedCallAt: new Date(conversation.missed_call_at),
    firstReplyAt: conversation.first_reply_at ? new Date(conversation.first_reply_at) : null,
    lastMessageAt: new Date(conversation.last_message_at),
    messages: conversationMessages,
    leadData: {
      name: conversation.caller_name ?? undefined,
      service: conversation.service_needed ?? undefined,
      urgency: conversation.urgency ?? undefined,
      location: conversation.location ?? undefined,
      callbackPreference: conversation.callback_preference ?? undefined,
    },
  }
}

export async function saveInboundMessage(conversationId: string, businessId: string, body: string): Promise<void> {
  const now = new Date().toISOString()
  await db().from('messages').insert({ conversation_id: conversationId, business_id: businessId, direction: 'inbound', body, sent_by: 'customer', created_at: now })
  await db().from('conversations').update({ first_reply_at: now, last_message_at: now }).eq('id', conversationId).is('first_reply_at', null)
  await db().from('conversations').update({ last_message_at: now }).eq('id', conversationId)
}

export async function saveOutboundMessage(conversationId: string, businessId: string, body: string, sentBy: string, twilioSid?: string): Promise<void> {
  await db().from('messages').insert({
    conversation_id: conversationId, business_id: businessId,
    direction: 'outbound', body, sent_by: sentBy,
    twilio_sid: twilioSid ?? null,
    twilio_status: twilioSid ? 'sent' : null,
    created_at: new Date().toISOString(),
  })
}

export async function updateConversationState(conversationId: string, updates: {
  status?: string; aiActive?: boolean; turnCount?: number; callerName?: string;
  serviceNeeded?: string; urgency?: string; location?: string; callbackPreference?: string
}): Promise<void> {
  const dbUpdates: Record<string, unknown> = { last_message_at: new Date().toISOString(), last_ai_message_at: new Date().toISOString() }
  if (updates.status !== undefined) dbUpdates.status = updates.status
  if (updates.aiActive !== undefined) dbUpdates.ai_active = updates.aiActive
  if (updates.turnCount !== undefined) dbUpdates.turn_count = updates.turnCount
  if (updates.callerName) dbUpdates.caller_name = updates.callerName
  if (updates.serviceNeeded) dbUpdates.service_needed = updates.serviceNeeded
  if (updates.urgency) dbUpdates.urgency = updates.urgency
  if (updates.location) dbUpdates.location = updates.location
  if (updates.callbackPreference) dbUpdates.callback_preference = updates.callbackPreference
  await db().from('conversations').update(dbUpdates).eq('id', conversationId)
}

export async function upsertLead(conversationId: string, businessId: string, phone: string, leadData: Partial<LeadData>, score: number): Promise<void> {
  await db().from('leads').upsert({
    conversation_id: conversationId, business_id: businessId, phone,
    name: leadData.name ?? null, service_needed: leadData.service ?? null,
    urgency: leadData.urgency ?? null, location: leadData.location ?? null,
    notes: leadData.additionalNotes ?? null, score, status: 'new',
  }, { onConflict: 'conversation_id' })
  await db().from('usage_events').insert({ business_id: businessId, event_type: 'lead_recovered' })
}

export async function createConversation(businessId: string, callerPhone: string): Promise<string> {
  const { data } = await db().from('conversations').insert({
    business_id: businessId, caller_phone: callerPhone,
    missed_call_at: new Date().toISOString(), status: 'active', ai_active: true, turn_count: 0,
  }).select('id').single()
  await db().from('usage_events').insert({ business_id: businessId, event_type: 'missed_call_handled' })
  return data!.id
}

export async function getOwnerEmail(businessId: string): Promise<string | null> {
  const { data: business } = await db().from('businesses').select('owner_id').eq('id', businessId).single()
  if (!business?.owner_id) return null
  const { data: user } = await db().auth.admin.getUserById(business.owner_id)
  return user?.user?.email ?? null
}
