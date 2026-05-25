import { formatPhone } from './sms'
import type { BusinessConfig } from '../types'

interface LeadSummary {
  id: string
  callerPhone: string
  callerName: string | null
  serviceNeeded: string | null
  urgency: string | null
  location: string | null
}

export async function sendNotificationEmail(ownerEmail: string, business: BusinessConfig, lead: LeadSummary): Promise<void> {
  const urgencyEmoji: Record<string, string> = { emergency: '🚨', soon: '⚡', flexible: '📋' }
  const emoji = urgencyEmoji[lead.urgency ?? 'flexible'] ?? '📋'
  const appUrl = process.env.APP_URL ?? 'https://app.moonstepsconnect.com'

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM ?? 'notifications@moonstepsconnect.com',
      to: ownerEmail,
      subject: `${emoji} New lead — ${lead.callerName ?? formatPhone(lead.callerPhone)}`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1a1a1a">
          <div style="background:#1B4FD8;border-radius:12px 12px 0 0;padding:20px 24px">
            <p style="color:#93b4ff;margin:0 0 4px;font-size:13px">${business.name}</p>
            <h2 style="color:#fff;margin:0;font-size:20px">${emoji} New Lead Recovered</h2>
          </div>
          <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;padding:24px">
            <table style="width:100%;border-collapse:collapse;font-size:14px">
              <tr><td style="padding:8px 0;color:#6b7280;width:130px">Name</td><td style="padding:8px 0;font-weight:500">${lead.callerName ?? '—'}</td></tr>
              <tr style="border-top:1px solid #f1f3f9"><td style="padding:8px 0;color:#6b7280">Phone</td><td style="padding:8px 0"><a href="tel:${lead.callerPhone}" style="color:#1B4FD8">${formatPhone(lead.callerPhone)}</a></td></tr>
              <tr style="border-top:1px solid #f1f3f9"><td style="padding:8px 0;color:#6b7280">Service</td><td style="padding:8px 0">${lead.serviceNeeded ?? '—'}</td></tr>
              <tr style="border-top:1px solid #f1f3f9"><td style="padding:8px 0;color:#6b7280">Urgency</td><td style="padding:8px 0;text-transform:capitalize">${emoji} ${lead.urgency ?? '—'}</td></tr>
              <tr style="border-top:1px solid #f1f3f9"><td style="padding:8px 0;color:#6b7280">Location</td><td style="padding:8px 0">${lead.location ?? '—'}</td></tr>
            </table>
            <a href="${appUrl}/conversations/${lead.id}" style="display:inline-block;margin-top:20px;background:#1B4FD8;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:500">View conversation →</a>
          </div>
        </div>
      `,
    }),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Resend error: ${res.status} ${text}`)
  }
}

export async function sendGoLiveEmail(email: string, businessName: string, phoneNumber: string): Promise<void> {
  const appUrl = process.env.APP_URL ?? 'https://app.moonstepsconnect.com'
  const { formatPhone } = await import('./sms')

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM ?? 'hello@moonstepsconnect.com',
      to: email,
      subject: `${businessName} is live — you're all set`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1a1a1a">
          <div style="background:#1B4FD8;border-radius:12px 12px 0 0;padding:24px">
            <h2 style="color:#fff;margin:0;font-size:20px">You're live 🎉</h2>
            <p style="color:#93b4ff;margin:6px 0 0;font-size:14px">${businessName}</p>
          </div>
          <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;padding:28px">
            <p style="font-size:15px;line-height:1.6;margin-bottom:20px">Every missed call on <strong>${formatPhone(phoneNumber)}</strong> will now get a follow-up text within seconds.</p>
            <a href="${appUrl}/dashboard" style="display:inline-block;background:#1B4FD8;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:500">Go to your dashboard →</a>
          </div>
        </div>
      `,
    }),
  })
}
