// CoinGecko client: allowlisted paths only, server-side key, shared cache, hard caps.
import { cached } from './cache.ts'
import { env } from './env.ts'
import { CapError, take } from './limits.ts'

const ALLOWED = [
  /^\/simple\/price$/,
  /^\/search$/,
  /^\/coins\/solana\/contract\/[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  /^\/coins\/[a-z0-9-]+$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/info$/,
  /^\/onchain\/simple\/networks\/solana\/token_price\/[1-9A-HJ-NP-Za-km-z,]{32,4500}$/,
  /^\/onchain\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}\/balances$/,
  /^\/onchain\/search\/pools$/,
]

export class UpstreamError extends Error {
  constructor(
    public readonly source: string,
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export type CgCall = { path: string; at: string }
export let cgCalls = 0 // for tests and the health route

export async function cgGet<T>(path: string, query: Record<string, string> = {}, ttlMs = 30_000): Promise<T> {
  if (!ALLOWED.some((r) => r.test(path))) throw new Error(`path not allowed: ${path}`)
  const qs = new URLSearchParams(query).toString()
  const key = `cg:${path}?${qs}`
  return cached(key, ttlMs, async () => {
    if (!take('cg:min', env.cgPerMinute(), 60_000)) throw new CapError('coingecko per minute')
    if (!take('cg:day', env.cgPerDay(), 86_400_000)) throw new CapError('coingecko per day')
    cgCalls += 1
    const url = `${env.coingeckoBase()}${path}${qs ? `?${qs}` : ''}`
    const res = await fetch(url, {
      headers: { 'x-cg-pro-api-key': env.coingeckoKey(), accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 404) return null as T
    if (!res.ok) throw new UpstreamError('coingecko', res.status, `CoinGecko ${res.status} on ${path}`)
    return (await res.json()) as T
  })
}

// ---- typed helpers -------------------------------------------------------------------------

export type CoinRecord = {
  id: string
  symbol: string
  name: string
  platforms?: Record<string, string>
  links?: { homepage?: string[]; twitter_screen_name?: string }
  image?: { small?: string; thumb?: string }
}

// Listed coin for a Solana contract, or null when CoinGecko lists no coin with that contract.
export function coinByContract(mint: string) {
  return cgGet<CoinRecord | null>(`/coins/solana/contract/${mint}`, {}, 24 * 3600_000)
}

export function coinById(id: string) {
  return cgGet<CoinRecord | null>(
    `/coins/${id}`,
    { localization: 'false', tickers: 'false', market_data: 'false', community_data: 'false', developer_data: 'false' },
    24 * 3600_000,
  )
}

export type SearchCoin = { id: string; symbol: string; name: string; market_cap_rank: number | null }
export async function searchCoins(query: string): Promise<SearchCoin[]> {
  const d = await cgGet<{ coins?: SearchCoin[] } | null>('/search', { query }, 6 * 3600_000)
  return d?.coins ?? []
}

export type OnchainToken = {
  address: string
  symbol: string
  name: string
  decimals: number
  priceUsd: number | null
  reserveUsd: number | null
  coinId: string | null
  imageUrl: string | null
}
export async function onchainToken(mint: string): Promise<OnchainToken | null> {
  const d = await cgGet<{ data?: { attributes?: Record<string, unknown> } } | null>(
    `/onchain/networks/solana/tokens/${mint}`,
    {},
    5 * 60_000,
  )
  const a = d?.data?.attributes
  if (!a) return null
  return {
    address: mint,
    symbol: String(a.symbol ?? ''),
    name: String(a.name ?? ''),
    decimals: Number(a.decimals ?? 0),
    priceUsd: toNum(a.price_usd),
    reserveUsd: toNum(a.total_reserve_in_usd),
    coinId: (a.coingecko_coin_id as string | null) ?? null,
    imageUrl: (a.image_url as string | null) ?? null,
  }
}

export type TokenPrice = { priceUsd: number | null; reserveUsd: number | null }
export async function tokenPrices(mints: string[]): Promise<Record<string, TokenPrice>> {
  const uniq = [...new Set(mints)].sort()
  if (uniq.length === 0) return {}
  const d = await cgGet<{ data?: { attributes?: Record<string, Record<string, string>> } } | null>(
    `/onchain/simple/networks/solana/token_price/${uniq.join(',')}`,
    { include_total_reserve_in_usd: 'true' },
    30_000,
  )
  const a = d?.data?.attributes ?? {}
  const out: Record<string, TokenPrice> = {}
  for (const m of uniq) {
    out[m] = { priceUsd: toNum(a.token_prices?.[m]), reserveUsd: toNum(a.total_reserve_in_usd?.[m]) }
  }
  return out
}

export type WalletBalance = {
  mint: string
  symbol: string
  name: string
  decimals: number
  coinId: string | null
  balance: number
  balanceRaw: string
  priceUsd: number | null
  valueUsd: number | null
  reserveUsd: number | null
}
export async function walletBalances(wallet: string): Promise<{ balances: WalletBalance[]; updatedAt: string | null }> {
  const d = await cgGet<{ data?: { attributes?: { balances?: Record<string, string>[]; networks?: { last_updated_at?: string }[] } } } | null>(
    `/onchain/wallets/${wallet}/balances`,
    { networks: 'solana' },
    45_000,
  )
  const a = d?.data?.attributes
  const balances = (a?.balances ?? []).map((b) => ({
    mint: b.address,
    symbol: b.symbol,
    name: b.name,
    decimals: Number(b.decimals),
    coinId: b.coingecko_coin_id ?? null,
    balance: Number(b.balance),
    balanceRaw: b.balance_raw,
    priceUsd: toNum(b.price_usd),
    valueUsd: toNum(b.value_usd),
    reserveUsd: toNum(b.total_reserve_in_usd),
  }))
  return { balances, updatedAt: a?.networks?.[0]?.last_updated_at ?? null }
}

export async function fiatRates(currencies: string[]): Promise<{ rates: Record<string, number>; updatedAt: number | null }> {
  const vs = [...new Set(['usd', ...currencies.map((c) => c.toLowerCase())])].sort().join(',')
  const d = await cgGet<Record<string, Record<string, number>> | null>(
    '/simple/price',
    { ids: 'usd-coin', vs_currencies: vs, include_last_updated_at: 'true' },
    60_000,
  )
  const row = d?.['usd-coin'] ?? {}
  const { last_updated_at, ...rates } = row
  return { rates, updatedAt: last_updated_at ?? null }
}

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// Aggregated market price for listed coins (many venues). Used as the mark for listed tokens; the onchain
// pool price is the fallback for the long tail, since a single pool's last trade can lag the market.
export async function coinPricesUsd(ids: string[]): Promise<Record<string, number>> {
  const uniq = [...new Set(ids.filter(Boolean))].sort()
  if (uniq.length === 0) return {}
  const d = await cgGet<Record<string, { usd?: number }> | null>('/simple/price', { ids: uniq.join(','), vs_currencies: 'usd' }, 30_000)
  const out: Record<string, number> = {}
  for (const id of uniq) if (typeof d?.[id]?.usd === 'number') out[id] = d[id].usd as number
  return out
}
