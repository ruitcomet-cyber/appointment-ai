# AppointmentAI — Architecture Reference

## System Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          CALLER (Finnish)                               │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ PSTN inbound call
┌───────────────────────────────────▼─────────────────────────────────────┐
│                     RETELL AI (Voice Orchestration)                     │
│                                                                         │
│  ┌─────────────────┐  ┌──────────────────┐  ┌──────────────────────┐   │
│  │ STT             │  │ LLM              │  │ TTS                  │   │
│  │ OpenAI Whisper  │  │ GPT-4o mini      │  │ OpenAI (FI/EN)       │   │
│  │ Finnish/English │  │ System prompt    │  │ Natural voice        │   │
│  └─────────────────┘  │ + dynamic vars   │  └──────────────────────┘   │
│                        └────────┬─────────┘                            │
│                                 │ Function calls                        │
│              ┌──────────────────┼──────────────────────┐               │
│              │                  │                       │               │
│    check_availability    book_appointment      transfer_to_human        │
│              │                  │                       │               │
└──────────────┼──────────────────┼───────────────────────┼───────────────┘
               │                  │                       │
               ▼                  ▼                       ▼
     ┌─────────────────┐  ┌───────────────┐    ┌──────────────────┐
     │   CAL.COM       │  │  CAL.COM      │    │  Business owner  │
     │   (free tier)   │  │  (free tier)  │    │  phone number    │
     │   Check slots   │  │  Book slot    │    │  (human fallback)│
     │   ↕ Google Cal  │  │  ↕ Google Cal │    └──────────────────┘
     └─────────────────┘  └───────────────┘
                                  │
                    Post-call webhook (after call ends)
                                  │
┌─────────────────────────────────▼───────────────────────────────────────┐
│                    BACKEND — Hono + Node.js (Railway EU)                │
│                                                                         │
│  POST /webhooks/retell                                                  │
│       │                                                                 │
│       ├── 1. Verify HMAC signature (reject if invalid)                 │
│       ├── 2. Check idempotency (webhook_events table)                  │
│       │        └── if duplicate → return 200, stop                     │
│       ├── 3. Insert to webhook_events (mark as pending)                │
│       ├── 4. Enqueue to p-queue worker                                 │
│       └── 5. Return HTTP 200 immediately (<100ms total)                │
│                                                                         │
│  p-queue Worker (async):                                                │
│       ├── Parse call outcome + booking details                         │
│       ├── Write call record to DB                                      │
│       ├── If booked → write booking record to DB                       │
│       ├── Update tenant minutes_used counter                           │
│       ├── Send confirmation email (Resend)                             │
│       ├── Push Supabase Realtime event                                 │
│       └── Mark webhook_event as processed                              │
│                                                                         │
└──────────────────────────────────────────────────────────────────────────┘
                          │                │
          ┌───────────────┘                └────────────────┐
          ▼                                                  ▼
┌─────────────────────────┐                    ┌────────────────────────┐
│  SUPABASE               │                    │  RESEND                │
│  PostgreSQL (EU FRA)    │                    │  Email confirmations   │
│                         │  Realtime push     │  Free tier (3k/month)  │
│  tenants                │◄───────────────    └────────────────────────┘
│  calls                  │
│  bookings               │
│  webhook_events         │
│  (RLS enforced)         │
└─────────────────────────┘
          │ Realtime subscription
          ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    FRONTEND — Next.js 14 (Vercel EU)                    │
│                                                                         │
│  /dashboard          Live bookings feed, call history                  │
│  /dashboard/calls    Call log with transcripts                         │
│  /dashboard/settings Agent configuration, calendar link                │
│  /auth/login         Business owner login                              │
│  /onboarding         New tenant setup flow                             │
│                                                                         │
│  Supabase Realtime client → booking appears live as call ends          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Multi-Tenancy Architecture

### Model: Shared Schema + Row-Level Security

Every tenant-scoped table contains `tenant_id UUID NOT NULL`. PostgreSQL RLS policies enforce at the database engine level that authenticated users can only read/write their own tenant's rows.

### Tenant Resolution Flow

