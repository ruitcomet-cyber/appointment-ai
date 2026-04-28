import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { createClient } from '@supabase/supabase-js'
import { db, schema } from '../lib/db.js'
import logger from '../lib/logger.js'
import type { TenantConfig } from '../types/index.js'

const authRouter = new Hono()

const supabase = createClient(
  process.env['SUPABASE_URL'] ?? '',
  process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
)

authRouter.post('/verify', async (c) => {
  const authHeader = c.req.header('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: 'Missing Authorization header' }, 401)
  }

  const token = authHeader.slice(7)
  const { data, error } = await supabase.auth.getUser(token)

  if (error || !data.user?.email) {
    logger.warn({ error: error?.message }, 'Token verification failed')
    return c.json({ error: 'Invalid token' }, 401)
  }

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.ownerEmail, data.user.email))
    .limit(1)

  if (!tenant) {
    return c.json({ error: 'No tenant for this account' }, 403)
  }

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

  return c.json({ tenant: config })
})

export default authRouter
