import { fireEvent } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StyleSheet } from 'react-native'
import { copy } from '@/constants/copy'
import { palettes, theme } from '@/constants/theme'
import * as api from '@/lib/api'
import type { BillScan, Verification } from '@/lib/api-types'
import { billPhotoBase64 } from '@/lib/bill-photo'
import { listPending } from '@/lib/receipts'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import bill from '@/test/fixtures/charge_devnet_eur.json'
import pending from '@/test/fixtures/verify_pending.json'
import sample from '@/test/fixtures/scan_sample.json'
import { CheckScreen } from './check-screen'

const environment = vi.hoisted(() => ({ mode: 'devnet' as 'devnet' | 'mainnet' }))
vi.mock('@/lib/mode', () => ({ useMode: () => ({ mode: environment.mode, ready: true }) }))
vi.mock('@/lib/currency', () => ({ currencies: ['usd', 'eur', 'gbp'], localCurrency: () => 'usd' }))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ ...createSeekerWalletMock({ account: null }), chain: `solana:${environment.mode}` }),
}))
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react')
  return {
    useRouter: () => ({}),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  }
})
vi.mock('expo-image', async () => ({ Image: (await import('react-native')).Image }))
vi.mock('expo-keep-awake', () => ({ useKeepAwake: vi.fn() }))
vi.mock('react-native-qrcode-svg', () => ({ default: () => null }))
vi.mock('@/lib/notify', () => ({ prepareNotifications: vi.fn(async () => {}), notifyPaid: vi.fn(async () => {}) }))
vi.mock('@/lib/bill-photo', () => ({ billPhotoBase64: vi.fn(async () => 'encoded-photo') }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  scanBill: vi.fn(),
  charge: vi.fn(),
  verify: vi.fn(),
}))

const scanned: BillScan = { ...sample, source: 'total-line' }
const check = () => renderWithProviders(<CheckScreen uri="file:///bill.jpg" />)

beforeEach(async () => {
  await AsyncStorage.clear()
  vi.resetAllMocks()
  environment.mode = 'devnet'
  vi.mocked(api.scanBill).mockResolvedValue(scanned)
  vi.mocked(api.verify).mockResolvedValue(pending.response as Verification)
  vi.mocked(api.charge).mockImplementation(async ({ amount, currency, cluster, label }) => ({
    ...bill.response,
    fiat: amount,
    currency,
    cluster,
    reference: label ?? 'bill',
    link: `${bill.response.link}&label=${encodeURIComponent(label ?? 'Bill')}`,
  }))
})

