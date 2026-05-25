const OPT_OUT_KEYWORDS = new Set(['stop','stopall','unsubscribe','cancel','quit','end'])
const HELP_KEYWORDS = new Set(['help','info','information'])

export function detectOptOut(message: string): boolean {
  const normalized = message.trim().toLowerCase().replace(/[^a-z]/g, '')
  return OPT_OUT_KEYWORDS.has(normalized)
}

export function detectHelp(message: string): boolean {
  const normalized = message.trim().toLowerCase().replace(/[^a-z]/g, '')
  return HELP_KEYWORDS.has(normalized)
}

export function sanitizeForSMS(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/#{1,6}\s/g, '')
    .replace(/^[\s]*[-*•]\s/gm, '')
    .replace(/^\d+\.\s/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

export function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '')
}

export function buildFirstResponse(template: string | null, vars: { business_name: string; city?: string; booking_link?: string }): string {
  const tpl = template ?? `Hey! Sorry we missed your call to {{business_name}}. What can we help you with today?`
  return interpolate(tpl, { business_name: vars.business_name, city: vars.city ?? '', booking_link: vars.booking_link ?? '' })
}

export function buildFollowUp(template: string | null, vars: { business_name: string }): string {
  const tpl = template ?? `Just following up — we still want to help! What service were you looking for?`
  return interpolate(tpl, { business_name: vars.business_name })
}

export function normalizePhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return null
}

export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  const d = digits.length === 11 ? digits.slice(1) : digits
  if (d.length !== 10) return phone
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
}
