import { describe, expect, it } from 'vitest'
import { cached, clearCache } from '../lib/cache.ts'
import { resetLimits, take } from '../lib/limits.ts'

describe('caps', () => {
  it('allows up to the limit per window, then refuses, then resets', () => {
    resetLimits()
    expect([1, 2, 3].map(() => take('k', 2, 1000, 0))).toEqual([true, true, false])
    expect(take('k', 2, 1000, 1001)).toBe(true)
  })
})

describe('cache', () => {
  it('coalesces concurrent loads and serves the cached value', async () => {
    clearCache()
    let calls = 0
    const load = async () => {
      calls += 1
      await new Promise((r) => setTimeout(r, 10))
      return 42
    }
    const [a, b] = await Promise.all([cached('x', 1000, load), cached('x', 1000, load)])
    expect([a, b, calls]).toEqual([42, 42, 1])
    expect(await cached('x', 1000, load)).toBe(42)
    expect(calls).toBe(1)
  })
  it('does not cache failures', async () => {
    clearCache()
    let n = 0
    const flaky = async () => {
      n += 1
      if (n === 1) throw new Error('boom')
      return 'ok'
    }
    await expect(cached('y', 1000, flaky)).rejects.toThrow('boom')
    expect(await cached('y', 1000, flaky)).toBe('ok')
  })
})
