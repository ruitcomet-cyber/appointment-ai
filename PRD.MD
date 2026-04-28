# AppointmentAI — Product Requirements Document

**Version:** 1.0 (Demo Release)
**Status:** Approved — Ready for Development
**Owner:** CTO (Claude Code)

---

## 1. Product Summary

AppointmentAI gives Finnish small businesses an AI phone receptionist that books appointments 24/7. The business connects their Google Calendar, gets a phone number, and their customers can call to book — in Finnish or English — without any human involvement.

**Demo goal:** A hair salon demo where an unscripted tester calls a number, speaks naturally in Finnish or English, books an appointment, and watches it appear live on the dashboard.

---

## 2. User Stories

### Business Owner (Tenant)

| ID | Story | Priority |
|---|---|---|
| BO-1 | As a business owner, I can sign up and connect my Google Calendar so my AI receptionist knows my availability | P0 |
| BO-2 | As a business owner, I can see all incoming calls in real time on my dashboard | P0 |
| BO-3 | As a business owner, I can see a new booking appear on my dashboard the moment a call ends | P0 |
| BO-4 | As a business owner, I can view the transcript of any call | P1 |
| BO-5 | As a business owner, I can set my business name, phone number for human fallback, and business hours | P0 |
| BO-6 | As a business owner, I receive an email when a new booking is made | P1 |
| BO-7 | As a business owner, I can cancel a booking from the dashboard | P1 |
| BO-8 | As a business owner, I can see how many minutes I've used this billing cycle | P2 |

### Caller (End Customer)

| ID | Story | Priority |
|---|---|---|
| C-1 | As a caller, I hear a bilingual greeting when I call the business | P0 |
| C-2 | As a caller, I hear a notice that the call is handled by AI | P0 (GDPR) |
| C-3 | As a caller, I can book an appointment in Finnish | P0 |
| C-4 | As a caller, I can book an appointment in English | P0 |
| C-5 | As a caller, the AI understands which language I'm speaking and responds in kind | P0 |
| C-6 | As a caller, I receive a confirmation email after booking | P1 |
| C-7 | As a caller, if the AI can't help me, I'm transferred to a human | P1 |
| C-8 | As a caller, I'm offered the next available slot if my preferred time is taken | P0 |

---

## 3. Functional Requirements

### 3.1 Authentication & Tenant Management

**FR-AUTH-1:** Business owners log in with email/password via Supabase Auth.
**FR-AUTH-2:** Each authenticated user maps to exactly one tenant record.
**FR-AUTH-3:** All API routes except `/webhooks/retell` and `/api/health` require a valid JWT.
**FR-AUTH-4:** The backend resolves tenant context from the JWT email on every request.

### 3.2 Voice AI (Retell)

**FR-VOICE-1:** The AI agent greets callers in both Finnish and English on every call.
**FR-VOICE-2:** The AI delivers the GDPR consent notice immediately after the greeting.
**FR-VOICE-3:** The AI detects the caller's language from their first response and maintains it.
**FR-VOICE-4:** The AI calls `check_availability` before offering time slots.
**FR-VOICE-5:** The AI calls `book_appointment` only after confirming the slot and collecting the caller's name.
**FR-VOICE-6:** The AI reads back the booking details for confirmation before finalizing.
**FR-VOICE-7:** The AI calls `transfer_to_human` when it cannot help or the caller requests a human.
**FR-VOICE-8:** The AI stays strictly within the booking domain — no off-topic conversation.
**FR-VOICE-9:** Dynamic variables inject the correct tenant context per call.
**FR-VOICE-10:** The AI offers the next available slot if the requested slot is unavailable.

### 3.3 Calendar Integration (Cal.com)

**FR-CAL-1:** Cal.com availability checks are real-time (not cached).
**FR-CAL-2:** Bookings created via AI appear in the business owner's Google Calendar within 30 seconds.
**FR-CAL-3:** If Cal.com is unreachable, the fallback endpoint captures the booking attempt.
**FR-CAL-4:** Each tenant has their own Cal.com event type with correct duration (45 min default for haircuts).

### 3.4 Webhook Processing

