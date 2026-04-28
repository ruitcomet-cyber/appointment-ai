# Custom Claude Code Commands for AppointmentAI

## /deploy-backend
Deploy the backend to Railway and verify health endpoint.
```
1. Run: cd backend && pnpm typecheck && pnpm lint
2. If passing: git push origin main (Railway auto-deploys)
3. Wait 60s then GET https://api.appointmentai.fi/api/health
4. If health check fails: check Railway logs via dashboard
5. Report deployment status
```

## /deploy-frontend
Deploy the frontend to Vercel and verify.
```
1. Run: cd frontend && pnpm typecheck && pnpm lint && pnpm build
2. If passing: vercel --prod
3. Verify deployment at https://app.appointmentai.fi
4. Report deployment status
```

## /db-migrate
Apply any pending Drizzle migrations to Supabase.
```
1. cd backend
2. pnpm drizzle-kit generate (if schema changed)
3. pnpm drizzle-kit push:pg
4. Verify via Supabase MCP: check tables exist and RLS policies active
5. Report what changed
```

## /check-errors
Check Sentry for any new errors in the last 24 hours.
```
1. Use Sentry MCP to query issues from last 24h
2. List any new or unresolved errors
3. For each error: show stack trace and frequency
4. Suggest fixes for any critical issues
```

## /test-demo
Run the complete demo verification checklist.
```
1. Run scripts/verify-env.ts
2. Check Supabase connection
3. Verify Retell agent is active
4. Check Cal.com event type is reachable
5. Verify demo tenant "Salon Helmi" exists with correct config
6. Fire a test webhook via scripts/test-call.ts
7. Verify booking appears in DB
8. Report pass/fail for each check
```

## /seed-demo
Seed demo data for Salon Helmi.
```
1. Run scripts/setup-demo.ts
2. Creates/updates Salon Helmi tenant
3. Creates sample call history (last 7 days)
4. Creates sample bookings (next 3 days)
5. Verifies everything looks correct
```

## /create-tenant
Create a new tenant (manual onboarding).
Usage: /create-tenant --name "Salon Name" --email "owner@salon.fi" --phone "+358401234567"
```
1. Create Supabase auth user with provided email
2. Create tenant record in DB
3. Create Retell agent with correct system prompt (injecting business name)
4. Create Cal.com user and event type (45 min haircut)
5. Link Retell agent ID and Cal.com event type ID to tenant record
6. Send welcome email via Resend with login link and phone number
7. Report success with tenant ID and phone number assigned
```

## /health-check
Full system health check.
```
1. GET /api/health — backend up?
2. Supabase MCP — DB reachable?
3. Check Retell API key valid (GET https://api.retellai.com/v2/agent)
4. Check Cal.com API key valid
5. Check Resend API key valid
6. Check Sentry connected
7. Report status of each service (✅ / ❌)
```