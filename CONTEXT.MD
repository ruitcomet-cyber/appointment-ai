# AppointmentAI — Product Context

## What Is This?

AppointmentAI is a B2B SaaS voice AI receptionist for Finnish businesses. Businesses get a phone number. When their customers call, an AI answers in Finnish or English, and books appointments directly into the business's calendar.

**The core promise:** "Never miss a booking again. Your AI receptionist works 24/7."

---

## Stage: Pre-PMF Demo

We are at the demo stage. The goal is to impress one specific type of person: a potential customer or investor who will call the number, have a real uncontrolled conversation with the AI in Finnish, and watch a booking appear live on the dashboard.

Everything is optimized for this demo working perfectly. Scale and advanced features are explicitly deferred.

---

## Target Customer (V1)

**Who:** Finnish small business owners who rely on phone bookings.
**Starting vertical:** Hair salons (hiustenleikkaus).
**Why salons:** High booking volume, simple appointment structure (service type + duration + time), owners often miss calls while with clients, low tech sophistication (no complex requirements).
**Decision-maker:** The salon owner themselves. Not an IT department.

---

## Business Model

**Flat monthly subscription (billed via Stripe):**

| Plan | Price | Included minutes | Overage |
|---|---|---|---|
| Starter | €49/mo | 60 min | €0.40/min |
| Growth | €99/mo | 200 min | €0.35/min |
| Pro | €199/mo | 600 min | €0.30/min |

**Unit economics:**
- Retell cost: ~€0.12/min (OpenAI TTS + GPT-4o mini + telephony)
- At 60 min/month on Starter: cost = €7.20, revenue = €49, gross margin = ~85%
- Value prop to customer: "Replaces a part-time receptionist at a fraction of the cost"

**V1 onboarding:** Manual. We onboard first 10 customers personally via the `tenant:create` script.
**V2 onboarding:** Self-serve signup flow (post-PMF).

---

## Demo Configuration

### Demo Tenant: "Salon Helmi"

```
Business name: Salon Helmi
Slug: salon-helmi
Owner email: demo@appointmentai.fi
Transfer number: +358401234567 (placeholder)
Business hours: Mon-Fri 9:00-18:00, Sat 9:00-15:00
Service: Hiustenleikkaus (haircut), 45 minutes
Cal.com event type: Hiustenleikkaus
```

### Demo Script (What the Tester Experiences)

The tester is NOT given a script. They call the number and have a natural conversation. The AI is resilient enough to handle any reasonable booking conversation. The expected flow:

1. Tester dials the Retell phone number
2. AI: "Hei, Salon Helmi, kuinka voin auttaa? Hello, Salon Helmi, how can I help you?"
3. AI: "Tämä puhelu on tekoälyavustajan käsittelemä..." (legal notice)
4. Tester: "I'd like to book a haircut" (English) OR "Haluaisin varata ajan" (Finnish)
5. AI switches to detected language for remainder of call
6. AI: asks preferred day/time
7. AI: checks availability, offers 2-3 slots
8. Tester: picks a slot
9. AI: asks for name
10. AI: confirms booking
11. Call ends
12. Booking appears on dashboard live

---

## Language Strategy

### Finnish Market Reality
- Finland is bilingual (Finnish + Swedish officially)
- Helsinki business community: ~85% Finnish-speaking, ~30% comfortable in English
- Swedish is NOT supported in V1 (small market segment, deferred)
- Caller may switch languages mid-call — the AI handles this gracefully

### Implementation
- Retell agent configured with `language: "multi"` (multilingual mode)
- System prompt instructs: bilingual greeting → detect from first response → stay in that language
- OpenAI STT handles Finnish well (Whisper is trained on Finnish data)
- OpenAI TTS produces natural-sounding Finnish

---

## GDPR Compliance Checklist

### What we store:
- Caller phone number (personal data)
- Caller name (personal data)
- Call transcript (may contain personal data)
- Call recording URL (Retell stores, we store reference)
- Booking details (personal data)

