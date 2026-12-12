// Seeker Genesis Token check (read-only, mainnet). Uses Solana Mobile's own package: a mint counts
// only if its Token-2022 group member and metadata pointer extensions both point at the SGT group.
import { address, createSolanaRpc, isAddress } from '@solana/kit'
import { getSeekerGenesisTokens, SGT_GROUP_ADDRESS } from '@solana-mobile/skr-genesis-token'
import { cached } from './cache.ts'
import { UpstreamError } from './cg.ts'
import { env } from './env.ts'

export type SgtCheck = {
  wallet: string
  holds: boolean
  memberNumber: string | null // lowest member number held, as a decimal string
  mint: string | null
  group: string
  checkedAt: string
}

let rpc: ReturnType<typeof createSolanaRpc> | null = null

export async function checkSgt(wallet: string): Promise<SgtCheck> {
  if (!isAddress(wallet)) throw new Error('wallet is not a valid Solana address')
  return cached(`sgt:${wallet}`, 10 * 60_000, async () => {
    rpc ??= createSolanaRpc(env.rpc('mainnet'))
    const tokens = await getSeekerGenesisTokens(rpc, address(wallet), { abortSignal: AbortSignal.timeout(10_000) }).catch(
      (e: unknown) => {
        throw new UpstreamError('Solana RPC', 502, e instanceof Error ? e.message : String(e))
      },
    )
    const first = tokens[0] ?? null
    return {
      wallet,
      holds: tokens.length > 0,
      memberNumber: first ? first.memberNumber.toString() : null,
      mint: first ? first.mint : null,
      group: SGT_GROUP_ADDRESS,
      checkedAt: new Date().toISOString(),
    }
  })
}
