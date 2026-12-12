import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { detectCurrency, parseAmount, parseReceipt } from '../lib/receipt.ts'

// OCR text of the sample receipt the app ships (assets/images/sample-receipt.png), as tesseract.js read it on 12-06.
const SAMPLE = readFileSync(new URL('./fixtures/sample-receipt.txt', import.meta.url), 'utf8')

describe('reading a paper bill', () => {
  it('takes the TOTAL line of the sample receipt, not the card number, VAT or address', () => {
    expect(parseReceipt(SAMPLE)).toMatchObject({ total: '17.40', currency: 'eur', source: 'total-line', line: 'TOTAL EUR 17.40' })
  })

  it('reads European, US, Swiss and no-cents number styles', () => {
    expect(parseAmount('17,40')).toBe(17.4)
    expect(parseAmount('1.234,56')).toBe(1234.56)
    expect(parseAmount('1,234.56')).toBe(1234.56)
    expect(parseAmount("1'234.50")).toBe(1234.5)
    expect(parseAmount('125.000')).toBe(125000)
    expect(parseAmount('7')).toBe(7)
  })

  it('skips subtotal and tax lines and keeps the last total', () => {
    const r = parseReceipt('Subtotal 20,00\nMwSt 19% 3,19\nGesamtbetrag 23,19 €\nBar 30,00\nRückgeld 6,81')
    expect(r).toMatchObject({ total: '23.19', currency: 'eur', source: 'total-line' })
  })

  it('reads an Indonesian bill in rupiah without cents', () => {
    expect(parseReceipt('Nasi goreng 35.000\nEs teh 8.000\nTOTAL Rp 43.000')).toMatchObject({ total: '43000', currency: 'idr' })
  })

  it('offers the largest amount with source "largest" when no line names a total, and uses the currency hint', () => {
    const r = parseReceipt('Coffee 3.50\nCake 4.20', 'gbp')
    expect(r).toMatchObject({ total: '4.20', currency: 'gbp', source: 'largest' })
  })

  it('returns no total when the photo has no amounts', () => {
    expect(parseReceipt('hello world')).toMatchObject({ total: null, source: null, candidates: [] })
  })

  it('detects symbols and codes', () => {
    expect(detectCurrency('Total $12.00')).toBe('usd')
    expect(detectCurrency('TOPLAM ₺120,00')).toBe('try')
    expect(detectCurrency('nothing here', 'php')).toBe('php')
  })
})

describe('OCR with the bundled English model', () => {
  it('reads the sample receipt photo end to end', { timeout: 60_000 }, async () => {
    const { readImage } = await import('../lib/ocr.ts')
    const ocr = await readImage(readFileSync(new URL('./fixtures/sample-receipt.png', import.meta.url)))
    expect(parseReceipt(ocr.text)).toMatchObject({ total: '17.40', currency: 'eur', source: 'total-line' })
    expect(ocr.confidence).toBeGreaterThan(80)
  })

  it('reads an Italian bill photographed tilted 8 degrees from further away (comma decimals, TOTALE, cover and VAT lines skipped)', { timeout: 60_000 }, async () => {
    const { readImage } = await import('../lib/ocr.ts')
    const ocr = await readImage(readFileSync(new URL('./fixtures/receipt-it-tilted.png', import.meta.url)))
    expect(parseReceipt(ocr.text)).toMatchObject({ total: '62.00', currency: 'eur', source: 'total-line', line: 'TOTALE EUR 62,00' })
  })
})

describe('other amounts offered', () => {
  it('lists amounts written with cents, first line wins, not the address number or table', () => {
    const r = parseReceipt(SAMPLE)
    expect(r.candidates.map((c) => c.amount)).toEqual(['17.40', '7.00', '4.50', '3.10', '2.80'])
    expect(r.candidates[0].line).toBe('Subtotal 17.40')
  })
})
