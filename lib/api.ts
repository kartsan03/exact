import { AppConfig } from '@/constants/app-config'
import { isAddress } from '@solana/kit'
import type {
  Analysis,
  AnalyzeInput,
  Bill,
  BillScan,
  BuildInput,
  Built,
  ChargeInput,
  FaucetResult,
  Mode,
  Samples,
  SgtCheck,
  Verification,
  VerifyInput,
} from './api-types'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string | undefined,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
const strings = (value: unknown) => Array.isArray(value) && value.every((s) => typeof s === 'string')
const risks = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) &&
    value.every(
      (r) => object(r) && ['stop', 'caution', 'info'].includes(String(r.level)) && typeof r.text === 'string',
    ))
const mode = (value: unknown) => value === 'devnet' || value === 'mainnet'
const raw = (value: unknown) => typeof value === 'string' && /^\d+$/.test(value)
const decimal = (value: unknown) => typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)
const validators = {
  analyze: (v: Record<string, unknown>) =>
    mode(v.cluster) &&
    object(v.request) &&
    typeof v.request.recipient === 'string' &&
    Number.isInteger(v.request.decimals) &&
    Number(v.request.decimals) >= 0 &&
    Number(v.request.decimals) <= 18 &&
    strings(v.request.reference) &&
    object(v.guard) &&
    typeof v.guard.message === 'string' &&
    ['listed', 'lookalike', 'unlisted', 'native', 'test'].includes(String(v.guard.status)) &&
    risks(v.billRisks) &&
    object(v.bill) &&
    decimal(v.bill.amount) &&
    typeof v.bill.currency === 'string' &&
    object(v.holdings) &&
    ['wallet', 'example', 'devnet'].includes(String(v.holdings.source)) &&
    Array.isArray(v.options) &&
    v.options.every(
      (o: unknown) =>
        object(o) &&
        typeof o.mint === 'string' &&
        typeof o.symbol === 'string' &&
        Number.isInteger(o.decimals) &&
        Number(o.decimals) >= 0 &&
        Number(o.decimals) <= 18 &&
        typeof o.balance === 'number' &&
        object(o.mark) &&
        object(o.guard) &&
        strings(o.route) &&
        ['ok', 'costly', 'insufficient', 'no_route', 'unverified', 'too_small'].includes(String(o.status)),
    ) &&
    object(v.fees) &&
    Array.isArray(v.sources) &&
    v.sources.every(
      (s: unknown) => object(s) && typeof s.name === 'string' && typeof s.what === 'string' && typeof s.at === 'string',
    ) &&
    strings(v.partial) &&
    typeof v.analyzedAt === 'string',
  build: (v: Record<string, unknown>) =>
    mode(v.cluster) &&
    typeof v.tx === 'string' &&
    raw(v.payRaw) &&
    strings(v.reference) &&
    (v.reference as string[]).length > 0 &&
    typeof v.lastValidBlockHeight === 'number',
  send: (v: Record<string, unknown>) => typeof v.signature === 'string',
  verify: (v: Record<string, unknown>) =>
    ['confirmed', 'pending', 'short', 'failed'].includes(String(v.status)) &&
    raw(v.expectedRaw) &&
    typeof v.checkedAt === 'string' &&
    (v.chain === undefined ||
      (object(v.chain) &&
        Number.isSafeInteger(v.chain.slot) &&
        Number(v.chain.slot) >= 0 &&
        raw(v.chain.payeeBeforeRaw) &&
        raw(v.chain.payeeAfterRaw))) &&
    (v.status !== 'confirmed' ||
      (raw(v.payeeReceivedRaw) &&
        BigInt(String(v.payeeReceivedRaw)) >= BigInt(String(v.expectedRaw)) &&
        typeof v.signature === 'string' &&
        typeof v.explorer === 'string')),
  faucet: (v: Record<string, unknown>) => typeof v.signature === 'string' && Array.isArray(v.tokens),
  charge: (v: Record<string, unknown>) =>
    typeof v.link === 'string' &&
    v.link.startsWith('solana:') &&
    decimal(v.usdc) &&
    decimal(v.fiat) &&
    typeof v.currency === 'string' &&
    typeof v.rateAt === 'number' &&
    typeof v.ratePerUsdc === 'number' &&
    mode(v.cluster),
  'scan-bill': (v: Record<string, unknown>) =>
    (v.total === null
      ? v.source === null && v.line === null
      : decimal(v.total) && (v.source === 'total-line' || v.source === 'largest') && typeof v.line === 'string') &&
    (v.currency === null || (typeof v.currency === 'string' && /^[a-z]{3}$/.test(v.currency))) &&
    Array.isArray(v.candidates) &&
    v.candidates.every((c: unknown) => object(c) && decimal(c.amount) && typeof c.line === 'string') &&
    Number.isFinite(v.confidence) &&
    Number.isFinite(v.ms) &&
    typeof v.text === 'string',
  samples: (v: Record<string, unknown>) =>
    mode(v.cluster) &&
    Array.isArray(v.samples) &&
    v.samples.every(
      (s: unknown) => object(s) && typeof s.id === 'string' && typeof s.link === 'string' && mode(s.cluster),
    ),
  sgt: (v: Record<string, unknown>) =>
    typeof v.wallet === 'string' &&
    isAddress(v.wallet) &&
    typeof v.holds === 'boolean' &&
    (v.holds
      ? raw(v.memberNumber) && typeof v.mint === 'string' && isAddress(v.mint)
      : v.memberNumber === null && v.mint === null) &&
    typeof v.group === 'string' &&
    isAddress(v.group) &&
    typeof v.checkedAt === 'string' &&
    Number.isFinite(Date.parse(v.checkedAt)),
}

