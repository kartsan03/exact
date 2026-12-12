import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flags } from '@/constants/flags'
import { selectedBillPhoto, selectBillPhoto } from '@/features/snap/selected-photo'
import { WIDGET_KEY, type Spendable } from '@/features/widget/spendable'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { PayScreen } from './pay-screen'

const mocks = vi.hoisted(() => ({ push: vi.fn(), requestPermission: vi.fn(), choosePhoto: vi.fn() }))
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react')
  return {
    useRouter: () => ({ push: mocks.push }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  }
})
vi.mock('@/lib/mode', () => ({ useMode: () => ({ mode: 'devnet', ready: true }) }))
vi.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [null, mocks.requestPermission],
}))
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: mocks.choosePhoto }))
vi.mock('@react-native-clipboard/clipboard', () => ({ default: { getString: vi.fn() } }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet }))

const wallet = createSeekerWalletMock({ account: null })

beforeEach(() => {
  vi.resetAllMocks()
})
afterEach(() => {
  flags.snapBill = true
  selectBillPhoto('')
})

describe('Pay home', () => {
  it('shows Snap a bill, Bill from a photo and Try a sample receipt', async () => {
    const screen = await renderWithProviders(<PayScreen />)
    for (const name of ['Scan a QR', 'QR from an image', 'Paste', 'Try a demo bill', 'Try a lookalike request']) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    expect(screen.getByText('Split a paper bill')).toBeTruthy()
    expect(screen.getByText('Photograph a receipt, check the total and share the bill.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Snap a bill' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bill from a photo' })).toBeTruthy()
    expect(screen.getByText('Read a paper receipt and split it with friends')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Try a sample receipt' }))
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith({ pathname: '/bill-check', params: { sample: '1' } })
  })

  it('connects from the wallet pill with its existing selector', async () => {
    const screen = await renderWithProviders(<PayScreen />)
    const button = screen.getByRole('button', { name: 'Connect wallet' })
    expect(button.props.testID).toBe('connect-with-seeker')
    await fireEvent.press(button)
    expect(wallet.connect).toHaveBeenCalledOnce()
  })

  it('requests camera access and hands gallery photos to the check route', async () => {
    const uri = 'file:///receipt.jpg'
    mocks.requestPermission.mockResolvedValue({ granted: true })
    mocks.choosePhoto.mockResolvedValue({ canceled: false, assets: [{ uri }] })
    const screen = await renderWithProviders(<PayScreen />)
    await fireEvent.press(screen.getByRole('button', { name: 'Snap a bill' }))
    expect(mocks.requestPermission).toHaveBeenCalledOnce()
    expect(mocks.push).toHaveBeenLastCalledWith('/bill-camera')
    await fireEvent.press(screen.getByRole('button', { name: 'Bill from a photo' }))
    expect(mocks.push).toHaveBeenLastCalledWith('/bill-check')
    expect(selectedBillPhoto()).toBe(uri)
  })

  it('hides the three receipt entries when Snap a bill is disabled', async () => {
    flags.snapBill = false
    const screen = await renderWithProviders(<PayScreen />)
    for (const name of ['Snap a bill', 'Bill from a photo', 'Try a sample receipt']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('shows the last wallet check as the hero figure with its credit and one card per token', async () => {
    const saved: Spendable = {
      amount: 38.12,
      currency: 'eur',
      cluster: 'devnet',
      tokens: 2,
      updatedAt: '2026-12-09T10:00:00.000Z',
      buckets: [
        { symbol: 'tSKR', amount: 30 },
        { symbol: 'tBONK', amount: 8.12 },
      ],
    }
    await AsyncStorage.setItem(WIDGET_KEY, JSON.stringify(saved))
    const screen = await renderWithProviders(<PayScreen />)
    expect(await screen.findByLabelText('38.12 EUR')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Price data by CoinGecko' })).toBeTruthy()
    expect(screen.getByLabelText('tSKR: 30.00 EUR')).toBeTruthy()
    expect(screen.getByLabelText('tBONK: 8.12 EUR')).toBeTruthy()
    for (const name of ['Try a demo bill', 'Try a lookalike request']) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    await AsyncStorage.removeItem(WIDGET_KEY)
  })
})
