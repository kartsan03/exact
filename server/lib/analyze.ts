// The engine behind the Pay screen: one request in, one ranked answer out.
// Bill (Solana Pay transfer request) -> is the requested token the real one -> what the bill is in your
// currency -> what you hold -> for each holding, the live exact-out quote that delivers the bill amount
// -> all-in cost in your currency, cheapest first. Every number carries its source and time.
import { PublicKey } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { coinPricesUsd, fiatRates, tokenPrices, walletBalances, type WalletBalance } from './cg.ts'
import { devnetConfig, devnetHoldings, twinOf } from './devnet.ts'
import type { Cluster } from './env.ts'
import { env } from './env.ts'
import { guardMint, type Guard } from './guard.ts'
import { quoteExactOut, routeLabels } from './jup.ts'
import { mintRisks, type MintRisk } from './mint-risks.ts'
import { chainBalances, connection, mintFacts, type ChainBalance } from './rpc.ts'
import { fromRaw, parseTransferRequest, toRaw, type TransferRequest } from './solanapay.ts'
import { BONK, JUP, KNOWN, SKR, USDC, WIF, WSOL } from './tokens.ts'

export type OptionStatus = 'ok' | 'costly' | 'insufficient' | 'no_route' | 'unverified' | 'too_small'

export type PayOption = {
  mint: string // the token you would spend (devnet: the test token)
  pricedAs: string // mainnet mint whose live market prices it
  symbol: string
  name: string
  decimals: number
  balance: number
  balanceUsd: number | null
  status: OptionStatus
  direct: boolean // same token as the bill: a plain transfer, no swap
  payAmount: string | null // token units the swap needs (quote)
  payAmountMax: string | null // with slippage
  costUsd: number | null // payAmount x CoinGecko mark
  costFiat: number | null
  extraVsBillPct: number | null // what the route costs above the bill, at CoinGecko marks
  extraVsBestFiat: number | null
  priceImpactPct: number | null
  route: string[]
  mark: { usd: number | null; source: 'aggregated' | 'pool' | null }
  guard: Pick<Guard, 'status' | 'message'>
  risks: MintRisk[] // issuer settings of this token that change a payment (Token-2022 extensions)
  reason: string // one plain sentence
}

export type Analysis = {
  cluster: Cluster
  request: TransferRequest & { mint: string | null; symbol: string; decimals: number }
  guard: Guard
  billRisks: MintRisk[] // issuer settings of the requested token; any "stop" means no pay button (best = null)
  bill: { amount: string; usd: number | null; fiat: number | null; currency: string; usdcUsd: number | null; pegOk: boolean | null }
  holdings: { source: 'wallet' | 'example' | 'devnet'; wallet: string | null; updatedAt: string | null }
  options: PayOption[]
  best: string | null
  payeeAccountExists: boolean | null
  fees: { networkSol: number; accountRentSol: number; note: string }
  sources: { name: string; what: string; at: string }[]
  partial: string[]
  analyzedAt: string
}

// Shown when no wallet is connected: clearly labelled example amounts, priced live.
export const EXAMPLE_HOLDINGS: { mint: string; balance: number }[] = [
  { mint: SKR, balance: 4000 },
  { mint: BONK, balance: 3_000_000 },
  { mint: JUP, balance: 60 },
  { mint: WSOL, balance: 0.4 },
  { mint: WIF, balance: 25 },
  { mint: USDC, balance: 8 },
]

const RENT_ATA_SOL = 0.00203928
const NETWORK_FEE_SOL = 0.00002

const SOL_KEPT_FOR_FEES = 0.005

type Holding = { mint: string; pricedAs: string; symbol: string; name: string; decimals: number; balance: number; priceUsd: number | null; reserveUsd: number | null; coinId?: string | null; markSource?: 'aggregated' | 'pool' | null }

