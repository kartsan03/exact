import { useRef, useState } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { copy, shareLabel } from '@/constants/copy'
import { charge } from '@/lib/api'
import type { Bill } from '@/lib/api-types'
import { useMode } from '@/lib/mode'
import { savePending } from '@/lib/receipts'
import { billRecord } from './bill'
import { splitAmounts } from './split-amounts'

type CreatedBill = { bill: Bill } | { bills: Bill[]; amount: string; currency: string }

export function useBillCreation() {
  const { mode, ready } = useMode()
  const { account, chain, connect } = useSeekerWallet()
  const [result, setResult] = useState<CreatedBill>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const needsWallet = mode === 'mainnet' && !account

  async function create(amount: string, currency: string, people: number) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError(undefined)
    try {
      if (needsWallet) throw new Error(copy.receivingWallet)
      if (chain !== `solana:${mode}`) throw new Error('Choose Devnet test or Mainnet from Proof first.')
      const input = {
        currency,
        cluster: mode,
        ...(mode === 'mainnet' && account ? { recipient: account.address } : {}),
      }
      if (people >= 2) {
        const amounts = splitAmounts(amount, people)
        const bills = await Promise.all(
          amounts.map((share, i) => charge({ ...input, amount: share, label: shareLabel(i + 1, people) })),
        )
        await Promise.all(bills.map((bill) => savePending(billRecord(bill))))
        setResult({ bills, amount: Number(amount).toFixed(2), currency })
      } else {
        const bill = await charge({ ...input, amount })
        await savePending(billRecord(bill))
        setResult({ bill })
      }
    } catch (e) {
      setError(e)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return {
    result,
    busy,
    error,
    ready,
    needsWallet,
    create,
    reset: () => setResult(undefined),
    connect: () => {
      setError(undefined)
      void connect().catch(setError)
    },
  }
}
