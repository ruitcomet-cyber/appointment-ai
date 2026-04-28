import './instrument.js'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import * as Sentry from '@sentry/node'
import logger from './lib/logger.js'
import { authMiddleware } from './middleware/auth.js'
import { tenantMiddleware } from './middleware/tenant.js'
import webhooksRouter from './routes/webhooks.js'
import toolsRouter from './routes/tools.js'
import authRouter from './routes/auth.js'
import tenantRouter from './routes/tenant.js'
import callsRouter from './routes/calls.js'
import bookingsRouter from './routes/bookings.js'
import usageRouter from './routes/usage.js'
import agentRouter from './routes/agent.js'
import type { HonoVariables } from './types/index.js'

const app = new Hono()

app.use(
  '*',
  cors({
    origin: [
      process.env['FRONTEND_URL'] ?? 'https://app.appointmentai.fi',
      'http://localhost:3000',
    ],
    allowMethods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86400,
  }),
)

// ─── Public routes ─────────────────────────────────────────────────────────────
app.get('/api/health', (c) =>
  c.json({ status: 'ok', timestamp: new Date().toISOString() }),
)

// Retell post-call webhook — HMAC auth, no JWT
app.route('/webhooks', webhooksRouter)

// Retell live-call tools — called during active calls, tenant_id in body
app.route('/api/tools', toolsRouter)

// Auth verification — verifies JWT and returns tenant config
app.route('/api/auth', authRouter)

// ─── Authenticated routes ──────────────────────────────────────────────────────
const authenticated = new Hono<{ Variables: HonoVariables }>()
authenticated.use('*', authMiddleware)
authenticated.use('*', tenantMiddleware)

authenticated.route('/', tenantRouter)
authenticated.route('/', callsRouter)
authenticated.route('/', bookingsRouter)
authenticated.route('/', usageRouter)
authenticated.route('/', agentRouter)

app.route('/api', authenticated)

// ─── Global error handler ─────────────────────────────────────────────────────
app.onError((err, c) => {
  Sentry.captureException(err)
  logger.error({ err: err.message, stack: err.stack }, 'Unhandled error')
  return c.json({ error: 'Internal server error' }, 500)
})

app.notFound((c) => c.json({ error: 'Not found' }, 404))

// ─── Start server ─────────────────────────────────────────────────────────────
const port = parseInt(process.env['PORT'] ?? '3001', 10)

serve({ fetch: app.fetch, port }, () => {
  logger.info({ port, env: process.env['NODE_ENV'] ?? 'development' }, 'AppointmentAI backend started')
})

export default app