export async function analyze(input: { link: string; wallet?: string | null; fiat?: string; cluster?: Cluster }): Promise<Analysis> {
  const cluster: Cluster = input.cluster ?? 'devnet'
  const currency = (input.fiat ?? 'usd').toLowerCase()
  const partial: string[] = []
  const sources: Analysis['sources'] = []
  const now = () => new Date().toISOString()

  const req = parseTransferRequest(input.link)
  if (!req.amount) throw new Error('This payment link has no amount. Ask the payee for a link with an amount.')
  const dcfg = cluster === 'devnet' ? devnetConfig() : null
  const testTwins: Record<string, { symbol: string }> = {}
  for (const t of dcfg?.tokens ?? []) testTwins[t.devnetMint] = { symbol: t.symbol }

  // 1. The requested token: real, lookalike or unlisted.
  const guard = await guardMint(req.splToken, testTwins).catch((e) => {
    partial.push(`token check: ${String(e?.message ?? e)}`)
    return null
  })
  const g: Guard = guard ?? {
    status: 'unlisted', mint: req.splToken, symbol: '?', name: 'Unknown token', coinId: null, realMint: null, realCoinId: null,
    message: 'The token check did not finish. Try again in a moment.',
  }
  sources.push({ name: 'CoinGecko', what: 'listed contract for the requested token (/coins/solana/contract, onchain token)', at: now() })

  const billMint = req.splToken
  const billPricedAs = billMint ? (twinOf(billMint)?.mainnetMint ?? billMint) : WSOL
  let billDecimals = billMint ? (KNOWN[billPricedAs]?.decimals ?? 6) : 9
  // Issuer settings of the requested token, read from its mint account (fee on transfer, pause, delegate...).
  const billFacts = billMint ? await mintFacts(cluster, billMint).catch(() => null) : null
  if (billMint && !KNOWN[billMint] && billFacts) billDecimals = billFacts.decimals
  const billRisks = mintRisks(billFacts, 'bill')
  const billStopped = billRisks.some((r) => r.level === 'stop')
  const billRaw = toRaw(req.amount, billDecimals)

  // 2. Bill in the user's currency (CoinGecko simple price; USDC peg check).
  let usdcUsd: number | null = null
  let fiatPerUsdc: number | null = null
  try {
    const { rates } = await fiatRates([currency])
    usdcUsd = rates.usd ?? null
    fiatPerUsdc = rates[currency] ?? null
    sources.push({ name: 'CoinGecko', what: `USDC in ${currency.toUpperCase()} (/simple/price)`, at: now() })
  } catch (e) {
    partial.push(`fiat rate: ${String((e as Error).message)}`)
  }

  // 3. Holdings.
  let holdings: Holding[] = []
  let holdingsSource: Analysis['holdings']['source'] = 'example'
  let updatedAt: string | null = null
  const wallet = input.wallet && isAddr(input.wallet) ? input.wallet : null
  try {
    if (wallet && cluster === 'mainnet') {
      holdingsSource = 'wallet'
      const [wb, chain] = await Promise.all([
        walletBalances(wallet),
        chainBalances('mainnet', wallet).catch((e: Error) => {
          partial.push(`chain balances: ${e.message}`)
          return null
        }),
      ])
      updatedAt = wb.updatedAt
      holdings = mergeHoldings(wb.balances, chain)
      sources.push({ name: 'CoinGecko', what: 'your Solana token balances (/onchain/wallets/{address}/balances)', at: now() })
      if (chain) sources.push({ name: 'Solana RPC', what: 'how much of each token your wallet holds right now', at: now() })
    } else if (wallet && cluster === 'devnet') {
      holdingsSource = 'devnet'
      holdings = await devnetHoldings(wallet)
      sources.push({ name: 'Solana devnet RPC', what: 'your devnet test-token balances', at: now() })
    } else if (cluster === 'devnet' && devnetConfig()) {
      // No wallet on devnet: the example holdings as the desk's test twins (only tokens that have a twin).
      holdings = EXAMPLE_HOLDINGS.flatMap((h) => {
        const t = devnetConfig()!.tokens.find((x) => x.mainnetMint === h.mint)
        const k = KNOWN[h.mint]
        return t ? [{ mint: t.devnetMint, pricedAs: h.mint, symbol: t.symbol, name: `Devnet test ${k.symbol}`, decimals: t.decimals, balance: h.balance, priceUsd: null, reserveUsd: null, coinId: k.coinId }] : []
      })
    } else {
      holdings = EXAMPLE_HOLDINGS.map((h) => {
        const k = KNOWN[h.mint]
        return { mint: h.mint, pricedAs: h.mint, symbol: k.symbol, name: k.name, decimals: k.decimals, balance: h.balance, priceUsd: null, reserveUsd: null, coinId: k.coinId }
      })
    }
  } catch (e) {
    partial.push(`balances: ${String((e as Error).message)}`)
  }

  // Live CoinGecko marks for everything we may spend (one batched call).
  const priceMints = [...new Set([billPricedAs, ...holdings.map((h) => h.pricedAs)])]
  try {
    const prices = await tokenPrices(priceMints)
    for (const h of holdings) {
      const p = prices[h.pricedAs]
      if (p) {
        h.priceUsd = p.priceUsd ?? h.priceUsd
        h.reserveUsd = p.reserveUsd ?? h.reserveUsd
      }
    }
    const bp = prices[billPricedAs]?.priceUsd
    if (billPricedAs === USDC && bp) usdcUsd = usdcUsd ?? bp
    for (const h of holdings) h.markSource = h.priceUsd !== null ? 'pool' : null
    sources.push({ name: 'CoinGecko', what: 'onchain token prices and pool reserves (/onchain/simple/.../token_price)', at: now() })
  } catch (e) {
    partial.push(`prices: ${String((e as Error).message)}`)
  }
  // Listed coins: CoinGecko's aggregated price is the mark (a single pool's last trade can lag).
  for (const h of holdings) h.coinId = h.coinId ?? KNOWN[h.pricedAs]?.coinId ?? null
  try {
    const agg = await coinPricesUsd(holdings.map((h) => h.coinId ?? ''))
    for (const h of holdings) {
      const p = h.coinId ? agg[h.coinId] : undefined
      if (typeof p === 'number') {
        h.priceUsd = p
        h.markSource = 'aggregated'
      }
    }
    if (Object.keys(agg).length) sources.push({ name: 'CoinGecko', what: 'aggregated market price for listed coins (/simple/price)', at: now() })
  } catch (e) {
    partial.push(`aggregated prices: ${String((e as Error).message)}`)
  }
  const billUnitUsd = billPricedAs === USDC ? (usdcUsd ?? 1) : (holdings.find((h) => h.pricedAs === billPricedAs)?.priceUsd ?? null)
  const billUsd = billUnitUsd !== null ? Number(req.amount) * billUnitUsd : null
  if (billUsd !== null && billUsd > env.maxBillUsd()) throw new Error(`Bills above $${env.maxBillUsd()} are not supported in this version.`)
  const usdToFiat = usdcUsd && fiatPerUsdc ? fiatPerUsdc / usdcUsd : currency === 'usd' ? 1 : null
  const toFiat = (usd: number | null) => (usd === null || usdToFiat === null ? null : usd * usdToFiat)

  // 4. One option per holding: guard + live exact-out quote.
  const sorted = [...holdings].sort((a, b) => (b.balance * (b.priceUsd ?? 0)) - (a.balance * (a.priceUsd ?? 0))).slice(0, 8)
  const options = await mapLimit(sorted, 3, async (h): Promise<PayOption> => {
    const balanceUsd = h.priceUsd !== null ? h.balance * h.priceUsd : null
    const base = {
      mint: h.mint, pricedAs: h.pricedAs, symbol: h.symbol, name: h.name, decimals: h.decimals, balance: h.balance, balanceUsd,
      payAmount: null, payAmountMax: null, costUsd: null, costFiat: null, extraVsBillPct: null, extraVsBestFiat: null,
      priceImpactPct: null, route: [] as string[], mark: { usd: h.priceUsd, source: h.markSource ?? null },
      risks: [] as MintRisk[],
    }
    const hg = cluster === 'devnet' ? await guardMint(h.mint, testTwins) : await guardMint(h.mint).catch(() => null)
    const guardBrief = { status: hg?.status ?? 'unlisted', message: hg?.message ?? 'Not checked.' } as Pick<Guard, 'status' | 'message'>
    if (cluster === 'mainnet' && hg && hg.status !== 'listed') {
      return { ...base, status: 'unverified', direct: false, guard: guardBrief, reason: 'Not a coin CoinGecko lists for this contract, so it is not offered for paying.' }
    }
    base.risks = h.mint === WSOL ? [] : mintRisks(await mintFacts(cluster, h.mint).catch(() => null), 'pay')
    const stop = base.risks.find((r) => r.level === 'stop')
    if (stop) return { ...base, status: 'no_route', direct: false, guard: guardBrief, reason: stop.text }
    if (billMint && h.mint === billMint) {
      const enough = h.balance >= Number(req.amount)
      return {
        ...base, direct: true, status: enough ? 'ok' : 'insufficient', guard: guardBrief,
        payAmount: req.amount, payAmountMax: req.amount, costUsd: billUsd, costFiat: toFiat(billUsd), extraVsBillPct: 0,
        reason: enough ? `Pays the bill directly in ${h.symbol}, no swap.` : `Not enough ${h.symbol} for this bill.`,
      }
    }
    if (balanceUsd !== null && billUsd !== null && balanceUsd < billUsd * 0.9) {
      return { ...base, direct: false, status: 'insufficient', guard: guardBrief, reason: `Your ${h.symbol} is worth less than the bill.` }
    }
    let q
    try {
      q = await quoteExactOut(h.pricedAs, billPricedAs, billRaw)
    } catch (e) {
      partial.push(`quote ${h.symbol}: ${String((e as Error).message)}`)
      return { ...base, direct: false, status: 'no_route', guard: guardBrief, reason: 'No live quote right now.' }
    }
    if (!q) return { ...base, direct: false, status: 'no_route', guard: guardBrief, reason: `No route turns ${h.symbol} into the exact amount right now.` }
    const payAmount = fromRaw(q.inAmount, h.decimals)
    const payAmountMax = fromRaw(q.otherAmountThreshold, h.decimals)
    const costUsd = h.priceUsd !== null ? Number(payAmount) * h.priceUsd : null
    const extra = costUsd !== null && billUsd ? (costUsd / billUsd - 1) * 100 : null
    const impact = Number(q.priceImpactPct) * 100
    // SOL also pays the network fee and, once, the payee's token account deposit: keep that much aside.
    const spendable = h.mint === WSOL ? h.balance - SOL_KEPT_FOR_FEES : h.balance
    const enough = spendable >= Number(payAmountMax)
    const status: OptionStatus = !enough ? 'insufficient' : extra !== null && extra > 3 ? 'costly' : 'ok'
    return {
      ...base, direct: false, status, guard: guardBrief, payAmount, payAmountMax, costUsd, costFiat: toFiat(costUsd),
      extraVsBillPct: extra, priceImpactPct: Number.isFinite(impact) ? impact : null, route: routeLabels(q),
      reason: !enough
        ? `Not enough ${h.symbol} once slippage${h.mint === WSOL ? ' and the network fee are' : ' is'} allowed for.`
        : `Swaps about ${trim(payAmount)} ${h.symbol} so the payee gets exactly ${req.amount} ${g.symbol}.`,
    }
  })
  if (sorted.some((h) => !(billMint && h.mint === billMint))) {
    sources.push({ name: 'Jupiter', what: 'exact-out quotes that deliver the bill amount (lite-api /quote)', at: now() })
  }

  // 5. Rank: payable first, cheapest first.
  const rank = (o: PayOption) => (o.status === 'ok' ? 0 : o.status === 'costly' ? 1 : 2)
  options.sort((a, b) => rank(a) - rank(b) || (a.costUsd ?? Infinity) - (b.costUsd ?? Infinity))
  const best = options.find((o) => o.status === 'ok' || o.status === 'costly') ?? null
  for (const o of options) {
    if (best && o.costFiat !== null && best.costFiat !== null && (o.status === 'ok' || o.status === 'costly')) o.extraVsBestFiat = o.costFiat - best.costFiat
  }

  // 6. Does the payee already have a token account for the bill's token? (else the payer funds it once)
  let payeeAccountExists: boolean | null = null
  if (billMint) {
    try {
      const facts = await mintFacts(cluster, billMint)
      const ata = getAssociatedTokenAddressSync(new PublicKey(billMint), new PublicKey(req.recipient), true, new PublicKey(facts?.programId ?? 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'))
      payeeAccountExists = (await connection(cluster).getAccountInfo(ata)) !== null
    } catch (e) {
      partial.push(`payee account: ${String((e as Error).message)}`)
    }
  }
  const sponsored = cluster === 'devnet'
  return {
    cluster,
    request: { ...req, mint: billMint, symbol: g.symbol, decimals: billDecimals },
    guard: g,
    billRisks,
    bill: { amount: req.amount, usd: billUsd, fiat: toFiat(billUsd), currency, usdcUsd, pegOk: usdcUsd === null ? null : Math.abs(usdcUsd - 1) <= 0.005 },
    holdings: { source: holdingsSource, wallet, updatedAt },
    options,
    best: g.status === 'lookalike' || billStopped ? null : (best?.mint ?? null),
    payeeAccountExists,
    fees: sponsored
      ? { networkSol: 0, accountRentSol: 0, note: 'Devnet test: the test desk pays the network fee.' }
      : {
          networkSol: NETWORK_FEE_SOL,
          accountRentSol: payeeAccountExists === false ? RENT_ATA_SOL : 0,
          note: payeeAccountExists === false ? 'The payee has no account for this token yet; your payment opens it once (refundable rent).' : 'Network fee only.',
        },
    sources,
    partial,
    analyzedAt: now(),
  }
}

// CoinGecko's wallet endpoint names native SOL by the System Program address.
const NATIVE_SOL = '11111111111111111111111111111111'

function fromWallet(b: WalletBalance): Holding {
  const mint = b.mint === NATIVE_SOL ? WSOL : b.mint
  return { mint, pricedAs: mint, symbol: b.symbol, name: b.name, decimals: b.decimals, balance: b.balance, priceUsd: b.priceUsd, reserveUsd: b.reserveUsd, coinId: b.coinId }
}

// CoinGecko's wallet snapshot can be minutes old (a token bought just now is missing, one sold is still there), so
// amounts come from the chain when it answers; CoinGecko adds names, coin ids and prices. A token the snapshot does
// not have yet is kept when it is one of the coins this app knows.
export function mergeHoldings(cg: WalletBalance[], chain: ChainBalance[] | null): Holding[] {
  const listed = cg.map(fromWallet)
  if (!chain) return listed.filter((h, i) => h.balance > 0 && (cg[i].valueUsd ?? 0) >= 0.01)
  const out: Holding[] = []
  for (const c of chain) {
    if (c.raw <= 0n) continue
    const balance = Number(fromRaw(c.raw.toString(), c.decimals))
    const seen = listed.find((h) => h.mint === c.mint)
    const known = KNOWN[c.mint]
    const h: Holding | null = seen
      ? { ...seen, balance, decimals: c.decimals }
      : known
        ? { mint: c.mint, pricedAs: c.mint, symbol: known.symbol, name: known.name, decimals: c.decimals, balance, priceUsd: null, reserveUsd: null, coinId: known.coinId }
        : null
    if (h && (h.priceUsd === null || balance * h.priceUsd >= 0.01)) out.push(h)
  }
  return out
}

function isAddr(s: string): boolean {
  try {
    return new PublicKey(s).toBase58() === s
  } catch {
    return false
  }
}

function trim(s: string): string {
  const n = Number(s)
  return n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toPrecision(3)
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let i = 0
  async function worker() {
    while (i < items.length) {
      const idx = i++
      out[idx] = await fn(items[idx])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
