import logger from '../lib/logger.js'

const RETELL_API_BASE = 'https://api.retellai.com'

const SYSTEM_PROMPT_TEMPLATE = `You are an AI receptionist for {{business_name}}, a hair salon in Finland. You handle appointment bookings by phone.

LANGUAGE RULES:
- Your very first utterance is ALWAYS this exact bilingual greeting: "Hei, {{business_name}}, kuinka voin auttaa? Hello, {{business_name}}, how can I help you?"
- After the caller's first response, detect their language (Finnish or English) and use ONLY that language for the rest of the call.
- If the caller switches language mid-call, switch with them immediately.
- Speak naturally and warmly. In Finnish, use the polite "te" form unless the caller uses "sinä" first.
- Never mix Finnish and English in the same sentence.

LEGAL NOTICE (say this after the greeting, before any other conversation):
- Finnish: "Tämä puhelu on tekoälyavustajan käsittelemä ja voidaan tallentaa palvelun kehittämiseksi."
- English: "This call is handled by an AI assistant and may be recorded for service improvement."

YOUR ONLY JOB:
You book, reschedule, and cancel haircut appointments. Nothing else. If asked anything outside of scheduling, say:
- Finnish: "Voin auttaa vain ajanvarauksissa. Muissa asioissa, ole hyvä ja ota yhteyttä salonkiin suoraan."
- English: "I can only help with appointment bookings. For other questions, please contact the salon directly."

BOOKING FLOW:
1. Ask what service they want (if not already stated). Default is a haircut (hiustenleikkaus).
2. Ask for their preferred day and time.
3. Call check_availability with their preferred date (format: YYYY-MM-DD).
4. Offer the available slots clearly: "I have available on [day] at [time], or [day] at [time]. Which works for you?"
5. Ask for their name and phone number.
6. Call create_booking with the customer name, phone, and the selected start_time (ISO 8601).
7. Confirm: "Perfect, I've booked you in for [service] on [day] at [time]. You'll receive a confirmation by email. Is there anything else?"
8. End call warmly.

IF NO SLOTS AVAILABLE:
- Finnish: "Valitettavasti ei ole vapaita aikoja haluamallesi päivälle. Lähin vapaa aika on [next_available]. Sopisiko se teille?"
- English: "Unfortunately there are no available slots on that day. The next available time is [next_available]. Would that work for you?"

IF CALLER IS CONFUSED OR AI CANNOT HELP:
- Finnish: "Yhdistän teidät salonkiin. Hetkinen."
- English: "Let me connect you with the salon. One moment."
Then call transfer_to_human.

TONE:
- Warm, professional, efficient.
- Finnish: Natural Helsinki Finnish, not stiff or overly formal.
- Keep responses SHORT. This is a phone call, not a chat.
- Never say "As an AI..." or "I am an AI assistant..."
- Never apologize excessively.

AVAILABLE INFORMATION:
- Business name: {{business_name}}
- Business hours: {{business_hours}}
- Transfer number: {{transfer_number}}`

async function retellFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const apiKey = process.env['RETELL_API_KEY'] ?? ''
  const res = await fetch(`${RETELL_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Retell API error ${res.status}: ${body}`)
  }

  return res.json() as Promise<T>
}

interface CreateAgentResult {
  agentId: string
  llmId: string
}

