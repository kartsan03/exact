export function fiat(value: number | null, currency: string): string {
  return value === null || !Number.isFinite(value)
    ? `Unavailable ${currency.toUpperCase()}`
    : `${value.toFixed(2)} ${currency.toUpperCase()}`
}
export function token(value: string | number | null, symbol: string): string {
  return value === null
    ? `Unavailable ${symbol}`
    : `${typeof value === 'number' ? value.toLocaleString('en-US', { maximumFractionDigits: 9 }) : value} ${symbol}`
}
export function signedPercent(value: number | null, digits = 2): string {
  return value === null ? 'Unavailable' : `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(digits)}%`
}
export function fromRaw(raw: string, decimals: number, minimum = 0): string {
  if (!/^-?\d+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0 || decimals > 18)
    throw new Error('Unreadable token amount')
  const negative = raw.startsWith('-')
  const s = raw.replace('-', '').padStart(decimals + 1, '0')
  const whole = decimals ? s.slice(0, -decimals) : s
  const fraction = (decimals ? s.slice(-decimals) : '').replace(/0+$/, '').padEnd(minimum, '0')
  return `${negative ? '−' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}
export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`
export const time = (value: string | number) =>
  new Date(typeof value === 'number' ? value * 1000 : value).toLocaleString()