```
HTTP Request arrives at backend
      │
      ├── Public routes (/webhooks/retell, /api/health)
      │   └── No auth required. Retell webhook uses HMAC, not JWT.
      │
      └── Protected routes (/api/*)
          │
          ├── Extract Bearer token from Authorization header
          ├── Verify JWT with Supabase (supabase.auth.getUser(token))
          ├── Extract email from JWT payload
          ├── Look up tenant by owner_email
          ├── Attach tenant to request context: req.tenant = tenant
          └── All subsequent DB queries are scoped to req.tenant.id
```

### RLS Policy Template

```sql
-- Applied to: calls, bookings tables
-- NOT applied to: tenants (backend service role manages this)

ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tenant_read_own" ON {table}
  FOR SELECT
  USING (
    tenant_id = (
      SELECT id FROM tenants
      WHERE owner_email = (auth.jwt() ->> 'email')
    )
  );

CREATE POLICY "tenant_write_own" ON {table}
  FOR INSERT WITH CHECK (
    tenant_id = (
      SELECT id FROM tenants
      WHERE owner_email = (auth.jwt() ->> 'email')
    )
  );
```

---

## Webhook Processing Architecture

### Why This Matters

Retell sends a POST webhook after every call. If we:
- Process slowly → Retell retries → we get duplicate bookings
- Process synchronously → any downstream failure causes data loss
- Don't verify HMAC → security vulnerability

### The Pattern

```
[Retell] → POST /webhooks/retell
                │
                ▼ (must complete in <5 seconds or Retell retries)
         ┌──────────────────────────────────┐
         │  1. VERIFY HMAC                  │
         │     const sig = req.header('x-retell-signature')
         │     const expected = hmac(RETELL_WEBHOOK_SECRET, body)
         │     if sig !== expected → return 401
         │                                  │
         │  2. IDEMPOTENCY CHECK            │
         │     const exists = await db      │
         │       .select().from(webhookEvents)
         │       .where(eq(webhookEvents.eventId, call_id))
         │     if exists → return 200 (already processed)
         │                                  │
         │  3. ENQUEUE                      │
         │     await webhookQueue.add(payload)
         │     await db.insert(webhookEvents).values({
         │       eventId: call_id,
         │       payload,
         │       processed: false
         │     })
         │                                  │
         │  4. RETURN 200                   │
         │     return c.json({ ok: true })  │
         └──────────────────────────────────┘
                │
                ▼ (async, outside request lifecycle)
         ┌──────────────────────────────────┐
         │  WORKER processes job            │
         │                                  │
         │  try {                           │
         │    parseCallData(payload)        │
         │    await insertCall(...)         │
         │    if bookingMade:               │
         │      await insertBooking(...)    │
         │    await updateUsage(...)        │
         │    await sendConfirmationEmail() │
         │    await markWebhookProcessed()  │
         │  } catch (err) {                 │
         │    logger.error(err)             │
         │    Sentry.captureException(err)  │
         │    await markWebhookError(err)   │
         │  }                               │
         └──────────────────────────────────┘
```

---

## Cal.com Integration Architecture

### How Retell → Cal.com Works

Retell has native preset functions for Cal.com. When configured with a Cal.com API key and event type ID, the Retell agent can call:

1. `check_availability(startTime, endTime)` → returns available slots
2. `book_appointment(startTime, name, email, phone)` → creates booking

These are configured directly in the Retell agent, not in our backend.

### Per-Tenant Configuration

Each tenant has their own:
- Cal.com account (free tier)
- Google Calendar connected to Cal.com
- Event type ID (stored in `tenants.cal_event_type_id`)
- API key (stored in `tenants.cal_api_key`, encrypted at rest)

When a call comes in, our backend injects the tenant's Cal.com credentials into the Retell agent via `dynamic_variables` in the call metadata. This allows one Retell agent to serve multiple tenants.

### Fallback Booking Flow

If Cal.com is unavailable or returns an error during the call:

```
Retell agent → calls /api/book-fallback (our backend)
Backend → writes pending booking to DB
Backend → sends email to business owner: "New booking request needs manual confirmation"
Business owner → confirms in dashboard
```

---

## Realtime Dashboard Architecture

### How Bookings Appear Live

