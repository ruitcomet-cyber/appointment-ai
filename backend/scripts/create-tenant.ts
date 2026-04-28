/**
 * Usage: pnpm tenant:create --name "Salon Name" --email "owner@salon.fi" --transfer "+358401234567"
 *
 * Creates: Supabase auth user + tenant DB record + Retell agent + Cal.com event type linkage
 */
import { createClient } from '@supabase/supabase-js'
import { drizzle } from 'drizzle-orm/node-postgres'
import { eq } from 'drizzle-orm'
import pg from 'pg'
import { createAgent } from '../src/services/retell.js'
import * as schema from '../src/db/schema.js'

const args = process.argv.slice(2)
const get = (flag: string) => {
  const idx = args.indexOf(flag)
  return idx !== -1 ? args[idx + 1] : undefined
}

const name = get('--name')
const email = get('--email')
const transfer = get('--transfer') ?? ''
const calEventTypeId = get('--cal-event-type-id') ?? ''
const calApiKey = get('--cal-api-key') ?? process.env['CALCOM_API_KEY'] ?? ''

if (!name || !email) {
  console.error('Usage: pnpm tenant:create --name <name> --email <email> [--transfer <phone>] [--cal-event-type-id <id>] [--cal-api-key <key>]')
  process.exit(1)
}

const supabaseAdmin = createClient(
  process.env['SUPABASE_URL'] ?? '',
  process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
)

const pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'] })
const db = drizzle(pool, { schema })

const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
const apiBaseUrl = process.env['API_BASE_URL'] ?? 'http://localhost:3001'
const businessHours = 'Mon-Fri 9:00-18:00, Sat 9:00-15:00'

console.log(`\nCreating tenant: ${name} (${email})`)

// 1. Create Supabase auth user
const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
  email,
  password: `Tmp${Math.random().toString(36).slice(2)}!`,
  email_confirm: true,
})

if (authError) {
  console.error('Failed to create auth user:', authError.message)
  process.exit(1)
}

console.log(`✓ Auth user created: ${authData.user.id}`)

// 2. Insert tenant record (no retell_agent_id yet)
const [tenant] = await db.insert(schema.tenants).values({
  name,
  slug,
  ownerEmail: email,
  transferPhoneNumber: transfer,
  calEventTypeId: calEventTypeId || null,
  calApiKey: calApiKey || null,
}).returning()

if (!tenant) {
  console.error('Failed to create tenant record')
  process.exit(1)
}

console.log(`✓ Tenant record created: ${tenant.id}`)

// 3. Create Retell agent
let agentId = ''
try {
  const result = await createAgent({
    tenantId: tenant.id,
    tenantName: name,
    transferNumber: transfer,
    businessHours,
    apiBaseUrl,
  })
  agentId = result.agentId
  console.log(`✓ Retell agent created: ${agentId}`)
} catch (err) {
  console.error('Retell agent creation failed (set RETELL_API_KEY):', err)
}

// 4. Update tenant with agent ID
if (agentId) {
  await db
    .update(schema.tenants)
    .set({ retellAgentId: agentId })
    .where(eq(schema.tenants.id, tenant.id))
}

await pool.end()

console.log(`
✅ Tenant created successfully!

  Name:      ${name}
  Email:     ${email}
  Tenant ID: ${tenant.id}
  Slug:      ${slug}
  Agent ID:  ${agentId || 'Not created (set RETELL_API_KEY)'}

Next steps:
  1. Send the owner a password reset email via Supabase dashboard
  2. Configure Cal.com event type and update the tenant with --cal-event-type-id
  3. Assign a phone number in Retell dashboard and update retell_phone_number in DB
`)