### How we comply:
- [x] Verbal consent notice at start of every call (baked into system prompt)
- [x] Data stored in EU (Supabase Frankfurt, Vercel EU, Railway EU)
- [x] Retell DPA signed (GDPR-compliant processor)
- [x] Cal.com DPA available (GDPR-compliant)
- [x] Resend GDPR compliant (EU-based email)
- [x] Data deletion: deleting a tenant cascades to delete all calls/bookings
- [x] Retention: call recordings auto-delete after 30 days (Retell setting)
- [x] No data sold or used for training (Retell contractual guarantee)

### What we must add before first paying customer:
- [ ] Privacy policy page on frontend
- [ ] Terms of service page
- [ ] Cookie consent banner (minimal — we use no tracking cookies)
- [ ] Data deletion request email/form for callers

---

## Retell Configuration Details

### Why These Specific Choices

**LLM: GPT-4o mini (not Claude, not GPT-4o)**
- GPT-4o mini has the lowest latency in Retell's stack
- Sufficient intelligence for the bounded booking task
- Cost: ~$0.003/min vs $0.06/min for Claude 4.5 Sonnet
- For a 4-minute call: GPT-4o mini = $0.012 vs Claude = $0.24

**TTS: OpenAI (not ElevenLabs)**
- OpenAI TTS: $0.015/min, supports Finnish naturally
- ElevenLabs: $0.07/min, Finnish support but premium pricing
- At this stage, OpenAI quality is sufficient and 4x cheaper

**STT: OpenAI Whisper (via Retell)**
- Best Finnish language recognition available in Retell's stack
- Handles Finnish's complex morphology better than alternatives

**Voice: openai-alloy**
- Gender-neutral, professional, works in both Finnish and English
- Does not sound robotic for Finnish phonology

### Agent Dynamic Variables (injected per tenant)
```
{{business_name}} — from tenants.name
{{transfer_number}} — from tenants.transfer_phone_number
{{business_hours}} — hardcoded per tenant in onboarding
{{cal_event_type_id}} — from tenants.cal_event_type_id
```

---

## Key Constraints

1. **Zero infrastructure cost outside Retell** — every service used has a genuine free tier
2. **No Redis** — p-queue handles async jobs at this scale
3. **No self-hosted anything** — managed services only (Railway, Vercel, Supabase cloud, Cal.com cloud)
4. **Finnish + English only** — no other languages in V1
5. **Inbound calls only** — no outbound calling in V1
6. **Booking only** — no rescheduling/cancellation via voice in V1 (deferred)
7. **Single-staff calendar per tenant** — multi-staff is V2
8. **No SMS** — email confirmation only in V1

---

## Post-Demo Roadmap (Do Not Build Now)

**V1.1 (First 10 Paying Customers):**
- Telnyx +358 Finnish numbers (one per customer)
- Self-serve onboarding flow
- Basic analytics (call volume, booking rate)

**V1.2:**
- Voice cancellation/rescheduling
- SMS confirmations (re-add Twilio)
- Swedish language support
- Appointment reminders (outbound calls before appointment)

**V2:**
- Multi-staff calendars
- Multiple services/durations
- Custom voice per business
- White-label option
- Zapier/Make integration

---

## Technical Decisions Log

All major decisions are logged in CLAUDE.md under the Decision Log section. This file focuses on product and business context, not technical rationale.

---

## Files Reference

| File | Purpose |
|---|---|
| `CLAUDE.md` | Claude Code instructions, rules, MCP config, API reference |
| `ARCHITECTURE.md` | Technical architecture diagrams and patterns |
| `CONTEXT.md` | This file — product context and business decisions |
| `PRD.md` | Full product requirements document |
| `backend/` | Hono API server |
| `frontend/` | Next.js dashboard |
| `scripts/` | Setup, demo seeding, testing utilities |