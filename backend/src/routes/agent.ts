import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '../lib/db.js'
import { syncAgent } from '../services/retell.js'
import { createBooking } from '../services/calcom.js'
import logger from '../lib/logger.js'
import type { HonoVariables } from '../types/index.js'

const agentRouter = new Hono<{ Variables: HonoVariables }>()

agentRouter.post('/agent/sync', async (c) => {
  const tenant = c.get('tenant')

  if (!tenant.retellAgentId) {
    return c.json({ error: 'No Retell agent configured for this tenant' }, 400)
  }

  await syncAgent({
    agentId: tenant.retellAgentId,
    tenantName: tenant.name,
    transferNumber: tenant.transferPhoneNumber ?? '',
    businessHours: 'Mon-Fri 9:00-18:00, Sat 9:00-15:00',
  })

  logger.info({ tenantId: tenant.id, agentId: tenant.retellAgentId }, 'Agent synced')
  return c.json({ success: true })
})

// Fallback booking endpoint — used when Retell's primary booking function fails
const FallbackBookingSchema = z.object({
  tenant_id: z.string().uuid(),
  customer_name: z.string().min(1),
  customer_phone: z.string().default('unknown'),
  start_time: z.string(),
})

agentRouter.post('/book-fallback', async (c) => {
  const body = await c.req.json()
  const parsed = FallbackBookingSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ error: 'Invalid request', details: parsed.error.flatten() }, 400)
  }

  const { tenant_id, customer_name, customer_phone, start_time } = parsed.data

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenant_id))
    .limit(1)

  if (!tenant?.calApiKey || !tenant.calEventTypeId) {
    return c.json({ success: false, error: 'Tenant Cal.com not configured' }, 400)
  }

  const calBooking = await createBooking(
    tenant.calApiKey,
    tenant.calEventTypeId,
    start_time,
    customer_name,
    customer_phone,
  )

  const startDate = new Date(start_time)
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000)

  const [booking] = await db
    .insert(schema.bookings)
    .values({
      tenantId: tenant_id,
      calBookingId: String(calBooking.id),
      calBookingUid: calBooking.uid,
      customerName: customer_name,
      customerPhone: customer_phone === 'unknown' ? null : customer_phone,
      serviceType: 'haircut',
      startsAt: startDate,
      endsAt: endDate,
      status: 'confirmed',
    })
    .returning()

  logger.info({ bookingId: booking?.id, tenantId: tenant_id }, 'Fallback booking created')

  return c.json({ success: true, booking_id: booking?.id })
})

export default agentRouter
