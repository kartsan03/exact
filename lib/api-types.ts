export type Mode = 'devnet' | 'mainnet'
export type Guard = {
  status: 'listed' | 'lookalike' | 'unlisted' | 'native' | 'test'
  mint: string | null
  symbol: string
  name: string
  coinId: string | null
  realMint: string | null
  realCoinId: string | null
  message: string
}
// Issuer settings of a token that change a payment (Token-2022 extensions), in plain words from the server.
export type MintRisk = { level: 'stop' | 'caution' | 'info'; code: string; text: string }
export type PayOption = {
  mint: string
  pricedAs: string
  decimals: number
  symbol: string
  name: string
  balance: number
  balanceUsd: number | null
  status: 'ok' | 'costly' | 'insufficient' | 'no_route' | 'unverified' | 'too_small'
  direct: boolean
  payAmount: string | null
  payAmountMax: string | null
  costUsd: number | null
  costFiat: number | null
  extraVsBillPct: number | null
  extraVsBestFiat: number | null
  priceImpactPct: number | null
  route: string[]
  mark: { usd: number | null; source: 'aggregated' | 'pool' | null }
  guard: Pick<Guard, 'status' | 'message'>
  risks?: MintRisk[]
  reason: string
}
export type Analysis = {
  cluster: Mode
  request: {
    recipient: string
    amount: string | null
    splToken: string | null
    reference: string[]
    label: string | null
    message: string | null
    memo: string | null
    mint: string | null
    symbol: string
    decimals: number
  }
  guard: Guard
  billRisks?: MintRisk[]
  bill: {
    amount: string
    usd: number | null
    fiat: number | null
    currency: string
    usdcUsd: number | null
    pegOk: boolean | null
  }
  holdings: { source: 'wallet' | 'example' | 'devnet'; wallet: string | null; updatedAt: string | null }
  options: PayOption[]
  best: string | null
  payeeAccountExists: boolean | null
  fees: { networkSol: number; accountRentSol: number; note: string }
  sources: { name: string; what: string; at: string }[]
  partial: string[]
  analyzedAt: string
}
export type Built = {
  cluster: Mode
  tx: string
  reference: string[]
  payRaw: string
  lastValidBlockHeight: number
  how: string
}
export type Verification = {
  status: 'confirmed' | 'pending' | 'short' | 'failed'
  signature: string | null
  payeeReceivedRaw: string | null
  expectedRaw: string
  explorer: string | null
  checkedAt: string
  chain?: { slot: number; payeeBeforeRaw: string; payeeAfterRaw: string }
}
export type Bill = {
  link: string
  usdc: string
  fiat: string
  currency: string
  ratePerUsdc: number
  rateAt: number
  reference: string
  recipient: string
  cluster: Mode
}
export type BillScan = {
  total: string | null
  currency: string | null
  source: 'total-line' | 'largest' | null
  line: string | null
  candidates: { amount: string; line: string }[]
  confidence: number
  ms: number
  text: string
}
export type FaucetResult = { signature: string; tokens: { symbol: string; amount: string }[] }
export type Samples = {
  cluster: Mode
  samples: { id: string; title: string; link: string; cluster: Mode; note: string }[]
}
export type SgtCheck = {
  wallet: string
  holds: boolean
  memberNumber: string | null
  mint: string | null
  group: string
  checkedAt: string
}
export type Health = {
  ok: boolean
  coingeckoKey: 'set' | 'missing'
  devnetDesk: 'set' | 'missing'
  devnetTokens: number
  caps: {
    cgPerMinute: number
    cgPerDay: number
    ipPerMinute: number
    ipPerDay: number
    faucetPerWalletPerDay: number
    faucetPerDay: number
    maxBillUsd: number
  }
  cgCallsThisInstance: number
  at: string
}
export type ErrorBody = { error: string; code?: string }
export type AnalyzeInput = { link: string; wallet?: string | null; fiat?: string; cluster: Mode }
export type BuildInput = { link: string; payer: string; payMint: string; cluster: Mode }
export type VerifyInput = { link: string; cluster: Mode }
export type ChargeInput = { amount: string; currency: string; recipient?: string; cluster: Mode; label?: string }