**FR-HOOK-1:** All Retell webhooks are HMAC-verified before processing.
**FR-HOOK-2:** Duplicate webhooks (same `call_id`) are detected and silently discarded.
**FR-HOOK-3:** Webhook receipt is acknowledged in < 2 seconds.
**FR-HOOK-4:** Webhook processing is async (worker pattern).
**FR-HOOK-5:** Every webhook event is logged to `webhook_events` with status (pending/processed/error).
**FR-HOOK-6:** Failed webhook processing is logged to Sentry with full context.

### 3.5 Dashboard

**FR-DASH-1:** The dashboard shows a live feed of today's bookings, updating in real time.
**FR-DASH-2:** The dashboard shows call history (date, duration, outcome, language).
**FR-DASH-3:** Clicking a call shows the full transcript.
**FR-DASH-4:** The settings page allows updating business name, transfer number, and business hours.
**FR-DASH-5:** The settings page shows the phone number to give customers.
**FR-DASH-6:** A booking can be cancelled from the dashboard (updates Cal.com + status in DB).
**FR-DASH-7:** Dashboard is fully responsive (mobile-first — owners check on phone).

### 3.6 Notifications

**FR-EMAIL-1:** A confirmation email is sent to the caller's email (if captured during call).
**FR-EMAIL-2:** A notification email is sent to the business owner for every new booking.
**FR-EMAIL-3:** Emails are sent from `noreply@appointmentai.fi` via Resend.

### 3.7 Data & Compliance

**FR-DATA-1:** All tenant data stored in EU (Supabase Frankfurt).
**FR-DATA-2:** Call recordings auto-deleted after 30 days (configured in Retell).
**FR-DATA-3:** Deleting a tenant cascades to delete all associated calls, bookings, and webhook events.
**FR-DATA-4:** The AI consent notice is delivered on 100% of calls (baked into system prompt, not optional).

---

## 4. Non-Functional Requirements

### 4.1 Performance
- Webhook acknowledgment: < 2 seconds (P99)
- Dashboard initial load: < 2 seconds
- Realtime booking update latency: < 3 seconds from call end
- API response times: < 500ms (P95) for all read endpoints

### 4.2 Reliability
- Webhook processing success rate: > 99% (all failures logged to Sentry)
- Uptime monitoring via Uptime Robot (every 5 minutes)
- Supabase free tier note: ping health endpoint daily to prevent project pause

### 4.3 Security
- All API endpoints authenticated (except webhooks + health)
- HMAC verification on all Retell webhooks
- RLS enforced at database level for all tenant-scoped tables
- No secrets in code or git history
- CORS restricted to known frontend origin

### 4.4 Scalability
- Architecture supports 0–500 tenants without changes
- p-queue handles up to ~1,000 webhook jobs/day at this stage
- BullMQ + Redis upgrade path documented in ARCHITECTURE.md

---

## 5. UI/UX Requirements

### 5.1 Design Principles
- **Mobile-first:** Business owners check their dashboard on their phone
- **Real-time:** Bookings appear live — this is the magic moment of the demo
- **Clean and professional:** Finnish B2B aesthetic — minimal, trustworthy, no clutter
- **Finnish-friendly:** All UI text in English (international SaaS convention) with Finnish language support planned for V1.1

### 5.2 Color Palette
- Primary: `#0F172A` (deep navy)
- Accent: `#3B82F6` (blue)
- Success: `#22C55E` (green — new bookings)
- Background: `#F8FAFC` (off-white)
- Text: `#1E293B`

### 5.3 Key Screens

**Login Page** (`/auth/login`)
- Email + password form
- AppointmentAI logo and tagline: "Your AI receptionist, working 24/7"

