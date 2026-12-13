import { useCallback, useEffect, useRef, useState } from 'react'
import { Base64 } from 'js-base64'
import * as api from '@/lib/api'
import type { Analysis, Built, PayOption, Verification } from '@/lib/api-types'
import {
  checkUnpaid,
  clearExpiredPayment,
  ExistingPayment,
  PaymentRecord,
  savePending,
  saveReceipt,
} from '@/lib/receipts'
import { spent } from '@/lib/pay-amount'
import { copy } from '@/constants/copy'
import { flags } from '@/constants/flags'
import { formatError } from '@/utils/format-error'

export type PayStage = 'idle' | 'preparing' | 'approving' | 'sending' | 'checking' | 'confirmed' | 'error'
export type PayState = { stage: PayStage; message?: string; submitted?: boolean }
type Dependencies = {
  build: typeof api.build
  send: typeof api.send
  verify: typeof api.verify
  signTransactions: (payloads: Uint8Array[]) => Promise<Uint8Array[]>
  pending: (record: PaymentRecord) => Promise<void>
  receipt: typeof saveReceipt
  sleep: (ms: number) => Promise<void>
  now: () => number
}
export function walletError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  return ['request-declined', 'authorization-declined', 'cancelled'].includes(code) ||
    /declin|reject|cancel/i.test(formatError(error))
    ? copy.declined
    : formatError(error)
}
export async function runPayment(
  input: { link: string; payer: string; analysis: Analysis; option: PayOption; seeker?: boolean },
  deps: Dependencies,
  update: (state: PayState) => void,
) {
  let submitted = false
  let built: Built
  let verification: Verification
  try {
    if (
      !['listed', 'test'].includes(input.analysis.guard.status) ||
      !['ok', 'costly'].includes(input.option.status) ||
      !['USDC', 'tUSDC'].includes(input.analysis.request.symbol) ||
      (input.analysis.cluster === 'mainnet' && !flags.mainnet)
    )
      throw new Error('This token cannot be used for this bill.')
    const cluster = input.analysis.cluster
    update({ stage: 'preparing' })
    const id = input.analysis.request.reference[0]
    if (!id) throw new Error('This bill has no payment reference.')
    await checkUnpaid(id, cluster)
    built = await deps.build({ link: input.link, payer: input.payer, payMint: input.option.mint, cluster })
    if (built.cluster !== cluster) throw new Error('The payment network changed. Review the bill again.')
    if (built.reference[0] !== id) throw new Error('The bill reference changed. Review the bill again.')
    update({ stage: 'approving' })
    let signed: Uint8Array[]
    try {
      signed = await deps.signTransactions([Base64.toUint8Array(built.tx)])
    } catch (e) {
      throw new Error(walletError(e))
    }
    if (signed.length !== 1 || !signed[0]?.length)
      throw new Error('The wallet returned no signed payment. Nothing was sent.')
    const record: PaymentRecord = {
      id: built.reference[0],
      kind: 'pay',
      link: input.link,
      cluster,
      decimals: input.analysis.request.decimals,
      fiat: input.analysis.bill.fiat,
      currency: input.analysis.bill.currency,
      onchain:
        input.analysis.holdings.source === 'wallet' || input.analysis.options.some((o) => o.mark.source === 'pool'),
      ...(input.seeker ? { seeker: true } : {}),
      spend: spent(input.analysis, input.option, built),
      networkFeeSol: input.analysis.fees.networkSol,
      createdAt: new Date(deps.now()).toISOString(),
    }
    await deps.pending(record)
    submitted = true
    update({ stage: 'sending', submitted })
    const tx = Base64.fromUint8Array(signed[0])
    try {
      await deps.send({ tx, cluster })
    } catch (error) {
      // Only a definitive first-attempt preflight rejection can release this reference.
      if (
        error instanceof api.ApiError &&
        error.status === 400 &&
        error.message === 'Approval took too long. Nothing was sent. Try again.'
      ) {
        await clearExpiredPayment(record)
        submitted = false
        throw error
      }
      if (!(error instanceof api.ApiError) || error.status !== 0) throw error
      // No answer (network or timeout): the payment may or may not have reached the chain. Send the same signed
      // transaction once more (the chain never runs one signature twice), then look it up by its reference either way.
      await deps.send({ tx, cluster }).catch(() => undefined)
    }
    update({ stage: 'checking', submitted })
    const deadline = deps.now() + 90_000
    while (deps.now() < deadline) {
      try {
        verification = await deps.verify({ link: input.link, cluster }, Math.min(15_000, deadline - deps.now()))
      } catch (error) {
        if (!(error instanceof api.ApiError) || ![0, 429].includes(error.status)) throw error
        await deps.sleep(Math.min(1500, Math.max(0, deadline - deps.now())))
        continue
      }
      if (deps.now() >= deadline) break
      if (verification.status === 'short') throw new Error(copy.short)
      if (verification.status === 'failed') throw new Error('The payment failed on chain. Check it from Proof.')
      if (verification.status === 'confirmed') {
        const receipt = await deps.receipt(record, verification)
        update({ stage: 'confirmed', submitted })
        return receipt
      }
      await deps.sleep(Math.min(1500, Math.max(0, deadline - deps.now())))
    }
    throw new Error(copy.timeout)
  } catch (error) {
    update({ stage: 'error', message: formatError(error), submitted: submitted || error instanceof ExistingPayment })
    return null
  }
}
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
export function usePay(signTransactions: Dependencies['signTransactions']) {
  const [state, setState] = useState<PayState>({ stage: 'idle' })
  const active = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const pay = useCallback(
    async (input: Parameters<typeof runPayment>[0]) => {
      if (active.current) return null
      active.current = true
      const result = await runPayment(
        input,
        { ...api, signTransactions, pending: savePending, receipt: saveReceipt, sleep, now: Date.now },
        (next) => {
          if (mounted.current) setState(next)
        },
      )
      active.current = false
      return mounted.current ? result : null
    },
    [signTransactions],
  )
  return { state, pay }
}
