import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react-native'
import { Share, StyleSheet } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { BillScreen, ChargeScreen } from './charge-screen'
import { SplitScreen } from './split-screen'
import { QueryClientProvider } from '@tanstack/react-query'
import * as api from '@/lib/api'
import type { Bill, Verification } from '@/lib/api-types'
import bill from '@/test/fixtures/charge_devnet_eur.json'
import pending from '@/test/fixtures/verify_pending.json'
import confirmed from '@/test/fixtures/verify_confirmed.json'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { notifyPaid, prepareNotifications } from '@/lib/notify'
import { listPending, listReceipts, saveReceipt } from '@/lib/receipts'
import * as receipts from '@/lib/receipts'
import { flags } from '@/constants/flags'
import { create as createQr } from 'qrcode'
import { palettes } from '@/constants/theme'
const routing = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
const focus = vi.hoisted(() => ({ current: true }))
const environment = vi.hoisted(() => ({ mode: 'devnet' as 'devnet' | 'mainnet' }))
vi.mock('@/lib/notify', () => ({ prepareNotifications: vi.fn(async () => {}), notifyPaid: vi.fn(async () => {}) }))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ ...createSeekerWalletMock(), chain: `solana:${environment.mode}` }),
}))
vi.mock('@/lib/mode', () => ({ useMode: () => ({ mode: environment.mode, ready: true }) }))
vi.mock('@/lib/currency', () => ({ currencies: ['usd', 'eur'], localCurrency: () => 'eur' }))
vi.mock('expo-keep-awake', () => ({ useKeepAwake: vi.fn() }))
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react')
  return {
    useRouter: () => routing,
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffect(() => {
        if (focus.current) return effect()
      }, [effect, focus.current]),
  }
})
vi.mock('react-native-qrcode-svg', async () => {
  const { Text } = await import('react-native')
  return {
    default: (props: { value: string }) => (
      <Text {...props} testID="bill-qr">
        {props.value}
      </Text>
    ),
  }
})
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  charge: vi.fn(),
  verify: vi.fn(),
}))
beforeEach(async () => {
  await AsyncStorage.clear()
  vi.clearAllMocks()
  focus.current = true
  environment.mode = 'devnet'
  vi.mocked(api.charge).mockResolvedValue(bill.response as Bill)
  vi.mocked(api.verify).mockResolvedValue(pending.response as Verification)
})
afterEach(async () => {
  await cleanup()
  flags.onePhone = true
  flags.split = true
  vi.restoreAllMocks()
})

