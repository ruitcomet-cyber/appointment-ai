import { Hono } from 'hono'
import { eq, desc, count } from 'drizzle-orm'
import { db, schema } from '../lib/db.js'
import { cancelBooking } from '../services/calcom.js'
import logger from '../lib/logger.js'
import type { HonoVariables, ApiBooking, PaginatedBookings } from '../types/index.js'

const bookingsRouter = new Hono<{ Variables: HonoVariables }>()

bookingsRouter.get('/bookings', async (c) => {
  const tenant = c.get('tenant')
  const page = Math.max(1, parseInt(c.req.query('page') ?? '1', 10))
  const limit = Math.min(100, Math.max(1, parseInt(c.req.query('limit') ?? '20', 10)))
  const offset = (page - 1) * limit

  const [rows, [countRow]] = await Promise.all([
    db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.tenantId, tenant.id))
      .orderBy(desc(schema.bookings.startsAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(schema.bookings)
      .where(eq(schema.bookings.tenantId, tenant.id)),
  ])

  const bookings: ApiBooking[] = rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    callId: row.callId,
    calBookingId: row.calBookingId,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    serviceType: row.serviceType,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status as ApiBooking['status'],
    createdAt: row.createdAt.toISOString(),
  }))

  const response: PaginatedBookings = { bookings, total: countRow?.total ?? 0 }
  return c.json(response)
})

bookingsRouter.get('/bookings/:id', async (c) => {
  const tenant = c.get('tenant')
  const id = c.req.param('id')

  const [row] = await db
    .select()
    .from(schema.bookings)
    .where(eq(schema.bookings.id, id))
    .limit(1)

  if (!row || row.tenantId !== tenant.id) {
    return c.json({ error: 'Booking not found' }, 404)
  }

  const booking: ApiBooking = {
    id: row.id,
    tenantId: row.tenantId,
    callId: row.callId,
    calBookingId: row.calBookingId,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    serviceType: row.serviceType,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status as ApiBooking['status'],
    createdAt: row.createdAt.toISOString(),
  }

  return c.json(booking)
})

bookingsRouter.post('/bookings/:id/cancel', async (c) => {
  const tenant = c.get('tenant')
  const id = c.req.param('id')

  const [row] = await db
    .select()
    .from(schema.bookings)
    .where(eq(schema.bookings.id, id))
    .limit(1)

  if (!row || row.tenantId !== tenant.id) {
    return c.json({ error: 'Booking not found' }, 404)
  }

  if (row.status === 'cancelled') {
    return c.json({ error: 'Booking is already cancelled' }, 400)
  }

  if (row.calBookingUid && tenant.calApiKey) {
    try {
      await cancelBooking(tenant.calApiKey, row.calBookingUid)
    } catch (error) {
      logger.error({ bookingId: id, error }, 'Cal.com cancellation failed')
    }
  }

  await db
    .update(schema.bookings)
    .set({ status: 'cancelled' })
    .where(eq(schema.bookings.id, id))

  logger.info({ bookingId: id, tenantId: tenant.id }, 'Booking cancelled')
  return c.json({ success: true })
})

export default bookingsRouter
