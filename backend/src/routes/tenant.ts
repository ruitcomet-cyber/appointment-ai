import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '../lib/db.js'
import { syncAgent } from '../services/retell.js'
import logger from '../lib/logger.js'
import type { HonoVariables, TenantConfig } from '../types/index.js'

const tenantRouter = new Hono<{ Variables: HonoVariables }>()

tenantRouter.get('/tenant', (c) => {
  const tenant = c.get('tenant')

  const config: TenantConfig = {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    plan: tenant.plan as 'starter' | 'growth' | 'pro',
    minutesUsedThisCycle: tenant.minutesUsedThisCycle,
    billingCycleStart: tenant.billingCycleStart.toISOString(),
    isActive: tenant.isActive,
    retellAgentId: tenant.retellAgentId,
    retellPhoneNumber: tenant.retellPhoneNumber,
    transferPhoneNumber: tenant.transferPhoneNumber,
  }

  return c.json(config)
})

const UpdateTenantSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  transferPhoneNumber: z.string().optional(),
  businessHours: z.string().optional(),
})

tenantRouter.put('/tenant', async (c) => {
  const tenant = c.get('tenant')
  const body = await c.req.json()
  const parsed = UpdateTenantSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ error: 'Invalid request body', details: parsed.error.flatten() }, 400)
  }

  const updates: Partial<typeof schema.tenants.$inferInsert> = {}
  if (parsed.data.name !== undefined) updates.name = parsed.data.name
  if (parsed.data.transferPhoneNumber !== undefined) {
    updates.transferPhoneNumber = parsed.data.transferPhoneNumber
  }

  const [updated] = await db
    .update(schema.tenants)
    .set(updates)
    .where(eq(schema.tenants.id, tenant.id))
    .returning()

  if (!updated) {
    return c.json({ error: 'Update failed' }, 500)
  }

  if (updated.retellAgentId) {
    try {
      await syncAgent({
        agentId: updated.retellAgentId,
        tenantName: updated.name,
        transferNumber: updated.transferPhoneNumber ?? '',
        businessHours: parsed.data.businessHours ?? 'Mon-Fri 9:00-18:00',
      })
    } catch (error) {
      logger.error({ tenantId: tenant.id, error }, 'Agent sync after tenant update failed')
    }
  }

  const config: TenantConfig = {
    id: updated.id,
    name: updated.name,
    slug: updated.slug,
    plan: updated.plan as 'starter' | 'growth' | 'pro',
    minutesUsedThisCycle: updated.minutesUsedThisCycle,
    billingCycleStart: updated.billingCycleStart.toISOString(),
    isActive: updated.isActive,
    retellAgentId: updated.retellAgentId,
    retellPhoneNumber: updated.retellPhoneNumber,
    transferPhoneNumber: updated.transferPhoneNumber,
  }

  return c.json(config)
})

export default tenantRouter
