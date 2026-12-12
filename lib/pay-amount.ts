import type { Analysis, Built, PayOption } from './api-types'
import { fromRaw } from './format'
export function spent(analysis: Analysis, option: PayOption, built: Built) {
  return {
    amount: fromRaw(built.payRaw, option.decimals),
    raw: built.payRaw,
    symbol: option.symbol,
    quoted: analysis.cluster === 'mainnet' && !option.direct,
  }
}
