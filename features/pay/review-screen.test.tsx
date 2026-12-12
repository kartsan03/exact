import { StyleSheet } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, waitFor, within } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { renderWithProviders, createSeekerWalletMock } from '@/test/test-utils'
import { ReviewScreen } from './review-screen'
import * as api from '@/lib/api'
import type { Analysis } from '@/lib/api-types'
import example from '@/test/fixtures/analyze_devnet_no_wallet.json'
import lookalike from '@/test/fixtures/analyze_lookalike.json'
import empty from '@/test/fixtures/analyze_devnet_empty_wallet.json'
import funded from '@/test/fixtures/analyze_devnet_wallet.json'
import faucet from '@/test/fixtures/faucet.json'
import sgtNone from '@/test/fixtures/sgt_none.json'
import sgtHolder from '@/test/fixtures/sgt_holder.json'
import built from '@/test/fixtures/build_devnet_tskr.json'
import confirmed from '@/test/fixtures/verify_confirmed.json'
import type { Built, Verification } from '@/lib/api-types'
import { listReceipts } from '@/lib/receipts'
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))
vi.mock('@/lib/mode', () => ({ useMode: () => ({ mode: 'devnet', ready: true, setMode: vi.fn() }) }))
vi.mock('@/lib/currency', () => ({ localCurrency: () => 'eur' }))
vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  analyze: vi.fn(),
  faucet: vi.fn(),
  sgt: vi.fn(),
  build: vi.fn(),
  send: vi.fn(),
  verify: vi.fn(),
}))
beforeEach(async () => {
  await AsyncStorage.clear()
  wallet.current = createSeekerWalletMock({ account: null })
  vi.mocked(api.analyze).mockResolvedValue(example.response as Analysis)
  vi.mocked(api.faucet).mockResolvedValue(faucet.response)
  vi.mocked(api.sgt).mockResolvedValue(sgtNone.response)
  vi.mocked(api.build).mockResolvedValue(built.response as Built)
  vi.mocked(api.send).mockResolvedValue({ signature: 'sent' })
  vi.mocked(api.verify).mockResolvedValue(confirmed.response as Verification)
})
describe('Review', () => {
  it.each(['holder', 'non-holder', 'error', 'checking'])(
    'pays normally with an SGT check in state %s and stores only a known holder',
    async (state) => {
      wallet.current = createSeekerWalletMock()
      vi.mocked(api.analyze).mockResolvedValue(funded.response as Analysis)
      if (state === 'holder') vi.mocked(api.sgt).mockResolvedValue(sgtHolder.response)
      if (state === 'error') vi.mocked(api.sgt).mockRejectedValue(new Error('Solana RPC is slow.'))
      if (state === 'checking') vi.mocked(api.sgt).mockImplementation(() => new Promise(() => {}))
      const screen = await renderWithProviders(<ReviewScreen link={funded.request.body.link} />)
      await fireEvent.press(await screen.findByRole('button', { name: 'tSKR' }))
      if (state !== 'checking')
        await waitFor(() =>
          expect(screen.queryClient.getQueryState(['sgt', wallet.current!.account!.address])?.status).toBe(
            state === 'error' ? 'error' : 'success',
          ),
        )
      await fireEvent.press(screen.getByRole('button', { name: 'Pay 4.20 USDC with tSKR' }))
      await waitFor(async () => {
        const receipts = await listReceipts()
        expect(receipts).toHaveLength(1)
        expect(receipts[0].seeker).toBe(state === 'holder' ? true : undefined)
      })
    },
  )
  it('renders ranked options in server order and marks the first payable option Best', async () => {
    const screen = await renderWithProviders(<ReviewScreen link={example.request.body.link} />)
    expect(await screen.findByText('Best')).toBeTruthy()
    const rows = within(screen.getByTestId('ranked-options')).getAllByRole('button')
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual(example.response.options.map((o) => o.symbol))
    expect(screen.getByText('Example holdings, not yours. Connect a wallet to see yours.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Connect wallet' })).toBeTruthy()
  })
  it('opens the exact values for the selected route from the collapsed disclosure', async () => {
    wallet.current = createSeekerWalletMock()
    vi.mocked(api.analyze).mockResolvedValue(funded.response as Analysis)
    const screen = await renderWithProviders(<ReviewScreen link={funded.request.body.link} />)
    await fireEvent.press(await screen.findByRole('button', { name: 'tSKR' }))
    const payButton = screen.getByRole('button', { name: 'Pay 4.20 USDC with tSKR' })
    const resolvedStyle =
      typeof payButton.props.style === 'function' ? payButton.props.style({ pressed: false }) : payButton.props.style
    const flatStyle = StyleSheet.flatten(resolvedStyle)
    expect(flatStyle.flexDirection).toBe('row')
    expect(typeof flatStyle.backgroundColor).toBe('string')
    expect(within(payButton).getByText(/with tSKR/)).toBeTruthy()
    const detail = () => screen.getByRole('button', { name: 'Math & route details' })
    const option = funded.response.options.find((o) => o.symbol === 'tSKR')!
    expect(detail().props.accessibilityState.expanded).toBe(false)
    expect(screen.queryByText(/Exact quote/)).toBeNull()
    await fireEvent.press(detail())
    expect(detail().props.accessibilityState.expanded).toBe(true)
    expect(screen.getByText(`Exact quote · ${option.payAmount} tSKR`)).toBeTruthy()
    expect(screen.getByText(/USD price/)).toBeTruthy()
    expect(screen.getByText(/Slippage limit/)).toBeTruthy()
    expect(screen.getByText(/Paying token mint/)).toBeTruthy()
    expect(screen.getByText(/Spendable Now/)).toBeTruthy()
  })
  it('renders the lookalike stop message and real contract with no pay button', async () => {
    vi.mocked(api.analyze).mockResolvedValue(lookalike.response as Analysis)
    const screen = await renderWithProviders(
      <ReviewScreen link={lookalike.request.body.link} sampleCluster="mainnet" />,
    )
    expect(await screen.findByText(lookalike.response.guard.message)).toBeTruthy()
    expect(screen.getByText('Real contract: EPjF…Dt1v')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Pay / })).toBeNull()
    expect(screen.queryByTestId('ranked-options')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Math & route details' })).toBeNull()
    expect(api.analyze).toHaveBeenCalledWith(expect.objectContaining({ cluster: 'mainnet' }))
  })
  it('stops a bill whose token takes a fee on every transfer, with the reason and no pay button', async () => {
    const text = 'Every transfer of this token pays a 1.5% fee, so the payee would not receive the exact amount.'
    vi.mocked(api.analyze).mockResolvedValue({
      ...(example.response as Analysis),
      billRisks: [{ level: 'stop', code: 'transfer_fee', text }],
      best: null,
    })
    const screen = await renderWithProviders(<ReviewScreen link={example.request.body.link} />)
    expect(await screen.findByText(text)).toBeTruthy()
    expect(screen.getByText('Check the token before paying')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Pay / })).toBeNull()
  })
  it('names caution-level issuer settings of the bill token and of a token used to pay', async () => {
    const delegate = 'The issuer can move this token out of any account at any time.'
    const hook = "Every transfer of this token also runs the issuer's own program."
    const response = example.response as Analysis
    vi.mocked(api.analyze).mockResolvedValue({
      ...response,
      billRisks: [{ level: 'caution', code: 'permanent_delegate', text: delegate }],
      options: response.options.map((o, i) =>
        i === 0 ? { ...o, risks: [{ level: 'caution', code: 'transfer_hook', text: hook }] } : o,
      ),
    })
    const screen = await renderWithProviders(<ReviewScreen link={example.request.body.link} />)
    expect(await screen.findByText(delegate)).toBeTruthy()
    expect(screen.getByText(hook)).toBeTruthy()
    expect(screen.getByText('Best')).toBeTruthy()
  })
  it('funds an empty devnet wallet, re-analyzes and lets the payer select tSKR', async () => {
    wallet.current = createSeekerWalletMock()
    vi.mocked(api.analyze)
      .mockResolvedValueOnce(empty.response as Analysis)
      .mockResolvedValue(funded.response as Analysis)
    const screen = await renderWithProviders(<ReviewScreen link={example.request.body.link} />)
    await fireEvent.press(await screen.findByRole('button', { name: 'Get test tokens' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'tSKR' }))
    expect(await screen.findByRole('button', { name: 'Pay 4.20 USDC with tSKR' })).toBeTruthy()
    expect(api.faucet).toHaveBeenCalledWith(wallet.current.account!.address)
  })
})
