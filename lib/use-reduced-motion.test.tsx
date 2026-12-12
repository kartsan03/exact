import { act, render } from '@testing-library/react-native'
import { AccessibilityInfo, Text } from 'react-native'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useReducedMotion } from './use-reduced-motion'
function Preference() {
  return <Text>{useReducedMotion() ? 'Reduced' : 'Motion'}</Text>
}
afterEach(() => vi.restoreAllMocks())
describe('reduced motion preference', () => {
  it('reads the device preference, follows changes and removes its listener', async () => {
    vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
    const remove = vi.fn()
    let changed: (value: boolean) => void = () => {}
    vi.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((_event, listener) => {
      changed = listener
      return { remove }
    })
    const screen = await render(<Preference />)
    expect(await screen.findByText('Motion')).toBeTruthy()
    await act(async () => {
      changed(true)
    })
    expect(screen.getByText('Reduced')).toBeTruthy()
    await screen.unmount()
    expect(remove).toHaveBeenCalledOnce()
  })
})
