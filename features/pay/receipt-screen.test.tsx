import { beforeEach, describe, expect, it, vi } from 'vitest'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, within } from '@testing-library/react-native'
import { Share } from 'react-native'
import { renderWithProviders } from '@/test/test-utils'
import { savePending, saveReceipt, PaymentRecord } from '@/lib/receipts'
import type { Verification } from '@/lib/api-types'
import confirmed from '@/test/fixtures/verify_confirmed.json'
import { ReceiptScreen } from './receipt-screen'
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react')
  return {
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  }
})
const record: PaymentRecord = {
  id: 'ref',
  kind: 'pay',
  link: 'solana:bill',
  cluster: 'devnet',
  decimals: 6,
  fiat: 3.88,
  currency: 'eur',
  spend: { amount: '562.362377', raw: '562362377', symbol: 'tSKR' },
  onchain: true,
  createdAt: '2026-12-05T17:08:34.144Z',
}
beforeEach(async () => {
  await AsyncStorage.clear()
})
describe('Receipt', () => {
  it('shows the saved Seeker badge on the verified receipt', async () => {
    await saveReceipt({ ...record, seeker: true }, confirmed.response as Verification)
    const screen = await renderWithProviders(<ReceiptScreen id="ref" />)
    expect(await screen.findByText('Paid · verified on chain')).toBeTruthy()
    expect(within(screen.getByTestId('receipt-slip')).getByText('Genesis Token holder')).toBeTruthy()
  })
  it('uses the verified raw amount, actual built spend and nearby attribution', async () => {
    await saveReceipt(record, {
      ...confirmed.response,
      payeeReceivedRaw: '4210000',
      chain: { slot: 12345, payeeBeforeRaw: '210000', payeeAfterRaw: '4420000' },
    } as Verification)
    const screen = await renderWithProviders(<ReceiptScreen id="ref" />)
    expect(await screen.findByText('The payee received 4.21 USDC')).toBeTruthy()
    expect(screen.queryByText('562.362377 tSKR')).toBeNull()
    expect(screen.queryByText(/payeeBeforeRaw/)).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Chain proof details' }))
    expect(screen.getByText('562.362377 tSKR')).toBeTruthy()
    expect(screen.getByText('Paid with')).toBeTruthy()
    expect(screen.getByText('Payee received')).toBeTruthy()
    expect(screen.getByText('Network fee')).toBeTruthy()
    expect(screen.getByText(/2026-12-05 17:08:34.144 UTC/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'On-chain data provided by GeckoTerminal' })).toBeTruthy()
    expect(screen.getByText(/"slot": 12345/)).toBeTruthy()
    expect(screen.getByText(/"payeeBeforeRaw": "210000"/)).toBeTruthy()
    expect(screen.getByText(/"payeeAfterRaw": "4420000"/)).toBeTruthy()
    expect(screen.queryByText('The payee received exactly 4.20 USDC')).toBeNull()
    expect(screen.queryByText('Genesis Token holder')).toBeNull()
  })
  it('shares the verified amount and transaction from an older receipt', async () => {
    const share = vi.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined })
    await saveReceipt(record, confirmed.response as Verification)
    const screen = await renderWithProviders(<ReceiptScreen id="ref" />)
    expect(await screen.findByText('The payee received exactly 4.20 USDC')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Share Receipt' }))
    expect(share).toHaveBeenCalledExactlyOnceWith({
      message: `Paid · verified on chain\n4.20 USDC · Devnet test\n${confirmed.response.explorer}`,
    })
    await fireEvent.press(screen.getByRole('button', { name: 'Chain proof details' }))
    expect(screen.getByText(/"expectedRaw": "4200000"/)).toBeTruthy()
    expect(screen.queryByText(/"slot"/)).toBeNull()
    share.mockRestore()
  })
  it('shows no paid amount or receipt slip before confirmation', async () => {
    await savePending(record)
    const screen = await renderWithProviders(<ReceiptScreen id="ref" />)
    expect(await screen.findByText('Receipt not found on this phone.')).toBeTruthy()
    expect(screen.queryByTestId('receipt-slip')).toBeNull()
    expect(screen.queryByText('Paid · verified on chain')).toBeNull()
    expect(screen.queryByText(/4.20 USDC|562.362377 tSKR/)).toBeNull()
  })
})
