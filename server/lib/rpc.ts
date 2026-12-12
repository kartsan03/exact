import { Connection, PublicKey } from '@solana/web3.js'
import {
  AccountState,
  getDefaultAccountState,
  getInterestBearingMintConfigState,
  getMint,
  getNonTransferable,
  getPausableConfig,
  getPermanentDelegate,
  getScaledUiAmountConfig,
  getTransferFeeConfig,
  getTransferHook,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  type Mint,
} from '@solana/spl-token'
import { cached } from './cache.ts'
import { env, type Cluster } from './env.ts'

const conns = new Map<Cluster, Connection>()
export function connection(c: Cluster): Connection {
  let k = conns.get(c)
  if (!k) {
    k = new Connection(env.rpc(c), 'confirmed')
    conns.set(c, k)
  }
  return k
}

export type MintFacts = {
  programId: string
  token2022: boolean
  decimals: number
  mintAuthority: string | null
  freezeAuthority: string | null
  transferFeeBps: number | null
  permanentDelegate: string | null
  // Token-2022 extensions that change what a payment does (null / false when absent)
  transferHookProgram: string | null
  paused: boolean
  defaultFrozen: boolean
  nonTransferable: boolean
  scaledAmounts: boolean // scaled UI amount or interest-bearing: wallets show a number that is not the raw units
}

const set = (k: PublicKey | null | undefined) => (k && !k.equals(PublicKey.default) ? k.toBase58() : null)

// Pure: facts from a decoded mint, so tests can feed saved mainnet accounts.
export function factsFromMint(m: Mint, programId: PublicKey): MintFacts {
  const t22 = programId.equals(TOKEN_2022_PROGRAM_ID)
  const fee = t22 ? getTransferFeeConfig(m) : null
  return {
    programId: programId.toBase58(),
    token2022: t22,
    decimals: m.decimals,
    mintAuthority: m.mintAuthority?.toBase58() ?? null,
    freezeAuthority: m.freezeAuthority?.toBase58() ?? null,
    transferFeeBps: fee ? fee.newerTransferFee.transferFeeBasisPoints : null,
    permanentDelegate: t22 ? set(getPermanentDelegate(m)?.delegate) : null,
    transferHookProgram: t22 ? set(getTransferHook(m)?.programId) : null,
    paused: t22 ? Boolean(getPausableConfig(m)?.paused) : false,
    defaultFrozen: t22 ? getDefaultAccountState(m)?.state === AccountState.Frozen : false,
    nonTransferable: t22 ? getNonTransferable(m) !== null : false,
    scaledAmounts: t22 ? getScaledUiAmountConfig(m) !== null || getInterestBearingMintConfigState(m) !== null : false,
  }
}

export async function mintFacts(c: Cluster, mint: string): Promise<MintFacts | null> {
  return cached(`mint:${c}:${mint}`, 10 * 60_000, async () => {
    const conn = connection(c)
    const pk = new PublicKey(mint)
    const info = await conn.getAccountInfo(pk)
    if (!info) return null
    const programId = info.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID
    if (!info.owner.equals(programId)) return null
    const m: Mint = await getMint(conn, pk, 'confirmed', programId)
    return factsFromMint(m, programId)
  })
}

// What a wallet holds right now, read from the chain: native SOL (as the wrapped-SOL mint, lamports) and every
// token account of both token programs, summed per mint. Amounts only; prices and names come from elsewhere.
export type ChainBalance = { mint: string; raw: bigint; decimals: number }
const WSOL_MINT = 'So11111111111111111111111111111111111111112'
export async function chainBalances(c: Cluster, wallet: string): Promise<ChainBalance[]> {
  const conn = connection(c)
  const owner = new PublicKey(wallet)
  const [lamports, ...programs] = await Promise.all([
    conn.getBalance(owner, 'confirmed'),
    ...[TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) => conn.getParsedTokenAccountsByOwner(owner, { programId }, 'confirmed')),
  ])
  const byMint = new Map<string, ChainBalance>()
  for (const r of programs) {
    for (const a of r.value) {
      const info = a.account.data.parsed?.info
      const mint: string | undefined = info?.mint
      const amount: string | undefined = info?.tokenAmount?.amount
      if (!mint || amount === undefined) continue
      const prev = byMint.get(mint)
      byMint.set(mint, { mint, raw: (prev?.raw ?? 0n) + BigInt(amount), decimals: Number(info.tokenAmount.decimals) })
    }
  }
  // Wrapped SOL sitting in a token account is still SOL to the person.
  const wrapped = byMint.get(WSOL_MINT)?.raw ?? 0n
  byMint.set(WSOL_MINT, { mint: WSOL_MINT, raw: BigInt(lamports) + wrapped, decimals: 9 })
  return [...byMint.values()]
}
