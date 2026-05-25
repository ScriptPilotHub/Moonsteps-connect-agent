import type { LeadData } from '../types'

export function scoreLeadData(data: Partial<LeadData>): number {
  let score = 0
  if (data.name) score += 20
  if (data.service) score += 25
  if (data.urgency === 'emergency') score += 30
  else if (data.urgency === 'soon') score += 20
  else if (data.urgency === 'flexible') score += 10
  if (data.location) score += 15
  if (data.callbackPreference) score += 10
  return Math.min(score, 100)
}

export function isLeadQualified(data: Partial<LeadData>): boolean {
  return !!(data.name && data.service && data.urgency)
}
