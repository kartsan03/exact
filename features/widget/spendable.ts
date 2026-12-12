// "Spendable now" for the home-screen widget: what the connected wallet could pay a bill with right now, in the
// person's currency. Only tokens Exact would offer count (no unverified, no-route or blocked tokens). Payments
// wording only.
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Analysis } from '@/lib/api-types'

export const WIDGET_KEY = 'exact.widget.v1'
export type Spendable = {
  amount: number
  currency: string
  cluster: 'mainnet' | 'devnet'
  tokens: number
  updatedAt: string
  // Each counted token's part of the figure, largest first (records saved before this field have none).
  buckets?: { symbol: string; amount: number }[]
}

const COUNTED = new Set(['ok', 'costly', 'insufficient'])

export function spendableFrom(a: Analysis, now = new Date()): Spendable | null {
  if (a.holdings.source === 'example' || !a.holdings.wallet) return null
  if (a.bill.usd === null || a.bill.fiat === null || a.bill.usd <= 0) return null
  const fiatPerUsd = a.bill.fiat / a.bill.usd
  const counted = a.options.filter((o) => COUNTED.has(o.status) && o.balanceUsd !== null && o.balanceUsd > 0)
  const usd = counted.reduce((sum, o) => sum + (o.balanceUsd ?? 0), 0)
  return {
    amount: Math.round(usd * fiatPerUsd * 100) / 100,
    currency: a.bill.currency,
    cluster: a.cluster,
    tokens: counted.length,
    updatedAt: now.toISOString(),
    buckets: counted
      .map((o) => ({ symbol: o.symbol, amount: Math.round((o.balanceUsd ?? 0) * fiatPerUsd * 100) / 100 }))
      .sort((a, b) => b.amount - a.amount),
  }
}

export async function saveSpendable(s: Spendable) {
  await AsyncStorage.setItem(WIDGET_KEY, JSON.stringify(s))
}

export async function readSpendable(): Promise<Spendable | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(WIDGET_KEY)) ?? 'null')
    return v && typeof v.amount === 'number' && typeof v.currency === 'string' && typeof v.updatedAt === 'string'
      ? v
      : null
  } catch {
    return null
  }
}
