import Anthropic from '@anthropic-ai/sdk'
import { LeadDataSchema, type LeadData } from '../types'

export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'collect_lead_data',
    description: 'Record lead info as you learn it. Call incrementally — do not wait until you have everything.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: "Customer's name" },
        service: { type: 'string', description: 'Service they need' },
        urgency: { type: 'string', enum: ['emergency', 'soon', 'flexible'] },
        location: { type: 'string', description: 'Address or zip code' },
        callbackPreference: { type: 'string', description: 'When they want a callback' },
        additionalNotes: { type: 'string', description: 'Any other relevant details' },
      },
      required: [],
    },
  },
  {
    name: 'send_booking_link',
    description: 'Send the booking link. Only call once, only when customer is ready to schedule.',
    input_schema: {
      type: 'object',
      properties: { context: { type: 'string', description: 'Why sending now' } },
      required: ['context'],
    },
  },
  {
    name: 'request_human_handoff',
    description: 'Signal that a human needs to take over.',
    input_schema: {
      type: 'object',
      properties: {
        reason: { type: 'string', enum: ['customer_requested','angry_or_distressed','outside_scope','max_turns_reached','complex_situation'] },
        notes: { type: 'string', description: 'Context for the human taking over' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'mark_conversation_complete',
    description: 'Mark conversation done and stop the AI loop.',
    input_schema: {
      type: 'object',
      properties: {
        outcome: { type: 'string', enum: ['lead_qualified','booking_sent','callback_scheduled','not_interested','wrong_number'] },
        summary: { type: 'string', description: 'One sentence summary for the business owner' },
      },
      required: ['outcome', 'summary'],
    },
  },
  {
    name: 'detect_spam',
    description: 'Flag as spam or opt-out. Use for STOP/UNSUBSCRIBE keywords, gibberish, or confirmed wrong number.',
    input_schema: {
      type: 'object',
      properties: { reason: { type: 'string', enum: ['opt_out_keyword','gibberish','automated_reply','wrong_number_confirmed'] } },
      required: ['reason'],
    },
  },
]

export interface ToolResults {
  leadDataUpdates: Partial<LeadData>
  shouldHandoff: boolean
  handoffReason?: string
  shouldComplete: boolean
  completionOutcome?: string
  bookingLinkSent: boolean
  isSpam: boolean
  toolsUsed: string[]
}

export function processToolCalls(toolUses: Anthropic.ToolUseBlock[]): ToolResults {
  const results: ToolResults = {
    leadDataUpdates: {}, shouldHandoff: false, shouldComplete: false,
    bookingLinkSent: false, isSpam: false, toolsUsed: [],
  }

  for (const tool of toolUses) {
    results.toolsUsed.push(tool.name)
    const input = tool.input as Record<string, unknown>

    switch (tool.name) {
      case 'collect_lead_data': {
        const parsed = LeadDataSchema.safeParse(input)
        if (parsed.success) {
          const d = parsed.data
          if (d.name) results.leadDataUpdates.name = d.name
          if (d.service) results.leadDataUpdates.service = d.service
          if (d.urgency) results.leadDataUpdates.urgency = d.urgency
          if (d.location) results.leadDataUpdates.location = d.location
          if (d.callbackPreference) results.leadDataUpdates.callbackPreference = d.callbackPreference
          if (d.additionalNotes) results.leadDataUpdates.additionalNotes = d.additionalNotes
        }
        break
      }
      case 'send_booking_link': results.bookingLinkSent = true; break
      case 'request_human_handoff': results.shouldHandoff = true; results.handoffReason = input.reason as string; break
      case 'mark_conversation_complete': results.shouldComplete = true; results.completionOutcome = input.outcome as string; break
      case 'detect_spam': results.isSpam = true; break
    }
  }
  return results
}

export function buildToolResultMessages(toolUses: Anthropic.ToolUseBlock[], results: ToolResults, bookingLink: string | null): Anthropic.ToolResultBlockParam[] {
  return toolUses.map(tool => {
    let content = 'OK'
    if (tool.name === 'collect_lead_data') content = `Recorded: ${JSON.stringify(results.leadDataUpdates)}`
    if (tool.name === 'send_booking_link') content = bookingLink ? `Append this to reply: ${bookingLink}` : 'No booking link configured — offer callback instead'
    if (tool.name === 'request_human_handoff') content = 'Handoff requested. Send your final message now.'
    if (tool.name === 'mark_conversation_complete') content = `Done. Outcome: ${results.completionOutcome}`
    if (tool.name === 'detect_spam') content = 'Spam flagged. No reply needed.'
    return { type: 'tool_result' as const, tool_use_id: tool.id, content }
  })
}
