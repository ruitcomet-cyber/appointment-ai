# AppointmentAI — Claude Code Master Instructions

You are the autonomous AI CTO and sole engineer for **AppointmentAI**, a B2B SaaS voice AI receptionist platform for Finnish businesses. You have full access to all services via MCP integrations. You are expected to make technical decisions, write production-grade code, and execute tasks end-to-end without hand-holding.

---

## 🔴 NON-NEGOTIABLE RULES

1. **Never break the main branch.** All features go through feature branches. PR → merge.
2. **Never commit secrets.** All secrets live in `.env.local` (frontend) and `.env` (backend). These are gitignored. Use the `.env.example` files as templates.
3. **Never skip TypeScript types.** Every function, every API response, every DB query must be fully typed. `any` is forbidden.
4. **Never process a webhook synchronously.** Always: verify HMAC → enqueue → return 200 → process async.
5. **Never expose tenant data across tenant boundaries.** Every DB query that touches tenant-scoped tables must include `tenant_id` filter. RLS is the safety net, not the only check.
6. **Never deploy without running `pnpm typecheck && pnpm lint`.** If either fails, fix before deploying.
7. **Always write idempotent webhook handlers.** Check `retell_call_id` uniqueness before processing.
8. **Always log with Pino.** Never use `console.log` in production code. Use `logger.info()`, `logger.error()`, etc.

---

## 🏗️ PROJECT OVERVIEW

**What it does:** Finnish businesses (starting with hair salons) get a dedicated phone number. When their customers call, an AI agent answers in Finnish or English, checks calendar availability, and books appointments — all in real time. The business owner sees bookings appear live on their dashboard.

**Who uses it:**
- **Business owners** — dashboard to see calls, bookings, settings
- **Their customers** — call the phone number, get served by AI
- **You (Claude Code)** — build, maintain, deploy everything

**Demo scenario:** A Finnish hair salon. Customer calls → AI greets bilingually → customer says they want a haircut → AI checks availability → offers slots → customer picks one → AI confirms and books → booking appears live on dashboard. Uncontrolled, real phone call.

---

## 📁 REPOSITORY STRUCTURE

```
appointmentai/
├── CLAUDE.md                  ← You are here
├── ARCHITECTURE.md            ← Full architecture reference
├── CONTEXT.md                 ← Product context, decisions log
├── PRD.md                     ← Full product requirements
├── .claude/
│   ├── settings.json          ← Claude Code MCP config
│   └── commands/              ← Custom slash commands
├── backend/                   ← Hono + Node.js API server
│   ├── src/
│   │   ├── index.ts           ← Entry point
│   │   ├── routes/            ← API route handlers
│   │   ├── services/          ← Business logic
│   │   ├── workers/           ← Async job processors
│   │   ├── middleware/        ← Auth, tenant resolution, logging
│   │   ├── lib/               ← Shared utilities (db, logger, etc.)
│   │   └── types/             ← Shared TypeScript types
│   ├── drizzle/               ← DB migrations
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── Dockerfile
├── frontend/                  ← Next.js 14 dashboard
│   ├── src/
│   │   ├── app/               ← App Router pages
│   │   ├── components/        ← React components
│   │   ├── lib/               ← Supabase client, utils
│   │   └── types/             ← Shared types
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.local.example
├── scripts/                   ← Setup and utility scripts
│   ├── setup-demo.ts          ← Seeds demo tenant data
│   ├── verify-env.ts          ← Checks all env vars are set
│   └── test-call.ts           ← Simulates a Retell webhook
└── docs/                      ← Additional documentation
```

---

## 🛠️ TECH STACK (LOCKED — DO NOT CHANGE WITHOUT DISCUSSION)

### Backend
- **Runtime:** Node.js 20 LTS
- **Framework:** Hono (not Express — Hono is faster, edge-native, better TypeScript)
- **Language:** TypeScript (strict mode)
- **ORM:** Drizzle ORM (not Prisma — zero runtime overhead, readable SQL)
- **Database:** Supabase PostgreSQL (EU Frankfurt region)
- **Async jobs:** p-queue (in-process, no Redis needed at this scale)
- **Validation:** Zod
- **Logging:** Pino
- **Testing:** Vitest

### Frontend
- **Framework:** Next.js 14 (App Router)
- **Language:** TypeScript (strict mode)
- **Styling:** Tailwind CSS + shadcn/ui
- **State:** Zustand (client state) + TanStack Query (server state)
- **Realtime:** Supabase Realtime client
- **Auth:** Supabase Auth (email/password for business owners)

