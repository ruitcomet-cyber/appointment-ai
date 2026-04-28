import { Hono } from 'hono'
import type { HonoVariables, UsageResponse } from '../types/index.js'
import { PLAN_LIMITS as planLimits } from '../types/index.js'

const usageRouter = new Hono<{ Variables: HonoVariables }>()

usageRouter.get('/usage', (c) => {
  const tenant = c.get('tenant')
  const plan = tenant.plan as keyof typeof planLimits
  const limits = planLimits[plan] ?? planLimits['starter']

  if (!limits) {
    return c.json({ error: 'Unknown plan' }, 500)
  }

  const response: UsageResponse = {
    minutesUsed: tenant.minutesUsedThisCycle,
    plan: plan as UsageResponse['plan'],
    limit: limits.minutes,
    overageRate: limits.overageRate,
    billingCycleStart: tenant.billingCycleStart.toISOString(),
  }

  return c.json(response)
})

export default usageRouter
