import type { MiddlewareHandler } from 'hono'
import { createClient } from '@supabase/supabase-js'
import logger from '../lib/logger.js'
import type { HonoVariables } from '../types/index.js'

const supabase = createClient(
  process.env['SUPABASE_URL'] ?? '',
  process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
)

export const authMiddleware: MiddlewareHandler<{ Variables: HonoVariables }> = async (c, next) => {
  const authHeader = c.req.header('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: 'Missing or invalid Authorization header' }, 401)
  }

  const token = authHeader.slice(7)
  const { data, error } = await supabase.auth.getUser(token)

  if (error || !data.user?.email) {
    logger.warn({ error: error?.message }, 'Auth token verification failed')
    return c.json({ error: 'Invalid or expired token' }, 401)
  }

  c.set('userEmail', data.user.email)
  return next()
}
