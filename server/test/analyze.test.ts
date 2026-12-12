// Ranking and guard behaviour with CoinGecko, Jupiter and RPC replaced by fixtures (no network).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const FAKE = '9io91YQfnNwCM8joTwihSgK2ZmbL1fyiTQXo22bBDrSW'
const R = 'n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh'
const REF = '9aXecY89uSUkXnx2UgW95S9fFARF5mXHHTuzrpEnoaKu'
const WALLET = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'
const WSOL = 'So11111111111111111111111111111111111111112'
const chain = vi.fn(async (_c: string, _w: string): Promise<import('../lib/rpc.ts').ChainBalance[]> => {
  throw new Error('no RPC in tests')
})

vi.mock('../lib/cg.ts', async (orig) => {
  const real = await orig<typeof import('../lib/cg.ts')>()
  return {
    ...real,
    fiatRates: vi.fn(async () => ({ rates: { usd: 1, eur: 0.92 }, updatedAt: 1 })),
    tokenPrices: vi.fn(async (mints: string[]) => Object.fromEntries(mints.map((m) => [m, { priceUsd: 1, reserveUsd: 1e6 }]))),
    coinPricesUsd: vi.fn(async () => ({ 'usd-coin': 1, seeker: 0.0075, bonk: 0.0000017, solana: 62 })),
    walletBalances: vi.fn(async () => ({
      updatedAt: '2026-12-05T00:00:00Z',
      balances: [
        { mint: SKR, symbol: 'SKR', name: 'Seeker', decimals: 6, coinId: 'seeker', balance: 2000, balanceRaw: '2000000000', priceUsd: 0.0075, valueUsd: 15, reserveUsd: 4e5 },
        { mint: BONK, symbol: 'BONK', name: 'Bonk', decimals: 5, coinId: 'bonk', balance: 10_000_000, balanceRaw: '1000000000000', priceUsd: 0.0000017, valueUsd: 17, reserveUsd: 1e6 },
        { mint: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6, coinId: 'usd-coin', balance: 1, balanceRaw: '1000000', priceUsd: 1, valueUsd: 1, reserveUsd: 1e9 },
      ],
    })),
    coinByContract: vi.fn(async () => null),
    onchainToken: vi.fn(async (m: string) => (m === FAKE ? { address: m, symbol: 'USDC', name: 'USD Coin', decimals: 6, priceUsd: null, reserveUsd: null, coinId: null, imageUrl: null } : null)),
    searchCoins: vi.fn(async () => []),
  }
})
vi.mock('../lib/jup.ts', async (orig) => {
  const real = await orig<typeof import('../lib/jup.ts')>()
  return {
    ...real,
    quoteExactOut: vi.fn(async (input: string, _out: string, outRaw: bigint) => {
      // SKR: 0.3% above mark; BONK: 6% above mark (thin route)
      const usd = Number(outRaw) / 1e6
      if (input === SKR) return q(input, BigInt(Math.round((usd * 1.003) / 0.0075 * 1e6)), '0.001')
      if (input === BONK) return q(input, BigInt(Math.round((usd * 1.06) / 0.0000017 * 1e5)), '0.05')
      if (input === WSOL) return q(input, BigInt(Math.round((usd * 1.002) / 62 * 1e9)), '0.001')
      return null
    }),
  }
})
const plainMint: import('../lib/rpc.ts').MintFacts = { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', token2022: false, decimals: 6, mintAuthority: null, freezeAuthority: null, transferFeeBps: null, permanentDelegate: null, transferHookProgram: null, paused: false, defaultFrozen: false, nonTransferable: false, scaledAmounts: false }
const mintOverrides: Record<string, Partial<import('../lib/rpc.ts').MintFacts>> = {}
vi.mock('../lib/rpc.ts', () => ({
  connection: () => ({ getAccountInfo: async () => ({}) }),
  mintFacts: async (_c: string, mint: string) => ({ ...plainMint, ...(mintOverrides[mint] ?? {}) }),
  chainBalances: (c: string, w: string) => chain(c, w),
}))

function q(input: string, inAmount: bigint, impact: string) {
  return { inputMint: input, outputMint: USDC, inAmount: inAmount.toString(), outAmount: '0', otherAmountThreshold: ((inAmount * 101n) / 100n).toString(), swapMode: 'ExactOut', slippageBps: 100, priceImpactPct: impact, routePlan: [{ swapInfo: { label: 'Whirlpool', ammKey: 'x' } }] }
}

const { analyze, mergeHoldings } = await import('../lib/analyze.ts')
const cg = await import('../lib/cg.ts')

describe('analyze', () => {
  beforeEach(() => vi.clearAllMocks())

  it('ranks held tokens by real cost and flags the thin route', async () => {
    const a = await analyze({ link: `solana:${R}?amount=4.20&spl-token=${USDC}&reference=${REF}`, wallet: WALLET, fiat: 'eur', cluster: 'mainnet' })
    expect(a.guard.status).toBe('listed')
    expect(a.bill.fiat).toBeCloseTo(4.2 * 0.92, 5)
    const by = Object.fromEntries(a.options.map((o) => [o.symbol, o]))
    expect(by.SKR.status).toBe('ok')
    expect(by.SKR.extraVsBillPct).toBeCloseTo(0.3, 1)
    expect(by.BONK.status).toBe('costly')
    expect(by.USDC.status).toBe('insufficient') // holds 1 USDC, bill is 4.20
    expect(a.best).toBe(SKR)
    expect(a.options[0].symbol).toBe('SKR')
    expect(by.BONK.extraVsBestFiat).toBeGreaterThan(0)
  })

  it('stops a lookalike request: no best option', async () => {
    const a = await analyze({ link: `solana:${R}?amount=4.20&spl-token=${FAKE}&reference=${REF}`, cluster: 'mainnet' })
    expect(a.guard.status).toBe('lookalike')
    expect(a.guard.realMint).toBe(USDC)
    expect(a.best).toBeNull()
  })

  it('stops a bill whose token takes a fee on every transfer, and names the setting', async () => {
    mintOverrides[USDC] = { token2022: true, transferFeeBps: 150 }
    try {
      const a = await analyze({ link: `solana:${R}?amount=4.20&spl-token=${USDC}&reference=${REF}`, wallet: WALLET, cluster: 'mainnet' })
      expect(a.billRisks).toEqual([expect.objectContaining({ level: 'stop', code: 'transfer_fee' })])
      expect(a.best).toBeNull()
    } finally {
      delete mintOverrides[USDC]
    }
  })

  it('does not offer a held token whose issuer paused transfers, and says why', async () => {
    mintOverrides[BONK] = { token2022: true, paused: true }
    try {
      const a = await analyze({ link: `solana:${R}?amount=4.20&spl-token=${USDC}&reference=${REF}`, wallet: WALLET, cluster: 'mainnet' })
      const bonk = a.options.find((o) => o.symbol === 'BONK')!
      expect(bonk.status).toBe('no_route')
      expect(bonk.reason).toBe('The issuer has paused all transfers of this token.')
      expect(a.billRisks).toEqual([])
      expect(a.best).toBe(SKR)
    } finally {
      delete mintOverrides[BONK]
    }
  })

  it('uses labelled example holdings when no wallet is connected', async () => {
    const a = await analyze({ link: `solana:${R}?amount=4.20&spl-token=${USDC}&reference=${REF}`, cluster: 'mainnet' })
    expect(a.holdings.source).toBe('example')
    expect(a.options.length).toBeGreaterThan(3)
  })

  it('refuses a link with no amount', async () => {
    await expect(analyze({ link: `solana:${R}?spl-token=${USDC}`, cluster: 'mainnet' })).rejects.toThrow(/no amount/)
  })
})

describe('analyze on devnet without a wallet', () => {
  it('uses the example holdings as test twins, so test USDC pays directly', async () => {
    const { setDevnetConfigForTests } = await import('../lib/devnet.ts')
    setDevnetConfigForTests({
      desk: '9aXecY89uSUkXnx2UgW95S9fFARF5mXHHTuzrpEnoaKu',
      merchant: R,
      tokens: [
        { symbol: 'tUSDC', devnetMint: '31fx7keP1xpoc1ArYmgFWRBY7WQ4rYJMnEyKTECKRo21', mainnetMint: USDC, decimals: 6, starter: '15' },
        { symbol: 'tSKR', devnetMint: 'ASeS9KDjCL7jskhivpzzfJf4Sd1oNwJ81MThp4C7wKHw', mainnetMint: SKR, decimals: 6, starter: '5000' },
      ],
    })
    const a = await analyze({ link: `solana:${R}?amount=4.20&spl-token=31fx7keP1xpoc1ArYmgFWRBY7WQ4rYJMnEyKTECKRo21&reference=${REF}`, cluster: 'devnet' })
    expect(a.holdings.source).toBe('example')
    expect(a.options.map((o) => o.symbol).sort()).toEqual(['tSKR', 'tUSDC'])
    const usdc = a.options.find((o) => o.symbol === 'tUSDC')!
    expect(usdc.direct).toBe(true)
    expect(usdc.status).toBe('ok')
    setDevnetConfigForTests(null)
  })
})

// Live 12-06 (mainnet proof wallet): CoinGecko's wallet snapshot named SOL by the System Program address and was
// minutes old, so a just-bought SKR was missing and SOL was refused as an unlisted token.
describe('analyze with a real mainnet wallet', () => {
  const NATIVE = '11111111111111111111111111111111'
  const snapshot = {
    updatedAt: '2026-12-06T18:21:34Z',
    balances: [
      { mint: NATIVE, symbol: 'SOL', name: 'Solana', decimals: 9, coinId: 'solana', balance: 0.05, balanceRaw: '50000000', priceUsd: 62, valueUsd: 3.1, reserveUsd: null },
      { mint: BONK, symbol: 'BONK', name: 'Bonk', decimals: 5, coinId: 'bonk', balance: 10_000_000, balanceRaw: '1000000000000', priceUsd: 0.0000017, valueUsd: 17, reserveUsd: 1e6 },
    ],
  }
  const link = `solana:${R}?amount=1.00&spl-token=${USDC}&reference=${REF}`
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(cg.walletBalances).mockResolvedValueOnce(snapshot)
  })

  it('pays with native SOL (as wrapped SOL) and keeps the network fee aside', async () => {
    chain.mockResolvedValueOnce([{ mint: WSOL, raw: 28_000_000n, decimals: 9 }])
    const a = await analyze({ link, wallet: WALLET, cluster: 'mainnet' })
    const sol = a.options.find((o) => o.symbol === 'SOL')!
    expect(sol.mint).toBe(WSOL)
    expect(sol.guard.status).toBe('listed')
    expect(sol.balance).toBeCloseTo(0.028, 9)
    expect(sol.status).toBe('ok') // ~0.0162 SOL + 1% slippage fits in 0.028 - 0.005
  })

  it('refuses SOL that only covers the bill without the fee', async () => {
    chain.mockResolvedValueOnce([{ mint: WSOL, raw: 18_000_000n, decimals: 9 }])
    const a = await analyze({ link, wallet: WALLET, cluster: 'mainnet' })
    const sol = a.options.find((o) => o.symbol === 'SOL')!
    expect(sol.status).toBe('insufficient')
    expect(sol.reason).toBe('Not enough SOL once slippage and the network fee are allowed for.')
  })

  it('offers a token the snapshot does not have yet and drops one that is gone, using chain amounts', async () => {
    chain.mockResolvedValueOnce([
      { mint: WSOL, raw: 28_000_000n, decimals: 9 },
      { mint: SKR, raw: 158_662_028n, decimals: 6 },
      { mint: BONK, raw: 0n, decimals: 5 },
    ])
    const a = await analyze({ link, wallet: WALLET, cluster: 'mainnet' })
    const by = Object.fromEntries(a.options.map((o) => [o.symbol, o]))
    expect(by.SKR.balance).toBeCloseTo(158.662028, 6)
    expect(by.SKR.status).toBe('ok')
    expect(by.BONK).toBeUndefined()
    expect(a.sources.some((s) => s.name === 'Solana RPC')).toBe(true)
  })

  it('falls back to the snapshot when the chain does not answer', async () => {
    const a = await analyze({ link, wallet: WALLET, cluster: 'mainnet' })
    expect(a.options.map((o) => o.symbol).sort()).toEqual(['BONK', 'SOL'])
    expect(a.options.find((o) => o.symbol === 'SOL')!.mint).toBe(WSOL)
    expect(a.partial).toContain('chain balances: no RPC in tests')
  })

  it('skips dust and tokens nobody can price or name', () => {
    const h = mergeHoldings(snapshot.balances, [
      { mint: BONK, raw: 1n, decimals: 5 }, // 0.00001 BONK: dust
      { mint: FAKE, raw: 5_000_000n, decimals: 6 }, // not in the snapshot, not a known coin
    ])
    expect(h).toEqual([])
  })
})
