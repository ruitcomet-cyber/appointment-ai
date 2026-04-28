/**
 * Retell custom function endpoints — called by Retell AI during live calls.
 * No JWT auth (Retell is the caller). Tenant identified by tenant_id in body.
 * These are registered as custom tools in the Retell agent config.
 */
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '../lib/db.js'
import { checkAvailability, createBooking } from '../services/calcom.js'
import logger from '../lib/logger.js'

const toolsRouter = new Hono()

const CheckAvailabilitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  tenant_id: z.string().uuid(),
})

const CreateBookingSchema = z.object({
  customer_name: z.string().min(1),
  customer_phone: z.string().default('unknown'),
  start_time: z.string(),
  tenant_id: z.string().uuid(),
})

toolsRouter.post('/check-availability', async (c) => {
  const body = await c.req.json()
  const parsed = CheckAvailabilitySchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ error: 'Invalid parameters', details: parsed.error.flatten() }, 400)
  }

  const { date, tenant_id } = parsed.data

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenant_id))
    .limit(1)

  if (!tenant?.calApiKey || !tenant.calEventTypeId) {
    logger.error({ tenantId: tenant_id }, 'Tenant missing Cal.com config')
    return c.json({ available: false, message: 'Calendar not configured' })
  }

  try {
    const slots = await checkAvailability(tenant.calApiKey, tenant.calEventTypeId, date)

    if (slots.length === 0) {
      return c.json({
        available: false,
        message: `No available slots on ${date}. Please ask for another date.`,
      })
    }

    const formatted = slots.slice(0, 5).map((s) => {
      const time = new Date(s.startTime).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Helsinki',
      })
      return { start_time: s.startTime, display: time }
    })

    return c.json({ available: true, slots: formatted })
  } catch (error) {
    logger.error({ tenantId: tenant_id, date, error }, 'checkAvailability failed')
    return c.json({ available: false, message: 'Unable to check availability. Please try another day.' })
  }
})

toolsRouter.post('/create-booking', async (c) => {
  const body = await c.req.json()
  const parsed = CreateBookingSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid booking parameters' }, 400)
  }

  const { customer_name, customer_phone, start_time, tenant_id } = parsed.data

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenant_id))
    .limit(1)

  if (!tenant?.calApiKey || !tenant.calEventTypeId) {
    logger.error({ tenantId: tenant_id }, 'Tenant missing Cal.com config for booking')
    return c.json({ success: false, error: 'Calendar not configured' })
  }

  try {
    const calBooking = await createBooking(
      tenant.calApiKey,
      tenant.calEventTypeId,
      start_time,
      customer_name,
      customer_phone,
    )

    const startDate = new Date(start_time)
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000)

    // Insert booking into our DB — this triggers Supabase Realtime → dashboard update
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

    logger.info(
      { bookingId: booking?.id, calBookingId: calBooking.id, tenantId: tenant_id },
      'Booking created via live call tool',
    )

    const displayTime = startDate.toLocaleString('en-GB', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Helsinki',
    })

    return c.json({
      success: true,
      booking_id: booking?.id,
      confirmation_message: `Appointment confirmed for ${customer_name} on ${displayTime}.`,
    })
  } catch (error) {
    logger.error({ tenantId: tenant_id, start_time, error }, 'createBooking failed')
    return c.json({
      success: false,
      error: 'Failed to create booking. Please try again or contact the salon.',
    })
  }
})

export default toolsRouter
