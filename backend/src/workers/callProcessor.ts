import PQueue from 'p-queue'
import * as Sentry from '@sentry/node'
import { eq } from 'drizzle-orm'
import { db, schema } from '../lib/db.js'
import { sendBookingConfirmation } from '../services/email.js'
import logger from '../lib/logger.js'
import type { RetellWebhookPayload } from '../types/index.js'

const queue = new PQueue({ concurrency: 5 })

export function enqueueCall(payload: RetellWebhookPayload): void {
  void queue.add(() => processCall(payload))
}

async function processCall(payload: RetellWebhookPayload): Promise<void> {
  const { call } = payload
  const callId = call.call_id

  try {
    // Resolve tenant from the dialed number
    const [tenant] = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.retellPhoneNumber, call.to_number))
      .limit(1)

    if (!tenant) {
      logger.error({ callId, toNumber: call.to_number }, 'No tenant found for dialed number')
      await markFailed(callId, `No tenant found for number ${call.to_number}`)
      return
    }

    const analysis = call.call_analysis
    const customData = analysis?.custom_analysis_data
    const bookingMade = customData?.booking_made ?? false
    const customerName = customData?.customer_name ?? null
    const languageUsed = customData?.language_used
    const durationSeconds = Math.round(call.duration_ms / 1000)
    const language: 'fi' | 'en' | 'unknown' =
      languageUsed === 'fi' || languageUsed === 'en' ? languageUsed : 'unknown'

    // Write call record
    const [insertedCall] = await db
      .insert(schema.calls)
      .values({
        tenantId: tenant.id,
        retellCallId: callId,
        callerNumber: call.from_number,
        durationSeconds,
        languageDetected: language,
        outcome: bookingMade ? 'booked' : 'no_slots',
        transcript: call.transcript_object,
        recordingUrl: call.recording_url ?? null,
      })
      .returning()

    if (!insertedCall) {
      throw new Error('Failed to insert call record')
    }

    // Update tenant usage
    await db
      .update(schema.tenants)
      .set({
        minutesUsedThisCycle: tenant.minutesUsedThisCycle + Math.ceil(durationSeconds / 60),
      })
      .where(eq(schema.tenants.id, tenant.id))

    // The booking record was already created by the create_booking tool route
    // during the live call. Here we link it to this call record.
    if (bookingMade && customerName) {
      const [existingBooking] = await db
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.tenantId, tenant.id))
        .orderBy(schema.bookings.createdAt)
        .limit(1)

      if (existingBooking && !existingBooking.callId) {
        await db
          .update(schema.bookings)
          .set({ callId: insertedCall.id })
          .where(eq(schema.bookings.id, existingBooking.id))

        if (!existingBooking.confirmationEmailSent) {
          await sendBookingConfirmation(existingBooking, tenant, language === 'unknown' ? 'en' : language)

          await db
            .update(schema.bookings)
            .set({ confirmationEmailSent: true })
            .where(eq(schema.bookings.id, existingBooking.id))
        }
      }
    }

    // Mark webhook event as processed
    await db
      .update(schema.webhookEvents)
      .set({ processed: true, processedAt: new Date() })
      .where(eq(schema.webhookEvents.eventId, callId))

    logger.info({ callId, tenantId: tenant.id, bookingMade, durationSeconds }, 'Call processed')
  } catch (error) {
    Sentry.captureException(error, { extra: { callId } })
    logger.error({ callId, error }, 'Failed to process call')
    await markFailed(callId, error instanceof Error ? error.message : String(error))
  }
}

async function markFailed(callId: string, errorMessage: string): Promise<void> {
  try {
    await db
      .update(schema.webhookEvents)
      .set({ error: errorMessage })
      .where(eq(schema.webhookEvents.eventId, callId))
  } catch {
    // Best-effort, don't throw
  }
}