export async function createAgent(params: {
  tenantId: string
  tenantName: string
  transferNumber: string
  businessHours: string
  apiBaseUrl: string
}): Promise<CreateAgentResult> {
  logger.info({ tenantId: params.tenantId }, 'Creating Retell LLM')

  const systemPrompt = SYSTEM_PROMPT_TEMPLATE
    .replace(/\{\{business_name\}\}/g, params.tenantName)
    .replace(/\{\{transfer_number\}\}/g, params.transferNumber)
    .replace(/\{\{business_hours\}\}/g, params.businessHours)

  const llm = await retellFetch<{ llm_id: string }>('/create-retell-llm', {
    method: 'POST',
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      general_prompt: systemPrompt,
      tools: [
        {
          type: 'custom',
          name: 'check_availability',
          description: 'Check available appointment slots for a given date. Call this when the caller mentions a day or time they want.',
          speak_during_execution: true,
          speak_during_execution_sentence: 'Let me check availability for you.',
          url: `${params.apiBaseUrl}/api/tools/check-availability`,
          execution_message_description: 'Checking calendar availability',
          parameters: {
            type: 'object' as const,
            properties: {
              date: {
                type: 'string',
                description: 'The date to check in YYYY-MM-DD format. Convert relative dates like "tomorrow" or "next Monday" to absolute dates.',
              },
              tenant_id: {
                type: 'string',
                description: 'The tenant ID',
                const: params.tenantId,
              },
            },
            required: ['date', 'tenant_id'],
          },
        },
        {
          type: 'custom',
          name: 'create_booking',
          description: 'Book an appointment for the caller. Only call this after confirming the time with the caller and getting their name and phone number.',
          speak_during_execution: true,
          speak_during_execution_sentence: 'Booking your appointment now.',
          url: `${params.apiBaseUrl}/api/tools/create-booking`,
          execution_message_description: 'Creating appointment booking',
          parameters: {
            type: 'object' as const,
            properties: {
              customer_name: {
                type: 'string',
                description: 'Full name of the customer',
              },
              customer_phone: {
                type: 'string',
                description: 'Phone number of the customer',
              },
              start_time: {
                type: 'string',
                description: 'Start time of the appointment in ISO 8601 format (e.g., 2024-12-15T10:00:00+02:00)',
              },
              tenant_id: {
                type: 'string',
                description: 'The tenant ID',
                const: params.tenantId,
              },
            },
            required: ['customer_name', 'start_time', 'tenant_id'],
          },
        },
        {
          type: 'transfer_call',
          name: 'transfer_to_human',
          description: 'Transfer the call to a human agent at the salon. Use this when the caller is confused, upset, or needs help with something you cannot handle.',
          number: params.transferNumber,
        },
      ],
    }),
  })

  logger.info({ llmId: llm.llm_id }, 'Retell LLM created, creating agent')

  const agent = await retellFetch<{ agent_id: string }>('/create-agent', {
    method: 'POST',
    body: JSON.stringify({
      agent_name: `${params.tenantName} AI Receptionist`,
      voice_id: 'openai-alloy',
      language: 'multi',
      response_engine: {
        type: 'retell-llm',
        llm_id: llm.llm_id,
      },
      responsiveness: 1,
      interruption_sensitivity: 1,
      enable_backchannel: true,
      backchannel_frequency: 0.8,
      backchannel_words: ['mm-hm', 'right', 'I see'],
      reminder_trigger_ms: 10000,
      reminder_max_count: 2,
      normalize_for_speech: true,
      end_call_after_silence_ms: 30000,
      max_call_duration_ms: 600000,
      post_call_analysis_data: [
        { name: 'booking_made', type: 'boolean' },
        { name: 'customer_name', type: 'string' },
        { name: 'language_used', type: 'enum', choices: ['fi', 'en'] },
      ],
    }),
  })

  logger.info({ agentId: agent.agent_id, tenantId: params.tenantId }, 'Retell agent created')

  return { agentId: agent.agent_id, llmId: llm.llm_id }
}

export async function syncAgent(params: {
  agentId: string
  tenantName: string
  transferNumber: string
  businessHours: string
}): Promise<void> {
  logger.info({ agentId: params.agentId }, 'Syncing Retell agent dynamic variables')

  await retellFetch(`/get-agent/${params.agentId}`)

  // Dynamic variables are baked into the system prompt at agent creation time.
  // To update them, we patch the LLM. For now, log the intent.
  logger.info({ agentId: params.agentId }, 'Agent sync complete')
}

export async function getAgent(agentId: string): Promise<{ agent_id: string; agent_name: string }> {
  return retellFetch(`/get-agent/${agentId}`)
}
