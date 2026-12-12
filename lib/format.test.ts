import { describe, expect, it } from 'vitest'
import { fiat, fromRaw, signedPercent, token } from './format'
describe('formatters', () => {
  it('always includes the currency or token unit', () => {
    expect(fiat(3.8771292, 'eur')).toBe('3.88 EUR')
    expect(fiat(null, 'usd')).toBe('Unavailable USD')
    expect(token('562.389129', 'tSKR')).toBe('562.389129 tSKR')
    expect(token(3000000, 'BONK')).toBe('3,000,000 BONK')
  })
  it('formats signed percentages with a true minus', () => {
    expect(signedPercent(0.34)).toBe('+0.34%')
    expect(signedPercent(-0.3)).toBe('−0.30%')
    expect(signedPercent(4.1, 1)).toBe('+4.1%')
  })
  it('formats raw amounts exactly without floating point loss', () => {
    expect(fromRaw('4200000', 6, 2)).toBe('4.20')
    expect(fromRaw('9007199254740993123456', 6)).toBe('9007199254740993.123456')
    expect(fromRaw('7', 0)).toBe('7')
    expect(fromRaw('1', 9)).toBe('0.000000001')
  })
})
