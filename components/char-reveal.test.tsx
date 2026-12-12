import { act, render } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CharReveal } from './char-reveal'
const preference = vi.hoisted(() => ({ reduced: false }))
vi.mock('@/lib/use-reduced-motion', () => ({ useReducedMotion: () => preference.reduced }))
beforeEach(() => {
  vi.useFakeTimers()
  preference.reduced = false
})
afterEach(() => {
  vi.useRealTimers()
})
describe('CharReveal', () => {
  it('keeps the exact amount visible from the first render through the animation', async () => {
    const screen = await render(<CharReveal text="4.20 USDC" />)
    expect(screen.getByText('4.20 USDC')).toBeTruthy()
    await screen.rerender(<CharReveal text="17.40 EUR" />)
    expect(screen.getByText('17.40 EUR')).toBeTruthy()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(screen.getByText('17.40 EUR')).toBeTruthy()
  })
  it('shows the exact text at first render with reduced motion', async () => {
    preference.reduced = true
    const screen = await render(<CharReveal text="562.362377 tSKR" />)
    expect(screen.getByText('562.362377 tSKR')).toBeTruthy()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('clears scheduled work when unmounted', async () => {
    const screen = await render(<CharReveal text="4.20 USDC" />)
    await screen.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
