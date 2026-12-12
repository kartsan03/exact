import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { describe, expect, it, vi } from 'vitest'
import { toError } from '../lib/http.ts'
import { EXPIRED, sendSigned } from '../lib/pay.ts'

const rpc = { sendRawTransaction: vi.fn() }
vi.mock('../lib/rpc.ts', () => ({ connection: () => rpc }))

function signedTx() {
  const kp = Keypair.generate()
  const ix = SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: kp.publicKey, lamports: 1 })
  const msg = new TransactionMessage({ payerKey: kp.publicKey, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions: [ix] }).compileToV0Message()
  const tx = new VersionedTransaction(msg)
  tx.sign([kp])
  return Buffer.from(tx.serialize()).toString('base64')
}

describe('sendSigned', () => {
  it('returns the signature when the chain takes the transaction', async () => {
    rpc.sendRawTransaction.mockResolvedValueOnce('sig1')
    await expect(sendSigned({ tx: signedTx(), cluster: 'mainnet' })).resolves.toEqual({ signature: 'sig1' })
  })

  it('says the approval took too long when preflight no longer knows the blockhash', async () => {
    // web3.js SendTransactionError text, as the devnet RPC returned it after a slow wallet approval (2026-12-12).
    rpc.sendRawTransaction.mockRejectedValueOnce(
      new Error('Simulation failed. \nMessage: Transaction simulation failed: Blockhash not found. \nLogs: \n[]. \nCatch the `SendTransactionError` and call `getLogs()` on it for full details.'),
    )
    const error = await sendSigned({ tx: signedTx(), cluster: 'mainnet' }).catch((e) => e)
    expect(error.message).toBe(EXPIRED)
    expect(toError(error)).toEqual({ status: 400, payload: { error: EXPIRED, code: 'bad_request' } })
  })

  it('passes every other send error through unchanged', async () => {
    rpc.sendRawTransaction.mockRejectedValueOnce(new Error('Simulation failed. \nMessage: Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.'))
    await expect(sendSigned({ tx: signedTx(), cluster: 'mainnet' })).rejects.toThrow('found no record of a prior credit')
  })
})
