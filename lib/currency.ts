import { getLocales } from 'expo-localization'
export const currencies = ['usd', 'eur', 'gbp', 'chf', 'pln', 'uah', 'jpy', 'inr', 'brl', 'ngn', 'try', 'krw']
export function localCurrency() {
  try {
    return getLocales()[0]?.currencyCode?.toLowerCase() || 'usd'
  } catch {
    return 'usd'
  }
}
