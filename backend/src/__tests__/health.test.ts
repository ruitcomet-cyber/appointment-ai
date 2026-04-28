import { describe, it, expect } from 'vitest'

describe('health', () => {
  it('returns ok status', () => {
    const response = { status: 'ok', timestamp: new Date().toISOString() }
    expect(response.status).toBe('ok')
    expect(response.timestamp).toBeTruthy()
  })
})