**Dashboard** (`/dashboard`)
- Top: today's booking count, call count, live indicator (green dot "AI Active")
- Main: real-time booking feed (most recent first)
- Each booking card: customer name, time, service, status badge
- Side: quick stats (this week's bookings, call answer rate)

**Calls** (`/dashboard/calls`)
- Searchable, filterable list of all calls
- Columns: date/time, duration, language, outcome (booked/no slots/transferred/abandoned)
- Click → expanded view with transcript

**Settings** (`/dashboard/settings`)
- Business name
- Transfer phone number (human fallback)
- Business hours (per day of week)
- Your AI phone number (read-only, copy button)
- Cal.com connection status + reconnect button
- Danger zone: delete account

**Onboarding** (`/onboarding`)
- Step 1: Business details (name, phone)
- Step 2: Connect Google Calendar (via Cal.com OAuth)
- Step 3: Set business hours
- Step 4: Test call instructions
- Step 5: Done — your AI is live

---

## 6. API Specification

See CLAUDE.md section "API Routes Reference" for complete endpoint list.

### Critical Endpoint: POST /webhooks/retell

This is the most important endpoint in the system.

**Request:**
```
POST /webhooks/retell
Content-Type: application/json
x-retell-signature: [HMAC-SHA256 of body]

{
  "event": "call_ended",
  "call": {
    "call_id": "unique-call-id",
    "from_number": "+358401234567",
    "to_number": "+12025551234",
    "start_timestamp": 1704067200000,
    "end_timestamp": 1704067440000,
    "duration_ms": 240000,
    "transcript": "...",
    "transcript_object": [...],
    "call_analysis": {
      "custom_analysis_data": {
        "booking_made": true,
        "customer_name": "Matti Virtanen",
        "language_used": "fi"
      }
    }
  }
}
```

**Response (always fast):**
```json
{ "ok": true }
```

**Status codes:**
- `200` — received and enqueued (or duplicate, silently ignored)
- `401` — invalid HMAC signature
- `400` — malformed payload (missing required fields)

---

## 7. Demo Requirements (Priority P0)

These must work perfectly on demo day. No exceptions.

| Requirement | Test |
|---|---|
| Call is answered within 2 rings | Manual test call |
| Bilingual greeting plays | Confirmed in test call |
| GDPR notice is delivered | Confirmed in test call |
| Finnish conversation works end-to-end | Native speaker test |
| English conversation works end-to-end | English test |
| Booking is created in Cal.com | Check Cal.com dashboard |
| Booking appears on AppointmentAI dashboard | Live test |
| Realtime update takes < 5 seconds | Stopwatch test |
| Confirmation email arrives | Check inbox |
| Dashboard is accessible on mobile | iPhone Safari test |

---

## 8. Out of Scope (V1)

These are explicitly NOT being built. Do not implement unless product owner gives go-ahead.

- Outbound calls
- Voice cancellation/rescheduling
- SMS notifications
- Swedish language
- Multi-staff calendars
- Multiple service types/durations
- Custom voice/branding
- Analytics beyond basic call/booking counts
- Self-serve billing portal
- API for third-party integrations
- Mobile app
- Slack/Teams notifications
- CRM integrations

---

## 9. Development Phases

### Phase 1: Foundation (Days 1–3)
- [ ] Repository setup, CI/CD configured
- [ ] Supabase project created, schema applied, RLS policies set
- [ ] Backend skeleton (Hono, routes, middleware, logging)
- [ ] Frontend skeleton (Next.js, auth, layout)
- [ ] All environment variables documented and set

### Phase 2: Core Voice Pipeline (Days 4–6)
- [ ] Retell agent created with correct system prompt
- [ ] Cal.com account + event type configured
- [ ] Webhook endpoint built with HMAC verification + idempotency
- [ ] Worker processes call data and writes to DB
- [ ] Fallback booking endpoint built

### Phase 3: Dashboard (Days 7–9)
- [ ] Auth flow (login, session management)
- [ ] Dashboard with realtime booking feed (Supabase Realtime)
- [ ] Calls list with transcript view
- [ ] Settings page

### Phase 4: Notifications + Polish (Days 10–11)
- [ ] Confirmation email via Resend
- [ ] Owner notification email
- [ ] Error tracking (Sentry) wired up
- [ ] Uptime Robot configured

### Phase 5: Demo Preparation (Days 12–14)
- [ ] Demo tenant "Salon Helmi" seeded
- [ ] End-to-end test: real call → booking → dashboard update
- [ ] Finnish native speaker test
- [ ] Mobile dashboard test
- [ ] Demo checklist from CLAUDE.md completed
- [ ] Backup recording of perfect call ready