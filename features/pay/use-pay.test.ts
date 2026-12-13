import { describe, expect, it, vi } from 'vitest'
import { runPayment, PayState } from './use-pay'
import { Analysis, Built, Verification } from '@/lib/api-types'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { savePending, listPending, listReceipts, saveReceipt } from '@/lib/receipts'
import analysisFixture from '@/test/fixtures/analyze_devnet_wallet.json'
import builtFixture from '@/test/fixtures/build_devnet_tskr.json'
import confirmedFixture from '@/test/fixtures/verify_confirmed.json'
import pendingFixture from '@/test/fixtures/verify_pending.json'
import { Base64 } from 'js-base64'
import { copy } from '@/constants/copy'
import { ApiError } from '@/lib/api'
const analysis = analysisFixture.response as Analysis
const input = {
  link: analysisFixture.request.body.link,
  payer: analysisFixture.request.body.wallet,
  analysis,
  option: analysis.options.find((o) => o.symbol === 'tSKR')!,
}
function setup() {
  let now = 0
  const states: PayState[] = []
  const deps = {
    build: vi.fn(async () => builtFixture.response as Built),
    signTransactions: vi.fn(async (payloads: Uint8Array[]) => payloads),
    send: vi.fn(async () => ({ signature: 'sent' })),
    verify: vi.fn(async () => confirmedFixture.response as Verification),
    pending: vi.fn(async () => {}),
    receipt: vi.fn<typeof saveReceipt>(async (record, verification) => ({ ...record, verification })),
    sleep: vi.fn(async (ms: number) => {
      now += ms
    }),
    now: () => now,
  }
  return {
    deps,
    states,
    update: (state: PayState) => {
      states.push(state)
    },
  }
}
describe('payment state machine', () => {
  it('keeps the payment-time Seeker snapshot in pending storage and the confirmed receipt', async () => {
    const { deps, update } = setup()
    const receipt = await runPayment({ ...input, seeker: true }, deps, update)
    expect(deps.pending).toHaveBeenCalledWith(expect.objectContaining({ seeker: true }))
    expect(receipt?.seeker).toBe(true)
  })
  it('signs once, submits signed base64 and succeeds only after confirmed', async () => {
    const { deps, states, update } = setup()
    deps.signTransactions.mockResolvedValueOnce([new Uint8Array([1, 2, 3])])
    deps.verify
      .mockResolvedValueOnce(pendingFixture.response as Verification)
      .mockResolvedValueOnce(confirmedFixture.response as Verification)
    const receipt = await runPayment(input, deps, update)
    expect(states.map((s) => s.stage)).toEqual(['preparing', 'approving', 'sending', 'checking', 'confirmed'])
    expect(deps.signTransactions).toHaveBeenCalledExactlyOnceWith([Base64.toUint8Array(builtFixture.response.tx)])
    expect(deps.send).toHaveBeenCalledWith({ tx: 'AQID', cluster: 'devnet' })
    expect(deps.verify).toHaveBeenCalledTimes(2)
    expect(deps.sleep).toHaveBeenCalledWith(1500)
    expect(receipt?.verification.status).toBe('confirmed')
    expect(receipt?.spend?.amount).toBe('562.362377')
    expect(receipt?.verification.payeeReceivedRaw).toBe('4200000')
  })
  it('shows a declined signature without sending or storing a receipt', async () => {
    const { deps, states, update } = setup()
    deps.signTransactions.mockRejectedValueOnce({ code: 'request-declined', message: 'Declined' })
    expect(await runPayment(input, deps, update)).toBeNull()
    expect(states.at(-1)?.message).toBe(copy.declined)
    expect(deps.send).not.toHaveBeenCalled()
    expect(deps.receipt).not.toHaveBeenCalled()
    expect(deps.pending).not.toHaveBeenCalled()
  })
  it('uses the wallet error text for other wallet failures', async () => {
    const { deps, states, update } = setup()
    deps.signTransactions.mockRejectedValueOnce(new Error('Wallet unavailable'))
    await runPayment(input, deps, update)
    expect(states.at(-1)?.message).toBe('Wallet unavailable')
  })
  it('stops short payments without showing success', async () => {
    const { deps, states, update } = setup()
    deps.verify.mockResolvedValueOnce({ ...confirmedFixture.response, status: 'short' } as Verification)
    await runPayment(input, deps, update)
    expect(states.at(-1)?.message).toBe(copy.short)
    expect(deps.receipt).not.toHaveBeenCalled()
    expect(states.some((s) => s.stage === 'confirmed')).toBe(false)
  })
  it('times out at 90 seconds and leaves the submitted payment for Proof', async () => {
    const { deps, states, update } = setup()
    deps.verify.mockResolvedValue(pendingFixture.response as Verification)
    await runPayment(input, deps, update)
    expect(states.at(-1)).toMatchObject({ stage: 'error', message: copy.timeout, submitted: true })
    expect(deps.now()).toBe(90000)
    expect(deps.pending).toHaveBeenCalledOnce()
    expect(deps.receipt).not.toHaveBeenCalled()
  })
  it('sends the same signed payment again after no answer and still finds it by its reference', async () => {
    const { deps, states, update } = setup()
    const noAnswer = new ApiError(0, 'network', "Can't reach the server. Check your connection.")
    deps.send.mockRejectedValueOnce(noAnswer).mockRejectedValueOnce(noAnswer)
    const receipt = await runPayment(input, deps, update)
    expect(deps.send).toHaveBeenCalledTimes(2)
    expect(deps.send.mock.calls[1]).toEqual(deps.send.mock.calls[0])
    expect(deps.verify).toHaveBeenCalled()
    expect(receipt?.verification.status).toBe('confirmed')
    expect(states.at(-1)?.stage).toBe('confirmed')
  })
  it('stops at once when the server answers the send with an error', async () => {
    const { deps, states, update } = setup()
    deps.send.mockRejectedValueOnce(new ApiError(500, undefined, 'Transaction simulation failed'))
    expect(await runPayment(input, deps, update)).toBeNull()
    expect(deps.send).toHaveBeenCalledOnce()
    expect(deps.verify).not.toHaveBeenCalled()
    expect(states.at(-1)).toMatchObject({ stage: 'error', message: 'Transaction simulation failed', submitted: true })
  })
  it('never sends when the guard stops the request', async () => {
    const { deps, update } = setup()
    await runPayment(
      { ...input, analysis: { ...analysis, guard: { ...analysis.guard, status: 'lookalike' } } },
      deps,
      update,
    )
    expect(deps.build).not.toHaveBeenCalled()
  })
})