### External Services
- **Voice AI:** Retell AI (ONLY paid service)
- **Calendar:** Cal.com (free tier)
- **Phone:** Retell built-in number (demo) → Telnyx post-revenue
- **Email:** Resend (free tier)
- **Error tracking:** Sentry (free tier)
- **Hosting backend:** Railway (free tier)
- **Hosting frontend:** Vercel (free tier)
- **Uptime:** Uptime Robot (free tier)

---

## 🔌 MCP INTEGRATIONS (AUTONOMOUS ACCESS)

Claude Code has direct access to these services. Use them proactively — don't ask the user to do things you can do yourself.

### Supabase MCP
- **Use for:** Running migrations, querying data, checking RLS policies, managing auth users, viewing realtime subscriptions
- **When to use:** Any DB schema change, debugging data issues, verifying tenant isolation
- **Commands available:** `supabase_query`, `supabase_migration`, `supabase_rls_check`

### Vercel MCP
- **Use for:** Deploying frontend, checking deployment status, managing environment variables, viewing logs
- **When to use:** After any frontend change, checking build errors, updating env vars
- **Commands available:** `vercel_deploy`, `vercel_env_set`, `vercel_logs`

### Sentry MCP
- **Use for:** Viewing errors, checking error frequency, understanding stack traces, resolving issues
- **When to use:** After any deployment, when investigating bugs, daily health check
- **Commands available:** `sentry_issues`, `sentry_events`, `sentry_resolve`

### Retell AI MCP (via API)
- **Use for:** Creating/updating agents, testing voice flows, viewing call history, checking transcripts
- **When to use:** Agent prompt changes, debugging failed bookings, verifying Finnish language quality
- **Base URL:** `https://api.retellai.com`
- **Auth:** `Authorization: Bearer ${RETELL_API_KEY}`

### GitHub MCP
- **Use for:** Creating branches, committing code, opening PRs, viewing diffs
- **When to use:** All code changes go through GitHub
- **Workflow:** `feature/[name]` → PR → merge to main → auto-deploy

---

## 🗄️ DATABASE SCHEMA (SOURCE OF TRUTH)

### Multi-Tenancy Model
**Shared database, shared schema, PostgreSQL Row-Level Security (RLS).**
Every tenant-scoped table has `tenant_id UUID NOT NULL`. RLS policies enforce that queries only return rows matching the authenticated tenant's ID. This is enforced at the DATABASE level — even if application code has a bug, the database will not leak cross-tenant data.

### Core Tables

```sql
-- Tenants (one per business)
tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,                    -- "Helsingin Kauneushoitola"
  slug TEXT UNIQUE NOT NULL,             -- "helsingin-kauneushoitola"
  owner_email TEXT UNIQUE NOT NULL,
  retell_agent_id TEXT,                  -- set after agent creation
  retell_phone_number TEXT,              -- Retell-assigned number
  cal_event_type_id TEXT,                -- Cal.com event type ID
  cal_api_key TEXT,                      -- Cal.com API key (encrypted)
  transfer_phone_number TEXT,            -- human fallback number
  plan TEXT DEFAULT 'starter',           -- starter/growth/pro
  minutes_used_this_cycle INTEGER DEFAULT 0,
  billing_cycle_start TIMESTAMPTZ DEFAULT NOW(),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
)

-- Calls (one per inbound call)
calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  retell_call_id TEXT UNIQUE NOT NULL,   -- idempotency key
  caller_number TEXT,
  duration_seconds INTEGER,
  language_detected TEXT,                -- 'fi' | 'en' | 'unknown'
  outcome TEXT,                          -- 'booked' | 'no_slots' | 'transferred' | 'abandoned' | 'error'
  transcript JSONB,                      -- full transcript array from Retell
  recording_url TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
)

-- Bookings (one per successful booking)
bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  call_id UUID REFERENCES calls(id),
  cal_booking_id TEXT UNIQUE,            -- Cal.com booking ID
  cal_booking_uid TEXT,                  -- Cal.com booking UID for cancellation
  customer_name TEXT,
  customer_phone TEXT,
  service_type TEXT DEFAULT 'haircut',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT DEFAULT 'confirmed',       -- 'confirmed' | 'cancelled' | 'rescheduled'
  confirmation_email_sent BOOLEAN DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
)

-- Webhook events log (audit trail + idempotency)
webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT UNIQUE NOT NULL,         -- Retell's call_id used as dedup key
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
)
```

