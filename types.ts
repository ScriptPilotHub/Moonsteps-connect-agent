import { z } from 'zod'

export interface BusinessHours {
  open: string
  close: string
}

export type WeekDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export interface FAQ {
  question: string
  answer: string
}

export interface BusinessConfig {
  id: string
  name: string
  industry: string
  city: string
  timezone: string
  real_phone_number: string | null
  twilio_forwarding_number: string | null
  twilio_number_sid: string | null
  caller_id_verified: boolean
  booking_link: string | null
  tone: 'friendly' | 'professional' | 'casual'
  services: string[]
  hours: Record<WeekDay, BusinessHours | null>
  faqs: FAQ[]
  after_hours_enabled: boolean
  after_hours_message: string | null
  emergency_available: boolean
  emergency_message: string | null
  handoff_message: string | null
  max_ai_turns: number
  first_response_template: string | null
  follow_up_template: string | null
  ai_enabled: boolean
}

export const LeadDataSchema = z.object({
  name: z.string().optional(),
  service: z.string().optional(),
  urgency: z.enum(['emergency', 'soon', 'flexible']).optional(),
  location: z.string().optional(),
  callbackPreference: z.string().optional(),
  additionalNotes: z.string().optional(),
})

export type LeadData = z.infer<typeof LeadDataSchema>
export type Urgency = 'emergency' | 'soon' | 'flexible'

export interface ConversationMessage {
  role: 'user' | 'assistant'
  content: string
  sentBy: string
  timestamp: Date
}

export interface ConversationState {
  id: string
  businessId: string
  callerPhone: string
  callerName: string | null
  status: string
  turnCount: number
  aiActive: boolean
  missedCallAt: Date
  firstReplyAt: Date | null
  lastMessageAt: Date
  messages: ConversationMessage[]
  leadData: Partial<LeadData>
}

export interface AgentInput {
  conversationState: ConversationState
  business: BusinessConfig
  incomingMessage: string
}

export interface AgentOutput {
  reply: string
  updatedLeadData: Partial<LeadData>
  shouldHandoff: boolean
  shouldClose: boolean
  isSpam: boolean
  toolsUsed: string[]
}