describe('Check a bill', () => {
  it('shows the photo and reading status while the server reads it', async () => {
    vi.mocked(api.scanBill).mockImplementation(() => new Promise(() => {}))
    const screen = await check()
    expect(screen.getByLabelText('Bill photo')).toBeTruthy()
    expect(screen.getByText('Reading the bill…')).toBeTruthy()
    expect(billPhotoBase64).toHaveBeenCalledWith('file:///bill.jpg')
    expect(api.scanBill).toHaveBeenCalledWith({ image: 'encoded-photo', currency: 'usd' })
  })

  it('shows the OCR total line in Geist Mono and uses the scanned currency', async () => {
    const screen = await check()
    const line = await screen.findByText(copy.sampleTotalLine)
    expect(StyleSheet.flatten(line.props.style)).toMatchObject({
      fontFamily: theme.fonts.mono,
      color: palettes.light.ink,
    })
    expect(screen.getByText('We read')).toBeTruthy()
    expect(screen.getByRole('button', { name: copy.sampleTotal })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Charge 17.40 EUR' })).toBeTruthy()
    expect(screen.getByText('The photo is read on the Exact server and is not stored.')).toBeTruthy()
  })

  it('warns when the total is the largest amount and falls back to the phone currency', async () => {
    vi.mocked(api.scanBill).mockResolvedValue({ ...scanned, currency: null, source: 'largest', line: 'Subtotal 17.40' })
    const screen = await check()
    expect(await screen.findByText('Subtotal 17.40')).toBeTruthy()
    expect(screen.getByText('No line said total. This is the largest amount on the bill: check it.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Charge 17.40 USD' })).toBeTruthy()
  })

  it('opens the keypad when the server finds no amount', async () => {
    vi.mocked(api.scanBill).mockResolvedValue({
      ...scanned,
      currency: null,
      total: null,
      source: null,
      line: null,
      candidates: [],
    })
    const screen = await check()
    expect(await screen.findByText('Could not find an amount on this photo. Type it in.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Charge 0 USD' }).props.accessibilityState.disabled).toBe(true)
    await fireEvent.press(screen.getByRole('button', { name: '5' }))
    expect(screen.getByRole('button', { name: 'Charge 5 USD' }).props.accessibilityState.disabled).toBe(false)
  })

  it('sets the amount when an OCR candidate chip is tapped', async () => {
    const screen = await check()
    await fireEvent.press(await screen.findByRole('button', { name: '7.00 EUR' }))
    expect(screen.getByRole('button', { name: 'Charge 7.00 EUR' })).toBeTruthy()
  })

  it('edits the amount with the Charge keypad and changes the currency', async () => {
    const screen = await check()
    await fireEvent.press(await screen.findByRole('button', { name: copy.sampleTotal }))
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }))
    await fireEvent.press(screen.getByRole('button', { name: '5' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Currency: EUR' }))
    await fireEvent.press(screen.getByRole('button', { name: 'GBP' }))
    expect(screen.getByRole('button', { name: 'Charge 17.45 GBP' })).toBeTruthy()
  })

  it('creates a single charge and shows the existing bill screen for one person', async () => {
    const screen = await check()
    await fireEvent.press(await screen.findByRole('button', { name: 'Charge 17.40 EUR' }))
    expect(await screen.findByText('Show this QR to the payer')).toBeTruthy()
    expect(api.charge).toHaveBeenCalledExactlyOnceWith({ amount: '17.40', currency: 'eur', cluster: 'devnet' })
  })

  it('creates two labelled charges of 8.70 EUR from 17.40 EUR and shows both shares', async () => {
    const screen = await check()
    await fireEvent.press(await screen.findByRole('button', { name: copy.morePeople }))
    await fireEvent.press(screen.getByRole('button', { name: copy.splitTwo }))
    expect(await screen.findByRole('button', { name: copy.shareOneOfTwo })).toBeTruthy()
    expect(screen.getByRole('button', { name: copy.shareTwoOfTwo })).toBeTruthy()
    expect(screen.getByText(/^8\.70 EUR = .+ each$/)).toBeTruthy()
    for (const label of [copy.shareOneOfTwo, copy.shareTwoOfTwo])
      expect(api.charge).toHaveBeenCalledWith({ amount: '8.70', currency: 'eur', cluster: 'devnet', label })
    expect(api.charge).toHaveBeenCalledTimes(2)
    expect(await listPending()).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Price data by CoinGecko' })).toBeTruthy()
    expect(screen.queryByText(copy.paid)).toBeNull()
  })

  it('shows the existing mainnet receiving wallet message and blocks creation while disconnected', async () => {
    environment.mode = 'mainnet'
    const screen = await check()
    expect(await screen.findByText('Connect the wallet that should receive the payment.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Connect wallet' })).toBeTruthy()
    const submit = screen.getByRole('button', { name: 'Charge 17.40 EUR' })
    expect(submit.props.accessibilityState.disabled).toBe(true)
    await fireEvent.press(submit)
    expect(api.charge).not.toHaveBeenCalled()
  })

  it('offers retry and manual entry after a rejected scan', async () => {
    vi.mocked(api.scanBill).mockRejectedValue(new api.ApiError(400, 'bad_request', 'bad file'))
    const screen = await check()
    expect((await screen.findByRole('alert')).props.children).toBe(
      'The server could not open this photo. Try a clear photo of the bill.',
    )
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Type it in instead' }))
    expect(screen.getByRole('button', { name: '1' })).toBeTruthy()
    expect(api.scanBill).toHaveBeenCalledTimes(2)
  })
})
