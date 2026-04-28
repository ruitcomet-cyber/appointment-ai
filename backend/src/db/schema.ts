import { pgTable, uuid, text, boolean, integer, timestamp, jsonb } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

export interface TranscriptEntry {
  role: 'agent' | 'user'
  content: string
  words?: Array<{ word: string; start: number; end: number }>
}

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  name: text('name').notNull(),
  slug: text('slug').unique().notNull(),
  ownerEmail: text('owner_email').unique().notNull(),
  retellAgentId: text('retell_agent_id'),
  retellPhoneNumber: text('retell_phone_number'),
  calEventTypeId: text('cal_event_type_id'),
  calApiKey: text('cal_api_key'),
  transferPhoneNumber: text('transfer_phone_number'),
  plan: text('plan', { enum: ['starter', 'growth', 'pro'] }).default('starter').notNull(),
  minutesUsedThisCycle: integer('minutes_used_this_cycle').default(0).notNull(),
  billingCycleStart: timestamp('billing_cycle_start', { withTimezone: true })
    .default(sql`NOW()`)
    .notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .default(sql`NOW()`)
    .notNull(),
})

export const calls = pgTable('calls', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  retellCallId: text('retell_call_id').unique().notNull(),
  callerNumber: text('caller_number'),
  durationSeconds: integer('duration_seconds'),
  languageDetected: text('language_detected', { enum: ['fi', 'en', 'unknown'] }),
  outcome: text('outcome', {
    enum: ['booked', 'no_slots', 'transferred', 'abandoned', 'error'],
  }),
  transcript: jsonb('transcript').$type<TranscriptEntry[]>(),
  recordingUrl: text('recording_url'),
  metadata: jsonb('metadata')
    .$type<Record<string, unknown>>()
    .default(sql`'{}'::jsonb`)
    .notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .default(sql`NOW()`)
    .notNull(),
})

export const bookings = pgTable('bookings', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  callId: uuid('call_id').references(() => calls.id),
  calBookingId: text('cal_booking_id').unique(),
  calBookingUid: text('cal_booking_uid'),
  customerName: text('customer_name'),
  customerPhone: text('customer_phone'),
  serviceType: text('service_type').default('haircut').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  status: text('status', { enum: ['confirmed', 'cancelled', 'rescheduled'] })
    .default('confirmed')
    .notNull(),
  confirmationEmailSent: boolean('confirmation_email_sent').default(false).notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .default(sql`NOW()`)
    .notNull(),
})

export const webhookEvents = pgTable('webhook_events', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  eventId: text('event_id').unique().notNull(),
  eventType: text('event_type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  processed: boolean('processed').default(false).notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .default(sql`NOW()`)
    .notNull(),
})
