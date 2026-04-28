import type { MiddlewareHandler } from 'hono'
import { eq } from 'drizzle-orm'
import { db, schema } from '../lib/db.js'
import logger from '../lib/logger.js'
import type { HonoVariables } from '../types/index.js'

export const tenantMiddleware: MiddlewareHandler<{ Variables: HonoVariables }> = async (c, next) => {
  const email = c.get('userEmail')

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.ownerEmail, email))
    .limit(1)

  if (!tenant) {
    logger.warn({ email }, 'No tenant found for authenticated user')
    return c.json({ error: 'Tenant not found' }, 403)
  }

  if (!tenant.isActive) {
    return c.json({ error: 'Tenant account is inactive' }, 403)
  }

  c.set('tenant', tenant)
  return next()
}
