// Reads the total and currency from OCR text of a paper bill. Plain rules, no guessing beyond them: the last line
// that names a total (not a subtotal or tax line) wins; without one the largest amount is offered with low
// confidence, and the person always confirms or edits the number before anything is charged.

export type ReceiptRead = {
  total: string | null // decimal string with 2 places (0 for currencies without cents)
  currency: string | null // lowercase ISO code
  source: 'total-line' | 'largest' | null
  line: string | null // the OCR line the total came from
  candidates: { amount: string; line: string }[]
}

const TOTAL = /\b(grand\s*total|total(e|en)?|totaal|gesamt(betrag)?|summe|montant|net\s*[aà]\s*payer|[aà]\s*payer|a\s*pagar|importe|toplam|jumlah|amount\s*due|balance\s*due|to\s*pay)\b/i
const NOT_TOTAL = /\b(sub\s*-?\s*total|subtotaal|zwischensumme|sous[-\s]*total|tax|vat|tva|btw|mwst|iva|ppn|kdv|tip|change|rendu|cash|tendered)\b/i
const NO_CENTS = new Set(['jpy', 'krw', 'idr', 'vnd', 'clp', 'huf'])
const CODES = ['eur', 'usd', 'gbp', 'chf', 'jpy', 'idr', 'php', 'ngn', 'try', 'ars', 'brl', 'inr', 'mxn', 'cad', 'aud', 'pln', 'czk', 'sek', 'nok', 'dkk', 'huf', 'krw', 'vnd', 'thb', 'myr', 'sgd', 'hkd', 'zar', 'uah', 'cny']
const SYMBOLS: [RegExp, string][] = [
  [/€/, 'eur'],
  [/£/, 'gbp'],
  [/₺/, 'try'],
  [/₱/, 'php'],
  [/₦/, 'ngn'],
  [/₹/, 'inr'],
  [/₩/, 'krw'],
  [/₫/, 'vnd'],
  [/¥|円/, 'jpy'],
  [/R\$/, 'brl'],
  [/\bRp\.?\s?\d/, 'idr'],
  [/\bzł\b/i, 'pln'],
  [/\bKč\b/, 'czk'],
  [/\$/, 'usd'],
]

// Digit runs with separators: "17.40", "17,40", "1.234,56", "1,234.56", "125.000" (IDR), "1'234.50" (CHF).
const AMOUNT = /\d+(?:[.,']\d+)*/g

export function parseAmount(raw: string): number | null {
  let s = raw.replace(/'/g, '')
  const seps = s.match(/[.,]/g) ?? []
  if (new Set(seps).size === 2) {
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
    s = s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1)
  } else if (seps.length > 1 || (seps.length === 1 && /[.,]\d{3}$/.test(s))) {
    s = s.replace(/[.,]/g, '') // thousands only: "1.234.567", "125.000", "1,200"
  } else if (seps.length === 1) {
    if (!/[.,]\d{1,2}$/.test(s)) return null
    s = s.replace(',', '.')
  }
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function detectCurrency(text: string, hint?: string | null): string | null {
  const codes = text.toLowerCase().match(/\b[a-z]{3}\b/g) ?? []
  const code = codes.find((c) => CODES.includes(c))
  if (code) return code
  for (const [re, c] of SYMBOLS) if (re.test(text)) return c
  return hint && CODES.includes(hint.toLowerCase()) ? hint.toLowerCase() : null
}

function amountsIn(line: string): number[] {
  return (line.match(AMOUNT) ?? []).map((a) => parseAmount(a)).filter((n): n is number => n !== null)
}

const fmt = (n: number, currency: string | null) => n.toFixed(currency && NO_CENTS.has(currency) ? 0 : 2)

export function parseReceipt(text: string, hint?: string | null): ReceiptRead {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const currency = detectCurrency(text, hint)
  // dates, times, percentages and masked card numbers are not amounts
  const clean = (l: string) =>
    l
      .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
      .replace(/\d+(?:[.,]\d+)?\s*%/g, ' ')
      .replace(/[*xX#]{2,}\s*\d{4}\b/g, ' ')
  const candidates: { amount: number; line: string }[] = []
  // other amounts offered for a one-tap fix: written with cents (or any, for currencies without cents)
  const priced = (l: string) =>
    currency && NO_CENTS.has(currency) ? amountsIn(l) : amountsIn((l.match(/\d+(?:[.,']\d{3})*[.,]\d{2}\b/g) ?? []).join(' '))
  for (const line of lines) for (const a of priced(clean(line))) if (!candidates.some((c) => c.amount === a)) candidates.push({ amount: a, line })
  const totalLines = lines.filter((l) => TOTAL.test(l) && !NOT_TOTAL.test(l) && amountsIn(clean(l)).length > 0)
  const out = (total: number | null, source: ReceiptRead['source'], line: string | null): ReceiptRead => ({
    total: total === null ? null : fmt(total, currency),
    currency,
    source,
    line,
    candidates: [...candidates]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)
      .map((c) => ({ amount: fmt(c.amount, currency), line: c.line })),
  })
  if (totalLines.length > 0) {
    const line = totalLines[totalLines.length - 1]
    const amounts = amountsIn(clean(line))
    return out(amounts[amounts.length - 1], 'total-line', line)
  }
  if (candidates.length === 0) return out(null, null, null)
  const best = candidates.reduce((a, b) => (b.amount > a.amount ? b : a))
  return out(best.amount, 'largest', best.line)
}
