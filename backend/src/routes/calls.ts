import { Hono } from 'hono'
import { eq, desc, count } from 'drizzle-orm'
import { db, schema } from '../lib/db.js'
import type { HonoVariables, ApiCall, PaginatedCalls } from '../types/index.js'

const callsRouter = new Hono<{ Variables: HonoVariables }>()

callsRouter.get('/calls', async (c) => {
  const tenant = c.get('tenant')
  const page = Math.max(1, parseInt(c.req.query('page') ?? '1', 10))
  const limit = Math.min(100, Math.max(1, parseInt(c.req.query('limit') ?? '20', 10)))
  const offset = (page - 1) * limit

  const [rows, [countRow]] = await Promise.all([
    db
      .select()
      .from(schema.calls)
      .where(eq(schema.calls.tenantId, tenant.id))
      .orderBy(desc(schema.calls.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(schema.calls)
      .where(eq(schema.calls.tenantId, tenant.id)),
  ])

  const calls: ApiCall[] = rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    retellCallId: row.retellCallId,
    callerNumber: row.callerNumber,
    durationSeconds: row.durationSeconds,
    languageDetected: row.languageDetected as ApiCall['languageDetected'],
    outcome: row.outcome as ApiCall['outcome'],
    transcript: row.transcript as ApiCall['transcript'],
    recordingUrl: row.recordingUrl,
    createdAt: row.createdAt.toISOString(),
  }))

  const response: PaginatedCalls = {
    calls,
    total: countRow?.total ?? 0,
  }

  return c.json(response)
})

callsRouter.get('/calls/:id', async (c) => {
  const tenant = c.get('tenant')
  const id = c.req.param('id')

  const [row] = await db
    .select()
    .from(schema.calls)
    .where(eq(schema.calls.id, id))
    .limit(1)

  if (!row || row.tenantId !== tenant.id) {
    return c.json({ error: 'Call not found' }, 404)
  }

  const call: ApiCall = {
    id: row.id,
    tenantId: row.tenantId,
    retellCallId: row.retellCallId,
    callerNumber: row.callerNumber,
    durationSeconds: row.durationSeconds,
    languageDetected: row.languageDetected as ApiCall['languageDetected'],
    outcome: row.outcome as ApiCall['outcome'],
    transcript: row.transcript as ApiCall['transcript'],
    recordingUrl: row.recordingUrl,
    createdAt: row.createdAt.toISOString(),
  }

  return c.json(call)
})

export default callsRouter
