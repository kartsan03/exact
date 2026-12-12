// Vercel function wrapper: method check, JSON, per-IP caps, plain error messages.
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { UpstreamError } from './cg.ts'
import { env } from './env.ts'
import { CapError, take } from './limits.ts'
import { ParseError } from './solanapay.ts'

export type Ctx = { body: Record<string, unknown>; query: Record<string, string>; ip: string }

export function route(method: 'GET' | 'POST', fn: (ctx: Ctx) => Promise<unknown>) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader('cache-control', 'no-store')
    if (req.method !== method) return res.status(405).json({ error: 'method not allowed' })
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? 'unknown').split(',')[0].trim()
    if (!take(`ip:m:${ip}`, env.ipPerMinute(), 60_000) || !take(`ip:d:${ip}`, env.ipPerDay(), 86_400_000)) {
      return res.status(429).json({ error: 'Too many requests from this network. Try again in a minute.', code: 'cap' })
    }
    const body = typeof req.body === 'object' && req.body ? (req.body as Record<string, unknown>) : safeJson(req.body)
    const query = Object.fromEntries(Object.entries(req.query ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)]))
    try {
      const out = await fn({ body, query, ip })
      return res.status(200).json(out)
    } catch (e) {
      // e.g. a failed mainnet simulation keeps its program logs here: server logs only, never in the response
      if (e instanceof Error && 'detail' in e) console.warn(req.url, e.message, JSON.stringify(e.detail))
      const { status, payload } = toError(e)
      return res.status(status).json(payload)
    }
  }
}

export function toError(e: unknown): { status: number; payload: Record<string, unknown> } {
  if (e instanceof CapError) return { status: 429, payload: { error: `Limit reached (${e.what}). Try again later.`, code: 'cap' } }
  if (e instanceof ParseError) return { status: 400, payload: { error: e.message, code: 'bad_link' } }
  if (e instanceof UpstreamError) return { status: 502, payload: { error: `${e.source} is slow or unavailable right now.`, code: 'upstream', source: e.source } }
  const msg = e instanceof Error ? e.message : String(e)
  return { status: 400, payload: { error: msg, code: 'bad_request' } }
}

function safeJson(b: unknown): Record<string, unknown> {
  if (typeof b !== 'string') return {}
  try {
    return JSON.parse(b)
  } catch {
    return {}
  }
}

export function str(v: unknown, name: string, max = 2000): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw new Error(`missing or bad ${name}`)
  return v
}
export function cluster(v: unknown): 'mainnet' | 'devnet' {
  return v === 'mainnet' ? 'mainnet' : 'devnet'
}
