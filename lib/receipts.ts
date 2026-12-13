import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Mode, Verification } from './api-types'
import { object } from './api'

export const RECEIPTS_KEY = 'exact.receipts.v1'
export const PENDING_KEY = 'exact.pending.v1'
export type PaymentRecord = {
  id: string
  kind: 'pay' | 'charge'
  link: string
  cluster: Mode
  decimals: number
  fiat: number | null
  currency: string
  onchain: boolean
  seeker?: boolean
  spend: { amount: string | null; raw: string; symbol: string; quoted?: boolean } | null
  networkFeeSol?: number
  createdAt: string
}
export type Receipt = PaymentRecord & { verification: Verification }
let queue: Promise<unknown> = Promise.resolve()
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn)
  queue = next.catch(() => {})
  return next
}
function isRecord(v: unknown): v is PaymentRecord {
  return (
    object(v) &&
    typeof v.id === 'string' &&
    typeof v.link === 'string' &&
    (v.cluster === 'devnet' || v.cluster === 'mainnet') &&
    (v.kind === 'pay' || v.kind === 'charge') &&
    Number.isInteger(v.decimals) &&
    Number(v.decimals) >= 0 &&
    Number(v.decimals) <= 18 &&
    typeof v.currency === 'string' &&
    (v.fiat === null || typeof v.fiat === 'number') &&
    typeof v.onchain === 'boolean' &&
    (v.seeker === undefined || typeof v.seeker === 'boolean') &&
    typeof v.createdAt === 'string' &&
    (v.networkFeeSol === undefined ||
      (typeof v.networkFeeSol === 'number' && Number.isFinite(v.networkFeeSol) && v.networkFeeSol >= 0)) &&
    (v.spend === null ||
      (object(v.spend) &&
        (v.spend.amount === null || typeof v.spend.amount === 'string') &&
        typeof v.spend.raw === 'string' &&
        typeof v.spend.symbol === 'string'))
  )
}
function isReceipt(v: unknown): v is Receipt {
  return (
    isRecord(v) &&
    'verification' in v &&
    object(v.verification) &&
    v.verification.status === 'confirmed' &&
    typeof v.verification.signature === 'string' &&
    typeof v.verification.payeeReceivedRaw === 'string' &&
    /^\d+$/.test(v.verification.payeeReceivedRaw) &&
    typeof v.verification.expectedRaw === 'string' &&
    /^\d+$/.test(v.verification.expectedRaw) &&
    BigInt(v.verification.payeeReceivedRaw) >= BigInt(v.verification.expectedRaw) &&
    typeof v.verification.checkedAt === 'string' &&
    typeof v.verification.explorer === 'string'
  )
}
async function read<T>(key: string, valid: (v: unknown) => v is T): Promise<T[]> {
  const stored = await AsyncStorage.getItem(key)
  if (!stored) return []
  try {
    const data: unknown = JSON.parse(stored)
    return Array.isArray(data) ? data.filter(valid) : []
  } catch {
    return []
  }
}
export const listReceipts = () => queue.then(() => read(RECEIPTS_KEY, isReceipt))
export const listPending = () => queue.then(() => read(PENDING_KEY, isRecord))
export class ExistingPayment extends Error {}
async function checkReference(id: string, cluster: Mode, waiting: PaymentRecord[]) {
  const matches = (r: PaymentRecord) => r.id === id && r.cluster === cluster
  if ((await read(RECEIPTS_KEY, isReceipt)).some(matches))
    throw new ExistingPayment('This bill is already paid. Open Proof to see the receipt.')
  if (waiting.some((r) => matches(r) && r.kind === 'pay'))
    throw new ExistingPayment('This payment is still pending. Check Proof before paying again.')
}
export function checkUnpaid(id: string, cluster: Mode) {
  return serialized(async () => checkReference(id, cluster, await read(PENDING_KEY, isRecord)))
}
export function clearExpiredPayment(record: PaymentRecord) {
  return serialized(async () => {
    const records = await read(PENDING_KEY, isRecord)
    const keep = records.filter((r) => r.id !== record.id || r.cluster !== record.cluster || r.kind !== 'pay')
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(keep))
  })
}
export function savePending(record: PaymentRecord) {
  return serialized(async () => {
    const records = await read(PENDING_KEY, isRecord)
    // Recheck inside the same queue as the write in case two screens signed concurrently.
    if (record.kind === 'pay') await checkReference(record.id, record.cluster, records)
    await AsyncStorage.setItem(
      PENDING_KEY,
      JSON.stringify([record, ...records.filter((r) => r.id !== record.id)].slice(0, 100)),
    )
  })
}
export function saveReceipt(record: PaymentRecord, verification: Verification): Promise<Receipt> {
  const receipt = { ...record, verification }
  if (!isReceipt(receipt)) return Promise.reject(new Error('A receipt needs a confirmed payment.'))
  return serialized(async () => {
    const records = await read(RECEIPTS_KEY, isReceipt)
    // A one-phone bill can be observed by both tabs. Keep the payer's actual spend.
    const existing = records.find((r) => r.id === receipt.id)
    const saved = existing?.kind === 'pay' && receipt.kind === 'charge' ? { ...existing, verification } : receipt
    const next = [saved, ...records.filter((r) => r.id !== receipt.id)]
      .sort((a, b) => b.verification.checkedAt.localeCompare(a.verification.checkedAt))
      .slice(0, 100)
    await AsyncStorage.setItem(RECEIPTS_KEY, JSON.stringify(next))
    const pending = await read(PENDING_KEY, isRecord)
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(pending.filter((r) => r.id !== receipt.id)))
    return saved
  })
}
