// Fixed-window counters for hard caps. Per instance; the caps are conservative on purpose.
type Window = { start: number; count: number }
const windows = new Map<string, Window>()

export function take(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const w = windows.get(key)
  if (!w || now - w.start >= windowMs) {
    windows.set(key, { start: now, count: 1 })
    return limit >= 1
  }
  if (w.count >= limit) return false
  w.count += 1
  return true
}

export function resetLimits() {
  windows.clear()
}

export class CapError extends Error {
  constructor(public readonly what: string) {
    super(`cap reached: ${what}`)
  }
}
