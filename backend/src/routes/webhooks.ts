import { Hono } from 'hono'
import { createHmac, timingSafeEqual } from 'crypto'
import { eq } from 'drizzle-orm'
import { db, schema } from '../lib/db.js'
import { enqueueCall } from '../workers/callProcessor.js'
import logger from '../lib/logger.js'
import type { RetellWebhookPayload } from '../types/index.js'

const webhooksRouter = new Hono()

webhooksRouter.post('/retell', async (c) => {
  // Must read raw body before any framework parsing for correct HMAC
  const rawBody = await c.req.text()

  // 1. Verify HMAC signature
  const signature = c.req.header('x-retell-signature')
  if (!signature) {
    logger.warn({ path: '/webhooks/retell' }, 'Missing x-retell-signature header')
    return c.json({ error: 'Missing signature' }, 401)
  }

  const secret = process.env['RETELL_WEBHOOK_SECRET'] ?? ''
  const computed = createHmac('sha256', secret).update(rawBody).digest('hex')

  try {
    const sigBuffer = Buffer.from(signature, 'hex')
    const computedBuffer = Buffer.from(computed, 'hex')
    if (
      sigBuffer.length !== computedBuffer.length ||
      !timingSafeEqual(sigBuffer, computedBuffer)
    ) {
      logger.warn('Invalid webhook signature')
      return c.json({ error: 'Invalid signature' }, 401)
    }
  } catch {
    return c.json({ error: 'Invalid signature' }, 401)
  }

  // 2. Parse body
  let payload: RetellWebhookPayload
  try {
    payload = JSON.parse(rawBody) as RetellWebhookPayload
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400)
  }

  // 3. Only process call_analyzed events
  if (payload.event !== 'call_analyzed') {
    return c.json({ ok: true })
  }

  const callId = payload.call.call_id

  // 4. Idempotency check
  const existing = await db
    .select({ id: schema.webhookEvents.id })
    .from(schema.webhookEvents)
    .where(eq(schema.webhookEvents.eventId, callId))
    .limit(1)

  if (existing.length > 0) {
    logger.info({ callId }, 'Duplicate webhook, ignoring')
    return c.json({ ok: true })
  }

  // 5. Insert webhook event record (marks receipt before async processing)
  await db.insert(schema.webhookEvents).values({
    eventId: callId,
    eventType: payload.event,
    payload: payload as unknown as Record<string, unknown>,
  })

  // 6. Enqueue for async processing — non-blocking
  enqueueCall(payload)

  // 7. Return 200 immediately
  logger.info({ callId }, 'Webhook received and enqueued')
  return c.json({ ok: true })
})

export default webhooksRouter