async function request<T>(
  endpoint: keyof typeof validators,
  body?: unknown,
  query = '',
  timeoutMs?: number,
): Promise<T> {
  const controller = new AbortController()
  const maxTimeout = endpoint === 'scan-bill' ? 30_000 : 15_000
  const timer = setTimeout(() => controller.abort(), Math.min(maxTimeout, Math.max(1, timeoutMs ?? maxTimeout)))
  try {
    const response = await fetch(`${AppConfig.apiBase}/api/${endpoint}${query}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal,
    })
    const data: unknown = await response.json().catch(() => null)
    if (controller.signal.aborted) throw new Error('aborted')
    if (!response.ok) {
      throw new ApiError(
        response.status,
        object(data) && typeof data.code === 'string' ? data.code : undefined,
        response.status === 429
          ? 'Too many requests right now. Try again in a minute.'
          : object(data) && typeof data.error === 'string'
            ? data.error
            : 'The server could not complete this request.',
      )
    }
    if (!object(data) || !validators[endpoint](data))
      throw new ApiError(response.status, 'invalid-response', 'The server returned an unreadable response. Try again.')
    return data as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(
      0,
      controller.signal.aborted ? 'timeout' : 'network',
      "Can't reach the server. Check your connection.",
    )
  } finally {
    clearTimeout(timer)
  }
}
export const analyze = (input: AnalyzeInput) => request<Analysis>('analyze', input)
export const build = (input: BuildInput) => request<Built>('build', input)
export const send = (input: { tx: string; cluster: Mode }) => request<{ signature: string }>('send', input)
export const verify = (input: VerifyInput, timeoutMs?: number) => request<Verification>('verify', input, '', timeoutMs)
export const faucet = (wallet: string) => request<FaucetResult>('faucet', { wallet })
export const charge = (input: ChargeInput) => request<Bill>('charge', input)
export const scanBill = (input: { image: string; currency?: string }) => request<BillScan>('scan-bill', input)
export const samples = (cluster: Mode) => request<Samples>('samples', undefined, `?cluster=${cluster}`)
export async function sgt(wallet: string) {
  const result = await request<SgtCheck>('sgt', undefined, `?wallet=${encodeURIComponent(wallet)}`)
  if (result.wallet !== wallet)
    throw new ApiError(200, 'invalid-response', 'The server returned a check for a different wallet. Try again.')
  return result
}
