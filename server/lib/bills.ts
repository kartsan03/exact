// Charge (the merchant side) and the sample bills shown on the first screen.
import { Keypair } from '@solana/web3.js'
import { fiatRates } from './cg.ts'
import { devnetConfig, testUsdc } from './devnet.ts'
import type { Cluster } from './env.ts'
import { env } from './env.ts'
import { encodeTransferRequest, isPubkey } from './solanapay.ts'
import { USDC } from './tokens.ts'

export function freshReference(): string {
  return Keypair.generate().publicKey.toBase58()
}

export async function createBill(p: { amount: string; currency: string; recipient?: string | null; cluster: Cluster; label?: string }) {
  const fiat = Number(p.amount)
  if (!Number.isFinite(fiat) || fiat <= 0) throw new Error('enter an amount above zero')
  const currency = p.currency.toLowerCase()
  const { rates, updatedAt } = await fiatRates([currency])
  const perUsdc = rates[currency]
  if (!perUsdc) throw new Error(`no CoinGecko rate for ${currency.toUpperCase()}`)
  // Nearest cent, as card terminals do: rounding up turned a 2.00 USD bill into 2.01 USDC whenever USDC traded at
  // 0.9998 USD.
  const usdc = Math.round((fiat / perUsdc) * 100) / 100
  if (usdc * (rates.usd ?? 1) > env.maxBillUsd()) throw new Error(`bills above $${env.maxBillUsd()} are not supported in this version`)
  let mint = USDC
  let recipient = p.recipient && isPubkey(p.recipient) ? p.recipient : null
  if (p.cluster === 'devnet') {
    const t = testUsdc()
    if (!t) throw new Error('devnet test tokens are not set up')
    mint = t.devnetMint
    recipient = recipient ?? devnetConfig()!.merchant
  }
  if (!recipient) throw new Error('connect the wallet that should receive the money')
  const reference = freshReference()
  const link = encodeTransferRequest({
    recipient,
    amount: usdc.toFixed(2),
    splToken: mint,
    reference: [reference],
    label: p.label ?? 'Exact bill',
    message: `${fiat.toFixed(2)} ${currency.toUpperCase()}`,
    memo: null,
  })
  return { link, usdc: usdc.toFixed(2), fiat: fiat.toFixed(2), currency, ratePerUsdc: perUsdc, rateAt: updatedAt, reference, recipient, cluster: p.cluster }
}

// A lookalike "USDC" on mainnet (calls itself USDC, is not CoinGecko's listed USDC contract).
// Re-checked live by the guard on every analysis; set via env so it can be swapped without a release.
// Found 2026-12-05 via CoinGecko /onchain/search/pools?query=USDC: named "USD Coin", symbol USDC, not the listed contract.
export const DEFAULT_LOOKALIKE = '9io91YQfnNwCM8joTwihSgK2ZmbL1fyiTQXo22bBDrSW'
export function lookalikeMint(): string | null {
  return process.env.SAMPLE_LOOKALIKE_MINT || DEFAULT_LOOKALIKE
}

export function samples(cluster: Cluster) {
  const out: { id: string; title: string; link: string; cluster: Cluster; note: string }[] = []
  const c = devnetConfig()
  const t = testUsdc()
  if (c && t) {
    out.push({
      id: 'cafe',
      title: 'Café bill, 4.20 USDC',
      cluster: 'devnet',
      link: encodeTransferRequest({ recipient: c.merchant, amount: '4.20', splToken: t.devnetMint, reference: [freshReference()], label: 'Demo café', message: 'Flat white + croissant', memo: null }),
      note: 'Devnet test bill: settled for real on devnet, priced at live mainnet quotes.',
    })
  }
  const fake = lookalikeMint()
  if (fake) {
    out.push({
      id: 'lookalike',
      title: 'A "USDC" request that is not USDC',
      cluster: 'mainnet',
      link: encodeTransferRequest({ recipient: c?.merchant ?? 'n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh', amount: '4.20', splToken: fake, reference: [freshReference()], label: 'Sample request', message: 'Looks like USDC', memo: null }),
      note: 'Real mainnet token that names itself USDC. Exact stops before any signing.',
    })
  }
  return { cluster, samples: out }
}
