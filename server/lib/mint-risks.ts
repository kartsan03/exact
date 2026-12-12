// What a token's issuer settings mean for a payment, in plain words. Read from the mint account itself
// (Token-2022 extensions), not from any list. "stop": the payment cannot settle as asked; "caution": it can,
// but the person should know; "info": shown in the details only.
import type { MintFacts } from './rpc.ts'

export type MintRisk = { level: 'stop' | 'caution' | 'info'; code: string; text: string }

export function mintRisks(f: MintFacts | null, role: 'bill' | 'pay'): MintRisk[] {
  if (!f) return []
  const out: MintRisk[] = []
  if (f.nonTransferable) out.push({ level: 'stop', code: 'non_transferable', text: 'This token cannot be transferred at all.' })
  if (f.paused) out.push({ level: 'stop', code: 'paused', text: 'The issuer has paused all transfers of this token.' })
  if (f.transferFeeBps && f.transferFeeBps > 0) {
    const pct = `${(f.transferFeeBps / 100).toFixed(2).replace(/\.?0+$/, '')}%`
    out.push(
      role === 'bill'
        ? { level: 'stop', code: 'transfer_fee', text: `Every transfer of this token pays a ${pct} fee, so the payee would not receive the exact amount.` }
        : { level: 'caution', code: 'transfer_fee', text: `Every transfer of this token pays a ${pct} fee on top of the price.` },
    )
  }
  if (f.permanentDelegate) out.push({ level: 'caution', code: 'permanent_delegate', text: 'The issuer can move this token out of any account at any time.' })
  if (f.transferHookProgram) out.push({ level: 'caution', code: 'transfer_hook', text: "Every transfer of this token also runs the issuer's own program." })
  if (f.defaultFrozen) out.push({ level: 'caution', code: 'default_frozen', text: 'New accounts for this token start frozen until the issuer unfreezes them.' })
  if (f.scaledAmounts) out.push({ level: 'info', code: 'scaled_amounts', text: 'Wallets show this token scaled by the issuer, so shown balances are not the raw units.' })
  return out
}