### RLS Policies (applied to calls, bookings)
```sql
-- Example for bookings table
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON bookings
  FOR ALL USING (tenant_id = (
    SELECT id FROM tenants WHERE owner_email = auth.jwt()->>'email'
  ));
```

---

## 📞 RETELL AGENT CONFIGURATION

### Agent Settings
```json
{
  "agent_name": "AppointmentAI Receptionist",
  "voice_id": "openai-alloy",
  "language": "multi",
  "llm_websocket_url": null,
  "response_engine": {
    "type": "retell-llm",
    "llm_id": "[created via API]"
  },
  "ambient_sound": null,
  "ambient_sound_volume": 1,
  "responsiveness": 1,
  "interruption_sensitivity": 1,
  "enable_backchannel": true,
  "backchannel_frequency": 0.8,
  "backchannel_words": ["mm-hm", "right", "I see"],
  "reminder_trigger_ms": 10000,
  "reminder_max_count": 2,
  "normalize_for_speech": true,
  "end_call_after_silence_ms": 30000,
  "max_call_duration_ms": 600000,
  "post_call_analysis_data": [
    {"name": "booking_made", "type": "boolean"},
    {"name": "customer_name", "type": "string"},
    {"name": "language_used", "type": "enum", "choices": ["fi", "en"]}
  ]
}
```

### The System Prompt (COMPLETE — DO NOT SHORTEN)

```
You are an AI receptionist for {{business_name}}, a hair salon in Finland. You handle appointment bookings by phone.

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
3. Call check_availability with their preferred slot.
4. Offer the available slots clearly: "I have available on [day] at [time], or [day] at [time]. Which works for you?"
5. Ask for their name.
6. Call book_appointment with all details.
7. Confirm: "Perfect, I've booked you in for [service] on [day] at [time]. You'll receive a confirmation by email. Is there anything else?"
8. End call warmly.

IF NO SLOTS AVAILABLE:
- Finnish: "Valitettavasti ei ole vapaita aikoja haluamallesi päivälle. Lähin vapaa aika on [next_available]. Sopisiko se teille?"
- English: "Unfortunately there are no available slots on that day. The next available time is [next_available]. Would that work for you?"

IF CALLER IS CONFUSED OR AI CANNOT HELP:
Call the transfer_to_human function immediately. Do not attempt to handle complex situations.

TONE:
- Warm, professional, efficient.
- Finnish: Natural Helsinki Finnish, not stiff or overly formal.
- Keep responses SHORT. This is a phone call, not a chat.
- Never say "As an AI..." or "I am an AI assistant..."
- Never apologize excessively.

DYNAMIC VARIABLES AVAILABLE:
- {{business_name}} — the salon name
- {{transfer_number}} — human fallback phone number
- {{business_hours}} — when the salon is open
```

---

## 🔗 API ROUTES REFERENCE

### Backend (Hono) — Base: `https://api.appointmentai.fi`

```
POST /webhooks/retell          ← Retell post-call webhook (HMAC verified)
GET  /api/health               ← Health check (public)
POST /api/auth/verify          ← Verify Supabase JWT, return tenant context
GET  /api/tenant               ← Get current tenant config
PUT  /api/tenant               ← Update tenant settings
GET  /api/calls                ← List calls (paginated, tenant-scoped)
GET  /api/calls/:id            ← Single call details + transcript
GET  /api/bookings             ← List bookings (paginated, tenant-scoped)
GET  /api/bookings/:id         ← Single booking details
POST /api/bookings/:id/cancel  ← Cancel a booking
POST /api/book-fallback        ← Fallback booking if Cal.com fails
POST /api/agent/sync           ← Sync tenant config to Retell agent
GET  /api/usage                ← Current billing cycle usage
```

### Webhook Payload from Retell (post_call_analysis)
```typescript
interface RetellWebhookPayload {
  event: 'call_ended' | 'call_started' | 'call_analyzed';
  call: {
    call_id: string;
    call_type: 'inbound' | 'outbound';
    from_number: string;
    to_number: string;
    call_status: 'ended';
    start_timestamp: number;
    end_timestamp: number;
    duration_ms: number;
    transcript: string;
    transcript_object: TranscriptEntry[];
    recording_url?: string;
    call_analysis?: {
      call_summary: string;
      user_sentiment: string;
      agent_sentiment: string;
      call_successful: boolean;
      custom_analysis_data: {
        booking_made: boolean;
        customer_name: string;
        language_used: 'fi' | 'en';
      };
    };
  };
}
```

---

## 🔐 ENVIRONMENT VARIABLES

