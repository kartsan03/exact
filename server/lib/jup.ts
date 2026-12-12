// Jupiter (keyless lite API): exact-out quotes and swap instructions. Server-side, cached, low concurrency.
import { cached } from './cache.ts'
import { env } from './env.ts'
import { UpstreamError } from './cg.ts'

export type JupQuote = {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  swapMode: 'ExactIn' | 'ExactOut'
  slippageBps: number
  priceImpactPct: string
  routePlan: { swapInfo: { label?: string; ammKey: string } }[]
  [k: string]: unknown
}

export async function quoteExactOut(inputMint: string, outputMint: string, outRaw: bigint, slippageBps = 100, maxAccounts?: number): Promise<JupQuote | null> {
  const key = `jup:q:${inputMint}:${outputMint}:${outRaw}:${slippageBps}` + (maxAccounts === undefined ? '' : `:${maxAccounts}`)
  return cached(key, 15_000, async () => {
    const q = new URLSearchParams({
      inputMint,
      outputMint,
      amount: outRaw.toString(),
      swapMode: 'ExactOut',
      slippageBps: String(slippageBps),
      restrictIntermediateTokens: 'true',
    })
    if (maxAccounts !== undefined) q.set('maxAccounts', String(maxAccounts))
    const res = await fetch(`${env.jupiterBase()}/quote?${q}`, { signal: AbortSignal.timeout(8000) })
    if (res.status === 400 || res.status === 404) return null // no route for this pair / mode
    if (!res.ok) throw new UpstreamError('jupiter', res.status, `Jupiter ${res.status}`)
    const d = (await res.json()) as JupQuote & { error?: string }
    if (d.error || !d.inAmount) return null
    return d
  })
}

export type Ix = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string }
export type SwapInstructions = {
  tokenLedgerInstruction?: Ix | null
  computeBudgetInstructions: Ix[]
  setupInstructions: Ix[]
  swapInstruction: Ix
  cleanupInstruction?: Ix | null
  otherInstructions?: Ix[]
  addressLookupTableAddresses: string[]
}

export async function swapInstructions(quote: JupQuote, user: string, destinationTokenAccount: string): Promise<SwapInstructions> {
  const res = await fetch(`${env.jupiterBase()}/swap-instructions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: user,
      destinationTokenAccount,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 200_000, priorityLevel: 'medium' } },
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new UpstreamError('jupiter', res.status, `Jupiter swap-instructions ${res.status}`)
  return (await res.json()) as SwapInstructions
}

export function routeLabels(q: JupQuote): string[] {
  return [...new Set(q.routePlan.map((r) => r.swapInfo.label ?? 'route'))]
}
