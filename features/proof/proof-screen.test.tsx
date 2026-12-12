import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, waitFor } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { savePending, saveReceipt, PaymentRecord } from '@/lib/receipts'
import { ProofScreen } from './proof-screen'
import { Verification } from '@/lib/api-types'
import confirmed from '@/test/fixtures/verify_confirmed.json'
import * as api from '@/lib/api'
import { flags } from '@/constants/flags'
import { palettes, theme } from '@/constants/theme'
import { APPEARANCE_KEY, AppearanceProvider } from '@/lib/appearance'
import holder from '@/test/fixtures/sgt_holder.json'
import none from '@/test/fixtures/sgt_none.json'
import type { Address } from '@solana/kit'
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))
const routing = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/lib/mode', () => ({ useMode: () => ({ mode: 'devnet', setMode: vi.fn() }) }))
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react')
  return {
    useRouter: () => routing,
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  }
})
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  verify: vi.fn(),
  sgt: vi.fn(),
}))
const record: PaymentRecord = {
  id: 'ref',
  kind: 'pay',
  link: 'solana:bill',
  cluster: 'devnet',
  decimals: 6,
  fiat: 3.88,
  currency: 'eur',
  spend: null,
  onchain: false,
  createdAt: '2026-12-05T17:08:34.144Z',
}
beforeEach(async () => {
  await AsyncStorage.clear()
  routing.push.mockClear()
  wallet.current = createSeekerWalletMock({ account: null })
  vi.mocked(api.sgt).mockReset()
})
afterEach(() => {
  flags.sgt = true
})
describe('Proof', () => {
  it('shows an accented SGT member row for the connected wallet', async () => {
    wallet.current = createSeekerWalletMock({
      account: { address: holder.response.wallet as Address, label: 'Wallet' },
    })
    vi.mocked(api.sgt).mockResolvedValue(holder.response)
    const screen = await renderWithProviders(<ProofScreen />)
    const status = await screen.findByText('Held · member #20')
    expect(StyleSheet.flatten(status.props.style)).toMatchObject({ color: palettes.light.accent })
    expect(screen.getByText('Seeker Genesis Token')).toBeTruthy()
    expect(screen.getByText('Read from Solana mainnet. Nothing is sent or signed.')).toBeTruthy()
    expect(api.sgt).toHaveBeenCalledExactlyOnceWith(holder.response.wallet)
    expect(wallet.current.signTransactions).not.toHaveBeenCalled()
  })
  it('shows the connected wallet address and Disconnect, with no wallet route button', async () => {
    flags.sgt = false
    wallet.current = createSeekerWalletMock({
      account: { address: holder.response.wallet as Address, label: 'Test Wallet' },
    })
    wallet.current.disconnect.mockResolvedValue(undefined)
    const screen = await renderWithProviders(<ProofScreen />)
    const address = holder.response.wallet
    expect(screen.getByText('Wallet')).toBeTruthy()
    const short = screen.getByText(`${address.slice(0, 4)}…${address.slice(-4)}`)
    expect(StyleSheet.flatten(short.props.style)).toMatchObject({
      fontFamily: theme.fonts.mono,
      color: palettes.light.ink,
    })
    expect(screen.queryByRole('button', { name: 'Wallet and network' })).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Disconnect' }))
    expect(wallet.current.disconnect).toHaveBeenCalledOnce()
  })
  it('shows Not in this wallet for an SGT non-holder', async () => {
    wallet.current = createSeekerWalletMock({ account: { address: none.response.wallet as Address, label: 'Wallet' } })
    vi.mocked(api.sgt).mockResolvedValue(none.response)
    const screen = await renderWithProviders(<ProofScreen />)
    expect(await screen.findByText('Not in this wallet')).toBeTruthy()
  })
  it('shows Checking while the SGT check is pending', async () => {
    wallet.current = createSeekerWalletMock()
    vi.mocked(api.sgt).mockImplementation(() => new Promise(() => {}))
    const screen = await renderWithProviders(<ProofScreen />)
    expect(screen.getByText('Checking…')).toBeTruthy()
    expect(screen.queryByText('Not in this wallet')).toBeNull()
  })
  it('shows an SGT error without retrying or blocking receipt access', async () => {
    wallet.current = createSeekerWalletMock()
    vi.mocked(api.sgt).mockRejectedValue(new api.ApiError(502, 'upstream', 'Solana RPC is slow.'))
    await saveReceipt(record, confirmed.response as Verification)
    const screen = await renderWithProviders(<ProofScreen />)
    expect(await screen.findByText('Could not check right now')).toBeTruthy()
    expect(screen.queryByText('Not in this wallet')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: /^4\.20 USDC · Devnet test/ }))
    expect(routing.push).toHaveBeenCalledWith({ pathname: '/receipt/[id]', params: { id: 'ref' } })
    expect(api.sgt).toHaveBeenCalledOnce()
  })
  it.each([false, true])('does not request SGT when disabled or disconnected (disabled: %s)', async (disabled) => {
    flags.sgt = !disabled
    if (disabled) wallet.current = createSeekerWalletMock()
    const screen = await renderWithProviders(<ProofScreen />)
    expect(screen.queryByText('Seeker Genesis Token')).toBeNull()
    expect(api.sgt).not.toHaveBeenCalled()
  })
  it('lists saved receipts and opens them', async () => {
    await saveReceipt(record, confirmed.response as Verification)
    const screen = await renderWithProviders(<ProofScreen />)
    const row = await screen.findByRole('button', { name: /^4\.20 USDC · Devnet test/ })
    await fireEvent.press(row)
    expect(routing.push).toHaveBeenCalledWith({ pathname: '/receipt/[id]', params: { id: 'ref' } })
    expect(screen.queryByRole('button', { name: 'Wallet and network' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull()
  })
  it('checks a pending payment and only creates a receipt on confirmation', async () => {
    await savePending(record)
    vi.mocked(api.verify).mockResolvedValue(confirmed.response as Verification)
    const screen = await renderWithProviders(<ProofScreen />)
    await fireEvent.press(await screen.findByRole('button', { name: /^Check payment/ }))
    expect(await screen.findByRole('button', { name: /^4\.20 USDC · Devnet test/ })).toBeTruthy()
    expect(api.verify).toHaveBeenCalledWith({ link: record.link, cluster: 'devnet' })
  })
})

describe('Appearance', () => {
  it('defaults to Light, stores Dark and restores the dark palette in Proof', async () => {
    const proof = () => (
      <AppearanceProvider>
        <ProofScreen />
      </AppearanceProvider>
    )
    const screen = await renderWithProviders(proof())
    const choice = (label: string) => screen.getByRole('button', { name: label })
    expect(choice('Light').props.accessibilityState.selected).toBe(true)
    await waitFor(() => expect(choice('Dark').props.accessibilityState.disabled).toBe(false))
    await fireEvent.press(choice('Dark'))
    expect(await AsyncStorage.getItem(APPEARANCE_KEY)).toBe('dark')
    expect(choice('Dark').props.accessibilityState.selected).toBe(true)
    await screen.unmount()

    const restored = await renderWithProviders(proof())
    await waitFor(() => {
      expect(restored.getByRole('button', { name: 'Dark' }).props.accessibilityState.selected).toBe(true)
    })
    expect(StyleSheet.flatten(restored.getByText('Receipts').props.style).color).toBe(palettes.dark.ink)
    await fireEvent.press(restored.getByRole('button', { name: 'Light' }))
    expect(await AsyncStorage.getItem(APPEARANCE_KEY)).toBe('light')
    expect(StyleSheet.flatten(restored.getByText('Receipts').props.style).color).toBe(palettes.light.ink)
    await fireEvent.press(restored.getByRole('button', { name: 'System' }))
    expect(await AsyncStorage.getItem(APPEARANCE_KEY)).toBe('system')
  })
})
