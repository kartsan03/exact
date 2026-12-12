import { describe, expect, it } from 'vitest'
import { encodeTransferRequest, fromRaw, parseTransferRequest, ParseError, toRaw } from '../lib/solanapay.ts'

const R = 'n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const REF = '9aXecY89uSUkXnx2UgW95S9fFARF5mXHHTuzrpEnoaKu'

describe('Solana Pay transfer requests', () => {
  it('round-trips a USDC request with a reference', () => {
    const link = encodeTransferRequest({ recipient: R, amount: '4.20', splToken: USDC, reference: [REF], label: 'Café', message: '3.88 EUR', memo: null })
    const p = parseTransferRequest(link)
    expect(p).toMatchObject({ recipient: R, amount: '4.20', splToken: USDC, reference: [REF], label: 'Café', message: '3.88 EUR' })
  })
  it('finds the link inside shared text', () => {
    const p = parseTransferRequest(`pay me here: solana:${R}?amount=1&spl-token=${USDC} thanks`)
    expect(p.amount).toBe('1')
  })
  it('rejects bad input with a plain message', () => {
    expect(() => parseTransferRequest('hello')).toThrow(ParseError)
    expect(() => parseTransferRequest('solana:notanaddress?amount=1')).toThrow(/payee address/)
    expect(() => parseTransferRequest(`solana:${R}?amount=1e3`)).toThrow(/plain number/)
    expect(() => parseTransferRequest(`solana:${R}?amount=1&spl-token=xyz`)).toThrow(/mint/)
    expect(() => parseTransferRequest('solana:https://merchant.example/tx')).toThrow(/transaction request/)
  })
  it('converts amounts exactly, without floats', () => {
    expect(toRaw('4.20', 6)).toBe(4_200_000n)
    expect(toRaw('0.000001', 6)).toBe(1n)
    expect(toRaw('12', 9)).toBe(12_000_000_000n)
    expect(() => toRaw('0.0000001', 6)).toThrow()
    expect(fromRaw(4_200_000n, 6)).toBe('4.2')
    expect(fromRaw('1', 6)).toBe('0.000001')
    expect(fromRaw(0n, 5)).toBe('0')
  })
})