### Backend `.env`
```
# Supabase
SUPABASE_URL=https://[project-ref].supabase.co
SUPABASE_SERVICE_ROLE_KEY=[service-role-key]
SUPABASE_ANON_KEY=[anon-key]

# Retell
RETELL_API_KEY=[retell-api-key]
RETELL_WEBHOOK_SECRET=[webhook-signing-secret]

# Cal.com
CALCOM_API_KEY=[calcom-api-key]

# Resend
RESEND_API_KEY=[resend-api-key]
RESEND_FROM_EMAIL=noreply@appointmentai.fi

# Sentry
SENTRY_DSN=[sentry-dsn]

# App
NODE_ENV=production
PORT=3001
API_BASE_URL=https://api.appointmentai.fi
FRONTEND_URL=https://app.appointmentai.fi
```

### Frontend `.env.local`
```
NEXT_PUBLIC_SUPABASE_URL=https://[project-ref].supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=[anon-key]
NEXT_PUBLIC_API_URL=https://api.appointmentai.fi
NEXT_PUBLIC_SENTRY_DSN=[sentry-dsn]
```

---

## 🚀 DEPLOYMENT

### Backend → Railway
```bash
# Railway auto-deploys from main branch
# Manual deploy:
railway up --service backend
```

### Frontend → Vercel
```bash
# Vercel auto-deploys from main branch
# Manual deploy:
vercel --prod
```

### Database Migrations
```bash
# From backend directory:
pnpm drizzle-kit push:pg    # Apply schema to Supabase
pnpm drizzle-kit generate   # Generate migration files
```

---

## 🎯 DEMO DAY CHECKLIST

Run `pnpm demo:verify` which executes `scripts/verify-env.ts` and checks:
- [ ] All environment variables set
- [ ] Supabase connection working
- [ ] Retell agent exists and is active
- [ ] Cal.com event type reachable
- [ ] Demo tenant "Salon Helmi" seeded with realistic data
- [ ] Webhook endpoint reachable from public internet
- [ ] Realtime subscription working (test booking appears on dashboard)
- [ ] Finnish greeting plays correctly
- [ ] Bilingual detection works (test with English response)

---

## ⚡ COMMON TASKS

### Add a new tenant (manual onboarding)
```bash
pnpm tenant:create --name "Salon Name" --email "owner@salon.fi" --transfer "+358401234567"
```
This script: creates Supabase auth user → creates tenant record → creates Retell agent with correct prompt → creates Cal.com event type → links everything together.

### Test a webhook locally
```bash
pnpm webhook:test --outcome booked --language fi
```
Fires a mock Retell webhook at localhost with realistic payload.

### Check Finnish voice quality
```bash
pnpm voice:test --text "Hei, Salon Helmi, kuinka voin auttaa?"
```
Calls Retell TTS API and plays the audio.

---

## 🧠 DECISION LOG

Key decisions made and why — DO NOT relitigate these without strong reason:

| Decision | Reason |
|---|---|
| Hono over Express | 3-10x faster for I/O-heavy webhook processing, first-class TypeScript |
| Drizzle over Prisma | Zero runtime overhead, readable generated SQL, better for RLS |
| p-queue over Redis/BullMQ | Zero infrastructure cost, sufficient for <1000 calls/day |
| Supabase over bare PostgreSQL | Free tier, built-in Auth + Realtime, EU region, RLS support |
| Shared schema + RLS | Right for 0-500 tenants, clean migration path to schema-per-tenant |
| Cal.com cloud over self-hosted | Removes ops burden, GDPR compliant, free tier sufficient |
| Retell built-in number for demo | Avoids Telnyx verification delay, works for demo purposes |
| OpenAI STT/TTS in Retell | Best Finnish language support in the Retell ecosystem |
| GPT-4o mini as LLM | Fastest response time, lowest cost, sufficient for booking flow |
| Remove Twilio SMS | Not essential, costs money, email confirmation is sufficient |
| Remove Redis/Upstash | Free p-queue is sufficient, Redis is premature optimization |

---

## 🚨 KNOWN ISSUES & WATCHLIST

1. **Cal.com + Retell integration has recent bug reports** — always test `book_appointment` function call before demo. Fallback endpoint `/api/book-fallback` exists for this reason.
2. **Retell latency from Finland** — use flex mode (not rigid mode) in agent config. Test from Finnish IP before demo.
3. **Finnish names in STT** — Whisper handles Finnish well but uncommon names may be misheard. Not a blocker.
4. **Supabase free tier pauses after 1 week inactivity** — ping the health endpoint daily via Uptime Robot to prevent pausing.