const shares: Bill[] = [1, 2].map((i) => ({
  ...bill.response,
  cluster: 'devnet',
  reference: `share-${i}`,
  link: `${bill.response.link}&share=${i}`,
  fiat: '1.00',
  usdc: '1.00',
}))
const shareConfirmation: Verification = {
  ...confirmed.response,
  status: 'confirmed',
  expectedRaw: '1000000',
  payeeReceivedRaw: '1000000',
}
describe('Split bill', () => {
  it('limits People to 1–6 and preserves Show QR for one person or a disabled split flag', async () => {
    const screen = await renderWithProviders(<ChargeScreen />)
    expect(screen.getByText('People: 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fewer people' }).props.accessibilityState.disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Show QR' })).toBeTruthy()
    for (let i = 0; i < 7; i++) await fireEvent.press(screen.getByRole('button', { name: 'More people' }))
    expect(screen.getByText('People: 6')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'More people' }).props.accessibilityState.disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Split into 6 shares' })).toBeTruthy()
    for (let i = 0; i < 7; i++) await fireEvent.press(screen.getByRole('button', { name: 'Fewer people' }))
    expect(screen.getByText('People: 1')).toBeTruthy()
    flags.split = false
    await screen.rerender(<ChargeScreen />)
    expect(screen.queryByRole('button', { name: 'More people' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Show QR' })).toBeTruthy()
  })
  it.each(['devnet', 'mainnet'] as const)('creates all labelled %s shares in parallel', async (cluster) => {
    environment.mode = cluster
    const resolvers: ((bill: Bill) => void)[] = []
    vi.mocked(api.charge).mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)))
    const screen = await renderWithProviders(<ChargeScreen />)
    for (const digit of ['1', '0', '.', '0', '0']) await fireEvent.press(screen.getByRole('button', { name: digit }))
    await fireEvent.press(screen.getByRole('button', { name: 'More people' }))
    await fireEvent.press(screen.getByRole('button', { name: 'More people' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Split into 3 shares' }))
    expect(api.charge).toHaveBeenCalledTimes(3)
    expect(await listPending()).toEqual([])
    for (let i = 0; i < 3; i++) {
      expect(api.charge).toHaveBeenNthCalledWith(i + 1, {
        amount: i === 0 ? '3.34' : '3.33',
        currency: 'eur',
        cluster,
        label: `Share ${i + 1} of 3`,
        ...(cluster === 'mainnet' ? { recipient: createSeekerWalletMock().account!.address } : {}),
      })
    }
    await act(async () => {
      resolvers.forEach((resolve, i) =>
        resolve({ ...shares[0], reference: `share-${i}`, link: `${bill.response.link}&share=${i}`, cluster }),
      )
    })
    expect(await screen.findByText('10.00 EUR')).toBeTruthy()
    expect(screen.getByText('Split into 3 shares')).toBeTruthy()
    expect(await listPending()).toHaveLength(3)
  })
  it('keeps the keypad and saves no partial split when one charge fails', async () => {
    vi.mocked(api.charge).mockResolvedValueOnce(shares[0]).mockRejectedValueOnce(new Error('Please try again.'))
    const screen = await renderWithProviders(<ChargeScreen />)
    await fireEvent.press(screen.getByRole('button', { name: '2' }))
    await fireEvent.press(screen.getByRole('button', { name: 'More people' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Split into 2 shares' }))
    expect((await screen.findByRole('alert')).props.children).toBe('Please try again.')
    expect(screen.getByText('2 EUR')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Split into 2 shares' }).props.accessibilityState.disabled).toBe(false)
    expect(screen.queryByText('Share 1 of 2')).toBeNull()
    expect(await listPending()).toEqual([])
    expect(api.verify).not.toHaveBeenCalled()
  })
  it('refuses sub-cent shares on the keypad before making any charge requests', async () => {
    const screen = await renderWithProviders(<ChargeScreen />)
    for (const digit of ['.', '0', '5']) await fireEvent.press(screen.getByRole('button', { name: digit }))
    for (let i = 0; i < 5; i++) await fireEvent.press(screen.getByRole('button', { name: 'More people' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Split into 6 shares' }))
    expect((await screen.findByRole('alert')).props.children).toBe('Each share needs at least one cent.')
    expect(api.charge).not.toHaveBeenCalled()
    expect(screen.getByText('0.05 EUR')).toBeTruthy()
  })
  it('shows 0, 1 and all 2 shares paid, saves and notifies once each, and refetches only unpaid shares on focus', async () => {
    const save = vi.spyOn(receipts, 'saveReceipt')
    const close = vi.fn()
    const tree = () => <SplitScreen bills={shares} amount="2.00" currency="eur" close={close} />
    const screen = await renderWithProviders(tree())
    await waitFor(() => expect(api.verify).toHaveBeenCalledTimes(2))
    expect(screen.getByText('0 of 2 paid')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Price data by CoinGecko' })).toBeTruthy()
    expect(screen.getAllByText('Waiting for payment…')).toHaveLength(2)
    expect(save).not.toHaveBeenCalled()
    expect(notifyPaid).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'New bill' })).toBeNull()
    vi.mocked(api.verify).mockImplementation(async ({ link }) =>
      link === shares[0].link ? shareConfirmation : (pending.response as Verification),
    )
    await act(async () => {
      await screen.queryClient.refetchQueries({ queryKey: ['bill-verification'] })
    })
    expect(await screen.findByText('1 of 2 paid')).toBeTruthy()
    await waitFor(() => expect(notifyPaid).toHaveBeenCalledExactlyOnceWith('1.00'))
    expect(StyleSheet.flatten(screen.getByText('Paid · verified on chain').props.style).color).toBe(
      palettes.light.accent,
    )
    expect(await listReceipts()).toHaveLength(1)
    focus.current = false
    await screen.rerender(<QueryClientProvider client={screen.queryClient}>{tree()}</QueryClientProvider>)
    const before = vi.mocked(api.verify).mock.calls.length
    await act(async () => {
      await screen.queryClient.refetchQueries({ queryKey: ['bill-verification'] })
    })
    expect(api.verify).toHaveBeenCalledTimes(before)
    vi.mocked(api.verify).mockResolvedValue(shareConfirmation)
    focus.current = true
    await screen.rerender(<QueryClientProvider client={screen.queryClient}>{tree()}</QueryClientProvider>)
    expect(await screen.findByText('All 2 shares paid')).toBeTruthy()
    await waitFor(() => expect(notifyPaid).toHaveBeenCalledTimes(2))
    expect(api.verify).toHaveBeenCalledTimes(before + 1)
    expect(vi.mocked(api.verify).mock.calls.at(-1)?.[0].link).toBe(shares[1].link)
    expect(save).toHaveBeenCalledTimes(2)
    const stored = await listReceipts()
    expect(stored.map((r) => r.id).sort()).toEqual(['share-1', 'share-2'])
    for (const receipt of stored)
      expect(receipt).toMatchObject({ kind: 'charge', decimals: 6, fiat: 1, currency: 'eur', networkFeeSol: 0 })
    await act(async () => {
      await screen.queryClient.refetchQueries({ queryKey: ['bill-verification'] })
    })
    expect(api.verify).toHaveBeenCalledTimes(before + 1)
    expect(save).toHaveBeenCalledTimes(2)
    expect(notifyPaid).toHaveBeenCalledTimes(2)
    await fireEvent.press(screen.getByRole('button', { name: 'New bill' }))
    expect(close).toHaveBeenCalledOnce()
  })
  it.each(['devnet', 'mainnet'] as const)('opens a share QR and the one-phone Review route on %s', async (cluster) => {
    const bills = shares.map((share) => ({ ...share, cluster }))
    const screen = await renderWithProviders(<SplitScreen bills={bills} amount="2.00" currency="eur" close={vi.fn()} />)
    expect(useKeepAwake).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('button', { name: /^Share 2 of 2/ }))
    expect(screen.getByTestId('bill-qr').props.value).toBe(bills[1].link)
    expect(useKeepAwake).toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('button', { name: 'Pay this on this phone' }))
    expect(routing.push).toHaveBeenCalledExactlyOnceWith({
      pathname: '/review',
      params: { link: bills[1].link, cluster },
    })
    const send = vi.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined })
    await fireEvent.press(screen.getByRole('button', { name: 'Send this share' }))
    expect(send).toHaveBeenCalledExactlyOnceWith({
      message: `Share 2 of 2 of our bill: ${bills[1].fiat} ${bills[1].currency.toUpperCase()} (${bills[1].usdc} USDC${cluster === 'devnet' ? ', devnet test' : ''}). Pay it with this Solana Pay link: ${bills[1].link}`,
    })
    await fireEvent.press(screen.getByRole('button', { name: 'All shares' }))
    expect(screen.queryByTestId('bill-qr')).toBeNull()
    expect(screen.getByRole('button', { name: /^Share 1 of 2/ })).toBeTruthy()
  })
  it('retries a failed receipt save without repeating a saved share or its notification', async () => {
    const save = vi.spyOn(receipts, 'saveReceipt').mockRejectedValueOnce(new Error('Receipt could not be saved.'))
    vi.mocked(api.verify).mockResolvedValue(shareConfirmation)
    const screen = await renderWithProviders(
      <SplitScreen bills={shares} amount="2.00" currency="eur" close={vi.fn()} />,
    )
    expect((await screen.findByRole('alert')).props.children).toBe('Receipt could not be saved.')
    await waitFor(() => expect(notifyPaid).toHaveBeenCalledOnce())
    expect(save).toHaveBeenCalledTimes(2)
    expect(await listReceipts()).toHaveLength(1)
    await fireEvent.press(screen.getByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(notifyPaid).toHaveBeenCalledTimes(2))
    expect(save).toHaveBeenCalledTimes(3)
    expect(await listReceipts()).toHaveLength(2)
    expect(api.verify).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it.each(['short', 'failed'] as const)('never counts a %s payment as paid', async (status) => {
    const save = vi.spyOn(receipts, 'saveReceipt')
    vi.mocked(api.verify).mockResolvedValue({ ...shareConfirmation, status })
    const screen = await renderWithProviders(
      <SplitScreen bills={shares} amount="2.00" currency="eur" close={vi.fn()} />,
    )
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('0 of 2 paid')).toBeTruthy()
    expect(screen.queryByText('Paid · verified on chain')).toBeNull()
    expect(save).not.toHaveBeenCalled()
    expect(notifyPaid).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'New bill' })).toBeNull()
  })
  it('hides the one-phone share action when its flag is off', async () => {
    flags.onePhone = false
    const screen = await renderWithProviders(
      <SplitScreen bills={shares} amount="2.00" currency="eur" close={vi.fn()} />,
    )
    await fireEvent.press(screen.getByRole('button', { name: /^Share 1 of 2/ }))
    expect(screen.getByTestId('bill-qr')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pay this on this phone' })).toBeNull()
  })
})
describe('Charge', () => {
  it.each(['devnet', 'mainnet'] as const)(
    'opens one-phone Review with the bill link and %s cluster',
    async (cluster) => {
      const screen = await renderWithProviders(<BillScreen bill={{ ...bill.response, cluster }} close={vi.fn()} />)
      await fireEvent.press(screen.getByRole('button', { name: 'Pay this on this phone' }))
      expect(routing.push).toHaveBeenCalledWith({ pathname: '/review', params: { link: bill.response.link, cluster } })
    },
  )
  it('hides the one-phone action when its flag is off', async () => {
    flags.onePhone = false
    const screen = await renderWithProviders(<BillScreen bill={bill.response as Bill} close={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Pay this on this phone' })).toBeNull()
  })
  it('checks on return to Charge, retains the payer receipt and notifies once after confirmation', async () => {
    const screen = await renderWithProviders(<BillScreen bill={bill.response as Bill} close={vi.fn()} />)
    await waitFor(() => expect(api.verify).toHaveBeenCalledOnce())
    expect(screen.queryByText('Paid · verified on chain')).toBeNull()
    expect(notifyPaid).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('button', { name: 'Pay this on this phone' }))
    const tree = () => <BillScreen bill={bill.response as Bill} close={vi.fn()} />
    // The bill stays mounted under Review and the payer's Receipt screen.
    focus.current = false
    const { QueryClientProvider } = await import('@tanstack/react-query')
    await screen.rerender(<QueryClientProvider client={screen.queryClient}>{tree()}</QueryClientProvider>)
    await saveReceipt(
      {
        id: bill.response.reference,
        kind: 'pay',
        link: bill.response.link,
        cluster: 'devnet',
        decimals: 6,
        fiat: Number(bill.response.fiat),
        currency: bill.response.currency,
        onchain: true,
        seeker: true,
        spend: { amount: '562.362377', raw: '562362377', symbol: 'tSKR' },
        createdAt: confirmed.response.checkedAt,
      },
      confirmed.response as Verification,
    )
    const callsBeforeReturn = vi.mocked(api.verify).mock.calls.length
    vi.mocked(api.verify).mockResolvedValue(confirmed.response as Verification)
    focus.current = true
    await screen.rerender(<QueryClientProvider client={screen.queryClient}>{tree()}</QueryClientProvider>)
    expect(await screen.findByText('Paid · verified on chain')).toBeTruthy()
    expect(vi.mocked(api.verify).mock.calls.length).toBeGreaterThan(callsBeforeReturn)
    expect(notifyPaid).toHaveBeenCalledExactlyOnceWith('4.20')
    expect(screen.queryByTestId('bill-qr')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pay this on this phone' })).toBeNull()
    expect(routing.replace).not.toHaveBeenCalled()
    const receipts = await listReceipts()
    expect(receipts).toHaveLength(1)
    expect(receipts[0]).toMatchObject({ kind: 'pay', seeker: true, spend: { symbol: 'tSKR' } })
    await fireEvent.press(screen.getByRole('button', { name: 'View receipt' }))
    expect(routing.push).toHaveBeenLastCalledWith({
      pathname: '/receipt/[id]',
      params: { id: bill.response.reference },
    })
    await act(async () => {
      await screen.queryClient.refetchQueries({ queryKey: ['bill-verification'] })
    })
    expect(notifyPaid).toHaveBeenCalledOnce()
  })
  it('creates a bill with no devnet recipient and renders its QR link and rate', async () => {
    const screen = await renderWithProviders(<ChargeScreen />)
    for (const digit of ['1', '2', '.', '5', '0']) await fireEvent.press(screen.getByRole('button', { name: digit }))
    expect(prepareNotifications).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('button', { name: 'Show QR' }))
    expect(await screen.findByTestId('bill-qr')).toBeTruthy()
    expect(screen.getByTestId('bill-qr').props.children).toBe(bill.response.link)
    const qr = screen.getByTestId('bill-qr').props
    expect(qr.color).toBe(palettes.light.qrInk)
    expect(qr.backgroundColor).toBe(palettes.light.qrPanel)
    expect(
      qr.quietZone / (qr.size / createQr(bill.response.link, { errorCorrectionLevel: 'M' }).modules.size),
    ).toBeCloseTo(4)
    expect(prepareNotifications).toHaveBeenCalledOnce()
    expect(api.charge).toHaveBeenCalledWith({ amount: '12.50', currency: 'eur', cluster: 'devnet' })
    expect(screen.getByText('12.50 EUR = 13.55 USDC')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Price data by CoinGecko' })).toBeTruthy()
    expect(screen.queryByText('Paid · verified on chain')).toBeNull()
  })
})
