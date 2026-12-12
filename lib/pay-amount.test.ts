import { describe, expect, it } from 'vitest'
import { spent } from './pay-amount'
import type { Analysis, Built, PayOption } from './api-types'
import analysis from '@/test/fixtures/analyze_devnet_wallet.json'
import built from '@/test/fixtures/build_devnet_tskr.json'
describe('built payment amount', () => {
  it('uses server decimals for a mint the app has never seen', () => {
    const option = { ...analysis.response.options[0], mint: 'new mint', pricedAs: 'new mint', decimals: 8 } as PayOption
    expect(
      spent(analysis.response as Analysis, option, { ...built.response, payRaw: '123456789' } as Built).amount,
    ).toBe('1.23456789')
  })
})
