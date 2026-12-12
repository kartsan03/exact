import { describe, expect, it } from 'vitest'
import { splitAmounts } from './split-amounts'

describe('splitAmounts', () => {
  it('gives leftover cents to the first shares: 10.00 / 3', () => {
    expect(splitAmounts('10.00', 3)).toEqual(['3.34', '3.33', '3.33'])
  })
  it('refuses 0.05 / 6 because a share would be below one cent', () => {
    expect(() => splitAmounts('0.05', 6)).toThrow('Each share needs at least one cent.')
  })
  it('splits 2.00 / 2 equally', () => {
    expect(splitAmounts('2.00', 2)).toEqual(['1.00', '1.00'])
  })
})
