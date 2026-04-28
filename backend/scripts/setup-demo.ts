/**
 * Seeds demo tenant "Salon Helmi" with realistic Finnish data.
 * Run: pnpm demo:seed
 */
import { drizzle } from 'drizzle-orm/node-postgres'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
import * as schema from '../src/db/schema.js'
import { eq } from 'drizzle-orm'

const pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'] })
const db = drizzle(pool, { schema })

const supabaseAdmin = createClient(
  process.env['SUPABASE_URL'] ?? '',
  process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
)

const DEMO_EMAIL = 'demo@appointmentai.fi'
const DEMO_NAME = 'Salon Helmi'
const DEMO_SLUG = 'salon-helmi'

console.log('Seeding demo tenant: Salon Helmi...')

// Upsert auth user
const { data: existing } = await supabaseAdmin.auth.admin.listUsers()
let userId = existing?.users.find((u) => u.email === DEMO_EMAIL)?.id

if (!userId) {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: DEMO_EMAIL,
    password: 'Demo2024!AppointmentAI',
    email_confirm: true,
  })
  if (error) throw error
  userId = data.user.id
  console.log('✓ Demo auth user created')
} else {
  console.log('✓ Demo auth user already exists')
}

// Upsert tenant record
let [tenant] = await db
  .select()
  .from(schema.tenants)
  .where(eq(schema.tenants.ownerEmail, DEMO_EMAIL))
  .limit(1)

if (!tenant) {
  const [created] = await db.insert(schema.tenants).values({
    name: DEMO_NAME,
    slug: DEMO_SLUG,
    ownerEmail: DEMO_EMAIL,
    transferPhoneNumber: '+358401234567',
    plan: 'starter',
    calEventTypeId: process.env['CALCOM_EVENT_TYPE_ID'] ?? null,
    calApiKey: process.env['CALCOM_API_KEY'] ?? null,
  }).returning()
  tenant = created
  console.log(`✓ Demo tenant created: ${tenant?.id}`)
} else {
  console.log(`✓ Demo tenant already exists: ${tenant.id}`)
}

if (!tenant) throw new Error('Failed to get or create tenant')

// Seed past calls (mix of Finnish and English, various outcomes)
const now = new Date()
const pastCalls = [
  { fi: true, booked: true, name: 'Matti Virtanen', mins: 3 },
  { fi: true, booked: true, name: 'Liisa Mäkinen', mins: 4 },
  { fi: false, booked: true, name: 'Sarah Johnson', mins: 5 },
  { fi: true, booked: false, name: 'Unknown', mins: 2 },
  { fi: true, booked: true, name: 'Juha Korhonen', mins: 6 },
  { fi: false, booked: false, name: 'Unknown', mins: 1 },
  { fi: true, booked: true, name: 'Anna Leinonen', mins: 4 },
  { fi: true, booked: true, name: 'Pekka Järvinen', mins: 3 },
  { fi: false, booked: true, name: 'Emma Williams', mins: 5 },
  { fi: true, booked: false, name: 'Unknown', mins: 2 },
]

for (let i = 0; i < pastCalls.length; i++) {
  const call = pastCalls[i]
  if (!call) continue
  const daysAgo = i + 1
  const callTime = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000)

  const [insertedCall] = await db.insert(schema.calls).values({
    tenantId: tenant.id,
    retellCallId: `demo-call-${i}-${Date.now()}`,
    callerNumber: `+35840${1000000 + i}`,
    durationSeconds: call.mins * 60,
    languageDetected: call.fi ? 'fi' : 'en',
    outcome: call.booked ? 'booked' : 'no_slots',
    transcript: [
      { role: 'agent', content: call.fi
        ? `Hei, ${DEMO_NAME}, kuinka voin auttaa? Hello, ${DEMO_NAME}, how can I help you?`
        : `Hello, ${DEMO_NAME}, how can I help you?` },
      { role: 'user', content: call.fi
        ? 'Haluaisin varata hiustenleikkauksen.'
        : 'I would like to book a haircut.' },
      { role: 'agent', content: call.fi
        ? 'Selvä, milloin sopisi teille?'
        : 'Of course, when would be convenient for you?' },
    ],
    createdAt: callTime,
  }).returning()

  if (call.booked && insertedCall) {
    const startTime = new Date(callTime.getTime() + 2 * 24 * 60 * 60 * 1000)
    startTime.setHours(10 + (i % 6), 0, 0, 0)
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000)

    await db.insert(schema.bookings).values({
      tenantId: tenant.id,
      callId: insertedCall.id,
      calBookingId: `demo-booking-${i}-${Date.now()}`,
      customerName: call.name,
      customerPhone: `+35840${1000000 + i}`,
      serviceType: 'haircut',
      startsAt: startTime,
      endsAt: endTime,
      status: 'confirmed',
      confirmationEmailSent: true,
      createdAt: callTime,
    })
  }
}

await pool.end()

console.log(`
✅ Demo data seeded!

  Tenant: ${DEMO_NAME}
  Email:  ${DEMO_EMAIL}
  Pass:   Demo2024!AppointmentAI

  Calls seeded: ${pastCalls.length}
  Bookings seeded: ${pastCalls.filter((c) => c.booked).length}
`)
