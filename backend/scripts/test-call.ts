/**
 * Fires a mock signed Retell post-call webhook at the local backend.
 * Usage: pnpm webhook:test [--outcome booked|no_slots] [--language fi|en] [--name "Customer Name"]
 */
import { createHmac } from 'crypto'
import type { RetellWebhookPayload } from '../src/types/index.js'

const args = process.argv.slice(2)
const get = (flag: string, fallback: string) => {
  const idx = args.indexOf(flag)
  return idx !== -1 ? (args[idx + 1] ?? fallback) : fallback
}

const outcome = get('--outcome', 'booked') as 'booked' | 'no_slots'
const language = get('--language', 'fi') as 'fi' | 'en'
const customerName = get('--name', language === 'fi' ? 'Matti Virtanen' : 'Sarah Johnson')
const targetUrl = get('--url', 'http://localhost:3001/webhooks/retell')

const callId = `test-${Date.now()}`
const now = Date.now()

const payload: RetellWebhookPayload = {
  event: 'call_analyzed',
  call: {
    call_id: callId,
    call_type: 'inbound',
    from_number: '+358401234567',
    to_number: process.env['DEMO_PHONE_NUMBER'] ?? '+15551234567',
    call_status: 'ended',
    start_timestamp: now - 240_000,
    end_timestamp: now,
    duration_ms: 240_000,
    transcript: language === 'fi'
      ? 'Hei, Salon Helmi, kuinka voin auttaa?... Haluaisin varata hiustenleikkauksen...'
      : 'Hello, Salon Helmi, how can I help you?... I would like to book a haircut...',
    transcript_object: [
      {
        role: 'agent',
        content: language === 'fi'
          ? 'Hei, Salon Helmi, kuinka voin auttaa? Hello, Salon Helmi, how can I help you?'
          : 'Hello, Salon Helmi, how can I help you?',
      },
      {
        role: 'user',
        content: language === 'fi'
          ? 'Haluaisin varata hiustenleikkauksen.'
          : 'I would like to book a haircut.',
      },
      {
        role: 'agent',
        content: language === 'fi'
          ? 'Selvä! Milloin sopisi teille?'
          : 'Of course! When would work for you?',
      },
      {
        role: 'user',
        content: language === 'fi' ? 'Huomenna aamupäivällä.' : 'Tomorrow morning.',
      },
      {
        role: 'agent',
        content: language === 'fi'
          ? outcome === 'booked'
            ? `Loistava valinta! Olen varannut teille ajan huomenna kello 10:00. Nähdään sitten, ${customerName}!`
            : 'Valitettavasti huomenna ei ole vapaita aikoja. Lähin vapaa aika on ylihuomenna.'
          : outcome === 'booked'
          ? `Great! I have booked you in for tomorrow at 10:00 AM. See you then, ${customerName}!`
          : 'Unfortunately there are no available slots tomorrow. The next available time is the day after.',
      },
    ],
    recording_url: undefined,
    call_analysis: {
      call_summary: outcome === 'booked'
        ? `Customer called to book a haircut. Successfully booked for ${customerName}.`
        : 'Customer called to book a haircut but no slots were available.',
      user_sentiment: 'positive',
      agent_sentiment: 'positive',
      call_successful: outcome === 'booked',
      custom_analysis_data: {
        booking_made: outcome === 'booked',
        customer_name: customerName,
        language_used: language,
      },
    },
  },
}

const rawBody = JSON.stringify(payload)
const secret = process.env['RETELL_WEBHOOK_SECRET'] ?? 'test-secret'
const signature = createHmac('sha256', secret).update(rawBody).digest('hex')

console.log(`\nFiring test webhook to: ${targetUrl}`)
console.log(`  Call ID:  ${callId}`)
console.log(`  Outcome:  ${outcome}`)
console.log(`  Language: ${language}`)
console.log(`  Customer: ${customerName}`)

const res = await fetch(targetUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-retell-signature': signature,
  },
  body: rawBody,
})

const body = await res.text()
console.log(`\nResponse: ${res.status} ${body}`)

if (res.ok) {
  console.log('\n✅ Webhook accepted. Check your database for the new call/booking record.')
  console.log('   (Processing is async — wait ~1 second for the worker to complete)\n')
} else {
  console.log('\n❌ Webhook rejected. Check the backend logs.\n')
  process.exit(1)
}
