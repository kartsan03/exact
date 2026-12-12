import { readFileSync } from 'node:fs'
import { PublicKey } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, unpackMint } from '@solana/spl-token'
import { describe, expect, it } from 'vitest'
import { mintRisks } from '../lib/mint-risks.ts'
import { factsFromMint, type MintFacts } from '../lib/rpc.ts'

// Raw mainnet mint accounts saved on 2026-12-05 (also used by the SGT test).
const mints = JSON.parse(readFileSync(new URL('./fixtures/sgt-mints.json', import.meta.url), 'utf8')) as Record<string, { owner: string; data: string }>
const facts = (mint: string) => {
  const info = { data: Buffer.from(mints[mint].data, 'base64'), owner: new PublicKey(mints[mint].owner), lamports: 1, executable: false }
  return factsFromMint(unpackMint(new PublicKey(mint), info, TOKEN_2022_PROGRAM_ID), TOKEN_2022_PROGRAM_ID)
}
const base: MintFacts = {
  programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', token2022: false, decimals: 6, mintAuthority: null, freezeAuthority: null,
  transferFeeBps: null, permanentDelegate: null, transferHookProgram: null, paused: false, defaultFrozen: false, nonTransferable: false, scaledAmounts: false,
}

describe('issuer settings that change a payment', () => {
  it('reads a real Token-2022 stablecoin mint (PYUSD): permanent delegate, transfer fee set to 0', () => {
    const f = facts('2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo')
    expect(f.token2022).toBe(true)
    expect(f.permanentDelegate).not.toBeNull()
    expect(f.transferFeeBps).toBe(0)
    expect(mintRisks(f, 'bill').map((r) => r.code)).toContain('permanent_delegate')
    expect(mintRisks(f, 'bill').some((r) => r.code === 'transfer_fee')).toBe(false)
  })

  it('a plain SPL token like USDC carries no flags', () => {
    expect(mintRisks(base, 'bill')).toEqual([])
  })

  it('a transfer fee stops a bill (the payee would get less) but only warns on a token used to pay', () => {
    expect(mintRisks({ ...base, transferFeeBps: 150 }, 'bill')).toEqual([
      { level: 'stop', code: 'transfer_fee', text: 'Every transfer of this token pays a 1.5% fee, so the payee would not receive the exact amount.' },
    ])
    expect(mintRisks({ ...base, transferFeeBps: 100 }, 'pay')[0]).toMatchObject({ level: 'caution', text: 'Every transfer of this token pays a 1% fee on top of the price.' })
  })

  it('paused and non-transferable tokens stop; hooks, frozen-by-default and scaled amounts are named', () => {
    const all = mintRisks({ ...base, paused: true, nonTransferable: true, transferHookProgram: 'x', defaultFrozen: true, scaledAmounts: true }, 'pay')
    expect(all.map((r) => `${r.level}:${r.code}`)).toEqual(['stop:non_transferable', 'stop:paused', 'caution:transfer_hook', 'caution:default_frozen', 'info:scaled_amounts'])
  })

  it('no facts, no flags', () => {
    expect(mintRisks(null, 'bill')).toEqual([])
  })
})
