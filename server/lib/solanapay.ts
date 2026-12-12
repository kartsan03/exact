// Solana Pay transfer requests: parse and encode (spec: https://docs.solanapay.com/spec).
import { PublicKey } from '@solana/web3.js'

export type TransferRequest = {
  recipient: string
  amount: string | null // decimal string in token units, as written in the link
  splToken: string | null // null = native SOL
  reference: string[]
  label: string | null
  message: string | null
  memo: string | null
}

export class ParseError extends Error {}

export function isPubkey(s: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false
  try {
    return new PublicKey(s).toBase58() === s
  } catch {
    return false
  }
}

const AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/

export function parseTransferRequest(input: string): TransferRequest {
  const text = input.trim()
  const m = text.match(/solana:[^\s"'<>]+/i)
  if (!m) throw new ParseError('No Solana Pay link found')
  const raw = m[0]
  const rest = raw.slice('solana:'.length)
  const [pathPart, queryPart = ''] = rest.split('?')
  const recipient = decodeURIComponent(pathPart)
  if (recipient.startsWith('http')) throw new ParseError('This is a Solana Pay transaction request (https link); only transfer requests are supported')
  if (!isPubkey(recipient)) throw new ParseError('The payee address is not a valid Solana address')
  const params = new URLSearchParams(queryPart)
  const amount = params.get('amount')
  if (amount !== null && !AMOUNT.test(amount)) throw new ParseError('The amount in the link is not a plain number')
  const splToken = params.get('spl-token')
  if (splToken !== null && !isPubkey(splToken)) throw new ParseError('The token in the link is not a valid mint address')
  const reference = params.getAll('reference')
  for (const r of reference) if (!isPubkey(r)) throw new ParseError('A reference in the link is not a valid address')
  return {
    recipient,
    amount,
    splToken,
    reference,
    label: params.get('label'),
    message: params.get('message'),
    memo: params.get('memo'),
  }
}

export function encodeTransferRequest(r: TransferRequest): string {
  const q = new URLSearchParams()
  if (r.amount) q.set('amount', r.amount)
  if (r.splToken) q.set('spl-token', r.splToken)
  for (const ref of r.reference) q.append('reference', ref)
  if (r.label) q.set('label', r.label)
  if (r.message) q.set('message', r.message)
  if (r.memo) q.set('memo', r.memo)
  const qs = q.toString()
  return `solana:${r.recipient}${qs ? `?${qs}` : ''}`
}

// Decimal string -> raw integer units, exact (no float).
export function toRaw(amount: string, decimals: number): bigint {
  if (!AMOUNT.test(amount)) throw new ParseError('bad amount')
  const [i, f = ''] = amount.split('.')
  if (f.length > decimals) throw new ParseError(`amount has more than ${decimals} decimals`)
  return BigInt(i + f.padEnd(decimals, '0'))
}

export function fromRaw(raw: bigint | string, decimals: number): string {
  const s = BigInt(raw).toString().padStart(decimals + 1, '0')
  const i = s.slice(0, s.length - decimals)
  const f = s.slice(s.length - decimals).replace(/0+$/, '')
  return f ? `${i}.${f}` : i
}
