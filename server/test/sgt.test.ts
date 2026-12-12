import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeSeekerGenesisTokenMint, SGT_GROUP_ADDRESS } from '@solana-mobile/skr-genesis-token'
import { checkSgt } from '../lib/sgt.ts'

// Raw mainnet mint accounts saved on 2026-12-05: the sample token from the Solana Mobile docs, and a
// Token-2022 stablecoin mint that is not part of the group.
const mints = JSON.parse(readFileSync(new URL('./fixtures/sgt-mints.json', import.meta.url), 'utf8')) as Record<
  string,
  { owner: string; data: string }
>
const SAMPLE = '5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj'
const OTHER = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'

describe('Seeker Genesis Token check', () => {
  it('recognises the documented sample mint as a group member', () => {
    const d = decodeSeekerGenesisTokenMint(Buffer.from(mints[SAMPLE].data, 'base64'))
    expect(d?.group).toBe(SGT_GROUP_ADDRESS)
    expect(d?.metadataAddress).toBe(SGT_GROUP_ADDRESS)
    expect(d?.memberNumber).toBe(20n)
  })

  it('rejects another Token-2022 mint', () => {
    expect(mints[OTHER].owner).toBe(mints[SAMPLE].owner)
    expect(decodeSeekerGenesisTokenMint(Buffer.from(mints[OTHER].data, 'base64'))).toBeNull()
  })

  it('refuses a malformed wallet before any network call', async () => {
    await expect(checkSgt('not-a-wallet')).rejects.toThrow(/valid Solana address/)
  })
})
