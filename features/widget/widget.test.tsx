import { isValidElement, type ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Analysis } from '@/lib/api-types'
import funded from '@/test/fixtures/analyze_devnet_wallet.json'
import example from '@/test/fixtures/analyze_devnet_no_wallet.json'
import { readSpendable, saveSpendable, spendableFrom, WIDGET_KEY } from './spendable'
import { PRICE_CREDIT, SpendableWidget } from './spendable-widget'
import { widgetTaskHandler, WIDGET_NAME } from './task-handler'

const info = {
  widgetName: WIDGET_NAME,
  widgetId: 1,
  height: 110,
  width: 250,
  screenInfo: { screenHeightDp: 800, screenWidthDp: 400, density: 2.75, densityDpi: 440, fontScale: 1 },
}
const now = new Date('2026-12-06T15:30:00Z')

describe('Spendable now widget', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
  })

  it('sums what the connected wallet can pay with, in the bill currency', () => {
    const a = funded.response as Analysis
    const s = spendableFrom(a, now)!
    const counted = a.options.filter(
      (o) => ['ok', 'costly', 'insufficient'].includes(o.status) && (o.balanceUsd ?? 0) > 0,
    )
    const expected = (counted.reduce((t, o) => t + (o.balanceUsd ?? 0), 0) * a.bill.fiat!) / a.bill.usd!
    expect(s).toEqual({
      amount: Math.round(expected * 100) / 100,
      currency: a.bill.currency,
      cluster: 'devnet',
      tokens: counted.length,
      updatedAt: now.toISOString(),
      buckets: counted
        .map((o) => ({
          symbol: o.symbol,
          amount: Math.round((o.balanceUsd ?? 0) * (a.bill.fiat! / a.bill.usd!) * 100) / 100,
        }))
        .sort((x, y) => y.amount - x.amount),
    })
    expect(s.buckets!.map((b) => b.symbol)[0]).toBe('tSKR')
  })

  it('shows nothing for example holdings (not a real wallet)', () => {
    expect(spendableFrom(example.response as Analysis, now)).toBeNull()
  })

  it('stores and reads the figure; ignores a broken record', async () => {
    const s = spendableFrom(funded.response as Analysis, now)!
    await saveSpendable(s)
    expect(await readSpendable()).toEqual(s)
    await AsyncStorage.setItem(WIDGET_KEY, '{"amount":"x"}')
    expect(await readSpendable()).toBeNull()
  })

  it('draws the stored figure when the widget is added, and the empty state without one', async () => {
    const renderWidget = vi.fn()
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_ADDED', renderWidget })
    expect((renderWidget.mock.calls[0][0] as ReactElement<{ data: unknown }>).props.data).toBeNull()
    const s = spendableFrom(funded.response as Analysis, now)!
    await saveSpendable(s)
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_UPDATE', renderWidget })
    expect((renderWidget.mock.calls[1][0] as ReactElement<{ data: unknown }>).props.data).toEqual(s)
    await widgetTaskHandler({
      widgetInfo: { ...info, widgetName: 'Other' },
      widgetAction: 'WIDGET_UPDATE',
      renderWidget,
    })
    expect(renderWidget).toHaveBeenCalledTimes(2)
  })

  it('lays out the amount, the devnet label and the three actions with links into the app', () => {
    const s = spendableFrom(funded.response as Analysis, now)!
    const texts: string[] = []
    const links: string[] = []
    const walk = (node: unknown) => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (!isValidElement(node)) return
      const el = node as ReactElement<{
        text?: string
        clickActionData?: { uri?: string }
        children?: unknown
        label?: string
        path?: string
      }>
      if (typeof el.type === 'function' && el.type.name === 'Action') {
        texts.push(el.props.label!)
        links.push(el.props.path!)
        return
      }
      if (el.props.text) texts.push(el.props.text)
      walk(el.props.children)
    }
    walk(SpendableWidget({ data: s }))
    expect(texts).toContain('Spendable now')
    expect(texts).toContain(PRICE_CREDIT)
    expect(texts).toContain(`${s.amount.toFixed(2)} ${s.currency.toUpperCase()}`)
    expect(texts.some((t) => t.startsWith('Devnet test tokens · updated '))).toBe(true)
    expect(texts.slice(-3)).toEqual(['Pay', 'Snap a bill', 'Charge'])
    expect(links).toEqual(['', 'bill-camera', 'charge'])
  })
})