```
Call ends
  → Retell fires webhook to our backend
    → Worker processes booking
      → Inserts row to bookings table in Supabase
        → Supabase Realtime detects INSERT
          → Broadcasts to subscribed clients
            → Dashboard receives event
              → React state updates
                → Booking appears on screen
```

### Frontend Subscription Code Pattern

```typescript
// In dashboard component
const supabase = createClient()

useEffect(() => {
  const channel = supabase
    .channel(`bookings:${tenantId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'bookings',
        filter: `tenant_id=eq.${tenantId}`
      },
      (payload) => {
        // New booking — add to list immediately
        setBookings(prev => [payload.new as Booking, ...prev])
        toast.success(`New booking: ${payload.new.customer_name}`)
      }
    )
    .subscribe()

  return () => supabase.removeChannel(channel)
}, [tenantId])
```

---

## Security Architecture

### API Security Layers

| Layer | Mechanism | Protects |
|---|---|---|
| Webhook verification | HMAC-SHA256 | Fake Retell webhooks |
| API authentication | Supabase JWT | Unauthorized API access |
| Data isolation | PostgreSQL RLS | Cross-tenant data leaks |
| Input validation | Zod schemas | Malformed requests |
| Rate limiting | Hono middleware | API abuse |
| CORS | Configured origin whitelist | XSS/CSRF |
| Secrets | Environment variables | Key exposure |

### HMAC Verification (Retell Webhooks)

```typescript
import { createHmac, timingSafeEqual } from 'crypto'

function verifyRetellSignature(
  body: string,
  signature: string,
  secret: string
): boolean {
  const expected = createHmac('sha256', secret)
    .update(body)
    .digest('hex')
  
  // timingSafeEqual prevents timing attacks
  return timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  )
}
```

---

## Scalability Path

### Current (V1 Demo → First 50 Customers)
- Single Railway instance (free tier)
- In-process p-queue (no Redis)
- Supabase free tier
- Shared schema + RLS

### V2 (50–500 Customers, Post-PMF)
- Railway paid tier (more RAM, no cold starts)
- BullMQ + Upstash Redis (durable job queue)
- Supabase Pro (more connections, no pause)
- Add Telnyx for real Finnish numbers per customer

### V3 (500+ Customers)
- Horizontal scaling via Railway
- Schema-per-tenant for enterprise customers
- Dedicated Retell agent per tenant (currently: shared agent + dynamic vars)
- Custom voice cloning per tenant

---

## Data Flow: Complete Call Journey

```
T+0s    Customer dials +358 number (Retell built-in for demo)
T+1s    Retell answers, plays bilingual greeting + legal notice
T+3s    Customer responds in Finnish: "Haluaisin varata ajan hiustenleikkaukseen"
T+4s    Retell STT transcribes → LLM processes → detects Finnish
T+5s    LLM asks: "Mikä päivä sopisi teille parhaiten?"
T+8s    Customer: "Huomenna aamupäivällä"
T+9s    LLM calls check_availability(tomorrow 8:00-12:00)
T+10s   Cal.com returns: [9:00, 10:30, 11:00]
T+11s   LLM: "Huomenna on vapaana klo 9:00, 10:30 tai 11:00. Mikä sopii?"
T+14s   Customer: "Yhdeksältä olisi hyvä"
T+15s   LLM asks: "Hyvä, ja nimenne?"
T+17s   Customer: "Matti Virtanen"
T+18s   LLM calls book_appointment(tomorrow 9:00, "Matti Virtanen")
T+19s   Cal.com creates booking, returns confirmation
T+20s   LLM: "Olen varannut teille ajan hiustenleikkaukseen huomenna klo 9:00.
               Saat vahvistuksen sähköpostiin. Hyvää päivää!"
T+23s   Call ends
T+24s   Retell fires post-call webhook to our backend
T+24s   Backend verifies HMAC, checks idempotency
T+24s   Backend enqueues job, returns 200 to Retell
T+25s   Worker: writes call record, writes booking record
T+25s   Worker: sends confirmation email via Resend
T+25s   Supabase Realtime fires INSERT event
T+25s   Dashboard: booking appears live ✨
T+26s   Business owner sees new booking notification
```

Total: ~26 seconds from call start to booking visible on dashboard.