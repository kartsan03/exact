import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it } from 'vitest'
import { listPending, listReceipts, PaymentRecord, RECEIPTS_KEY, savePending, saveReceipt } from './receipts'
import verified from '@/test/fixtures/verify_confirmed.json'
import type { Verification } from './api-types'
export const record: PaymentRecord = {
  id: 'ref',
  kind: 'pay',
  link: 'solana:bill',
  cluster: 'devnet',
  decimals: 6,
  fiat: 3.88,
  currency: 'eur',
  spend: { amount: '562.362377', raw: '562362377', symbol: 'tSKR' },
  onchain: false,
  createdAt: '2026-12-05T17:08:34.144Z',
}
const verification = verified.response as Verification
beforeEach(async () => {
  await AsyncStorage.clear()
})
describe('receipts', () => {
  it('saves only confirmed receipts and removes their pending records', async () => {
    await savePending(record)
    expect(await listPending()).toEqual([record])
    await expect(saveReceipt(record, { ...verification, status: 'pending' })).rejects.toThrow('confirmed')
    await saveReceipt(record, verification)
    expect(await listPending()).toEqual([])
    expect((await listReceipts())[0].verification.payeeReceivedRaw).toBe('4200000')
  })
  it('deduplicates, sorts newest first and limits storage to 100', async () => {
    await Promise.all(
      Array.from({ length: 102 }, (_, n) =>
        saveReceipt(
          { ...record, id: String(n) },
          { ...verification, checkedAt: new Date(1700000000000 + n * 1000).toISOString() },
        ),
      ),
    )
    await saveReceipt({ ...record, id: '101' }, { ...verification, checkedAt: new Date(1700000101000).toISOString() })
    const items = await listReceipts()
    expect(items).toHaveLength(100)
    expect(items[0].id).toBe('101')
    expect(items[99].id).toBe('2')
  })
  it('handles corrupt and old storage safely', async () => {
    await AsyncStorage.setItem(RECEIPTS_KEY, '{broken')
    expect(await listReceipts()).toEqual([])
    await AsyncStorage.setItem(RECEIPTS_KEY, JSON.stringify([{ id: 'old' }]))
    expect(await listReceipts()).toEqual([])
  })
  it('loads an old receipt without seeker and preserves a holder snapshot across reads', async () => {
    await AsyncStorage.setItem(RECEIPTS_KEY, JSON.stringify([{ ...record, verification }]))
    expect(await listReceipts()).toEqual([{ ...record, verification }])
    await saveReceipt({ ...record, seeker: true }, verification)
    expect((await listReceipts())[0].seeker).toBe(true)
  })
  it('keeps actual spend when both sides of a one-phone bill observe confirmation', async () => {
    await saveReceipt({ ...record, seeker: true }, verification)
    await saveReceipt({ ...record, kind: 'charge', spend: null }, verification)
    const receipts = await listReceipts()
    expect(receipts).toHaveLength(1)
    expect(receipts[0].spend).toEqual(record.spend)
    expect(receipts[0].seeker).toBe(true)
  })
})

it('only allows one concurrent send reservation for a reference', async () => {
  const result = await Promise.allSettled([savePending(record), savePending(record)])
  expect(result.map((r) => r.status)).toEqual(['fulfilled', 'rejected'])
  expect(await listPending()).toEqual([record])
})