it('blocks a reopened share after timeout and after Proof recovers it, while allowing a different share', async () => {
  await AsyncStorage.clear()
  const first = setup()
  const storage = { pending: savePending, receipt: saveReceipt }
  first.deps.verify.mockResolvedValue(pendingFixture.response as Verification)
  await runPayment(input, { ...first.deps, ...storage }, first.update)
  const [record] = await listPending()
  expect(record.kind).toBe('pay')
  const reopened = setup()
  const payAgain = () => runPayment(input, { ...reopened.deps, ...storage }, reopened.update)
  await payAgain()
  expect(reopened.states.at(-1)).toMatchObject({ stage: 'error', submitted: true })
  expect(reopened.deps.signTransactions).not.toHaveBeenCalled()
  await saveReceipt(record, confirmedFixture.response as Verification)
  await payAgain()
  expect(reopened.deps.send).not.toHaveBeenCalled()
  expect(await listPending()).toEqual([])
  const reference = [input.payer]
  const other = {
    ...input,
    link: input.link.replace(record.id, input.payer),
    analysis: { ...analysis, request: { ...analysis.request, reference } },
  }
  reopened.deps.build.mockResolvedValueOnce({ ...builtFixture.response, reference } as Built)
  await savePending({ ...record, id: input.payer, kind: 'charge', link: other.link, spend: null })
  await runPayment(other, { ...reopened.deps, ...storage }, reopened.update)
  expect(reopened.deps.send).toHaveBeenCalledOnce()
  expect(await listReceipts()).toHaveLength(2)
  await AsyncStorage.clear()
})

it('only releases an expired first send, never a retry after a lost response', async () => {
  await AsyncStorage.clear()
  const expired = new ApiError(400, 'bad_request', 'Approval took too long. Nothing was sent. Try again.')
  const { deps, states, update } = setup()
  deps.send.mockRejectedValueOnce(expired)
  await runPayment(input, { ...deps, pending: savePending }, update)
  expect(states.at(-1)?.submitted).toBe(false)
  expect(await listPending()).toEqual([])
  deps.send.mockRejectedValueOnce(new ApiError(0, 'timeout', 'Timeout')).mockRejectedValueOnce(expired)
  deps.verify.mockResolvedValue(pendingFixture.response as Verification)
  await runPayment(input, { ...deps, pending: savePending }, update)
  expect(states.at(-1)?.submitted).toBe(true)
  expect(await listPending()).toHaveLength(1)
  await AsyncStorage.clear()
})

it('rejects a changed share reference before signing', async () => {
  const { deps, update } = setup()
  deps.build.mockResolvedValueOnce({ ...builtFixture.response, reference: [input.payer] } as Built)
  await runPayment(input, deps, update)
  expect(deps.signTransactions).not.toHaveBeenCalled()
})
