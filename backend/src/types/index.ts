import type { InferSelectModel } from 'drizzle-orm'
import type { tenants, calls, bookings, webhookEvents, TranscriptEntry } from '../db/schema.js'

// ─── Database row types (inferred from Drizzle schema) ────────────────────────
export type Tenant = InferSelectModel<typeof tenants>
export type Call = InferSelectModel<typeof calls>
export type Booking = InferSelectModel<typeof bookings>
export type WebhookEvent = InferSelectModel<typeof webhookEvents>

// Re-export from schema to avoid circular deps
export type { TranscriptEntry } from '../db/schema.js'

export interface RetellWebhookPayload {
  event: 'call_ended' | 'call_started' | 'call_analyzed'
  call: {
    call_id: string
    call_type: 'inbound' | 'outbound'
    from_number: string
    to_number: string
    call_status: 'ended'
    start_timestamp: number
    end_timestamp: number
    duration_ms: number
    transcript: string
    transcript_object: TranscriptEntry[]
    recording_url?: string
    call_analysis?: {
      call_summary: string
      user_sentiment: string
      agent_sentiment: string
      call_successful: boolean
      custom_analysis_data: {
        booking_made: boolean
        customer_name: string
        language_used: 'fi' | 'en'
      }
    }
  }
}

// ─── Cal.com types ────────────────────────────────────────────────────────────
export interface Slot {
  startTime: string
  endTime: string
}

export interface CalBooking {
  id: number
  uid: string
  title: string
  startTime: string
  endTime: string
  attendees: Array<{ name: string; email: string }>
}

// ─── API response shapes (contract for the frontend team) ────────────────────
export interface TenantConfig {
  id: string
  name: string
  slug: string
  plan: 'starter' | 'growth' | 'pro'
  minutesUsedThisCycle: number
  billingCycleStart: string
  isActive: boolean
  retellAgentId: string | null
  retellPhoneNumber: string | null
  transferPhoneNumber: string | null
}

export interface ApiCall {
  id: string
  tenantId: string
  retellCallId: string
  callerNumber: string | null
  durationSeconds: number | null
  languageDetected: 'fi' | 'en' | 'unknown' | null
  outcome: 'booked' | 'no_slots' | 'transferred' | 'abandoned' | 'error' | null
  transcript: TranscriptEntry[] | null
  recordingUrl: string | null
  createdAt: string
}

export interface ApiBooking {
  id: string
  tenantId: string
  callId: string | null
  calBookingId: string | null
  customerName: string | null
  customerPhone: string | null
  serviceType: string
  startsAt: string
  endsAt: string
  status: 'confirmed' | 'cancelled' | 'rescheduled'
  createdAt: string
}

export interface PaginatedCalls {
  calls: ApiCall[]
  total: number
}

export interface PaginatedBookings {
  bookings: ApiBooking[]
  total: number
}

export interface UsageResponse {
  minutesUsed: number
  plan: 'starter' | 'growth' | 'pro'
  limit: number
  overageRate: number
  billingCycleStart: string
}

// ─── Hono context extension ───────────────────────────────────────────────────
export interface HonoVariables {
  userEmail: string
  tenant: Tenant
}

// ─── Plan limits ──────────────────────────────────────────────────────────────
export const PLAN_LIMITS: Record<string, { minutes: number; overageRate: number }> = {
  starter: { minutes: 60, overageRate: 0.40 },
  growth: { minutes: 200, overageRate: 0.35 },
  pro: { minutes: 600, overageRate: 0.30 },
}
