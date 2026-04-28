/**
 * Verifies that all required environment variables are set and services are reachable.
 * Run: pnpm demo:verify
 */
import { createClient } from '@supabase/supabase-js'

let passed = 0
let failed = 0

function check(name: string, value: boolean, detail?: string) {
  const icon = value ? '✓' : '✗'
  const status = value ? 'PASS' : 'FAIL'
  console.log(`  ${icon} [${status}] ${name}${detail ? ` — ${detail}` : ''}`)
  if (value) passed++
  else failed++
}

console.log('\n🔍 AppointmentAI — Environment Verification\n')

// ─── Environment variables ────────────────────────────────────────────────────
console.log('Environment Variables:')

const requiredVars = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'DATABASE_URL',
  'RETELL_API_KEY',
  'RETELL_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'API_BASE_URL',
  'FRONTEND_URL',
]

for (const v of requiredVars) {
  check(v, !!process.env[v], process.env[v] ? 'set' : 'MISSING')
}

const optionalVars = ['CALCOM_API_KEY', 'SENTRY_DSN']
for (const v of optionalVars) {
  const val = process.env[v]
  console.log(`  ~ [OPT] ${v} — ${val ? 'set' : 'not set'}`)
}

// ─── Supabase connection ──────────────────────────────────────────────────────
console.log('\nService Connectivity:')

try {
  const supabase = createClient(
    process.env['SUPABASE_URL'] ?? '',
    process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
  )
  const { error } = await supabase.from('tenants').select('id').limit(1)
  check('Supabase connection', !error, error?.message)
} catch (e) {
  check('Supabase connection', false, String(e))
}

// ─── Retell API ───────────────────────────────────────────────────────────────
try {
  const res = await fetch('https://api.retellai.com/list-agents', {
    headers: { Authorization: `Bearer ${process.env['RETELL_API_KEY']}` },
  })
  check('Retell API', res.ok, res.ok ? `${res.status} OK` : `HTTP ${res.status}`)
} catch (e) {
  check('Retell API', false, String(e))
}

// ─── Cal.com API ──────────────────────────────────────────────────────────────
if (process.env['CALCOM_API_KEY']) {
  try {
    const res = await fetch(
      `https://api.cal.com/v1/event-types?apiKey=${process.env['CALCOM_API_KEY']}`,
    )
    check('Cal.com API', res.ok, res.ok ? `${res.status} OK` : `HTTP ${res.status}`)
  } catch (e) {
    check('Cal.com API', false, String(e))
  }
} else {
  console.log('  ~ [SKIP] Cal.com API — CALCOM_API_KEY not set')
}

// ─── Backend health ───────────────────────────────────────────────────────────
try {
  const baseUrl = process.env['API_BASE_URL'] ?? 'http://localhost:3001'
  const res = await fetch(`${baseUrl}/api/health`)
  const json = res.ok ? (await res.json() as { status: string }) : null
  check('Backend health endpoint', res.ok && json?.status === 'ok', res.ok ? 'reachable' : `HTTP ${res.status}`)
} catch (e) {
  check('Backend health endpoint', false, 'Not reachable — is the server running?')
}

// ─── Demo tenant ─────────────────────────────────────────────────────────────
try {
  const supabase = createClient(
    process.env['SUPABASE_URL'] ?? '',
    process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
  )
  const { data } = await supabase
    .from('tenants')
    .select('name, retell_agent_id')
    .eq('slug', 'salon-helmi')
    .limit(1)
  const demo = data?.[0] as { name: string; retell_agent_id: string | null } | undefined
  check(
    'Demo tenant (Salon Helmi)',
    !!demo,
    demo ? `agent: ${demo.retell_agent_id ?? 'not set'}` : 'Run pnpm demo:seed first',
  )
} catch (e) {
  check('Demo tenant', false, String(e))
}

// ─── Summary ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(50)}`)
console.log(`  Passed: ${passed}  Failed: ${failed}`)

if (failed > 0) {
  console.log('\n❌ Verification failed. Fix the issues above before the demo.\n')
  process.exit(1)
} else {
  console.log('\n✅ All checks passed. Ready for demo!\n')
}
