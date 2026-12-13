// Build, send and verify a payment.
// Mainnet: one transaction the payer signs once. If the payer spends the bill's own token it is a plain
// transferChecked; otherwise a Jupiter exact-out swap whose output goes straight into the payee's token
// account, so the payee receives exactly the bill amount. Devnet: the test desk (devnet.ts).
import {
  AddressLookupTableAccount,
  PACKET_DATA_SIZE,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
} from '@solana/web3.js'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { onchainToken } from './cg.ts'
import { buildDevnetPayment, devnetConfig, systemNoop, withReferences } from './devnet.ts'
import { guardMint } from './guard.ts'
import type { Cluster } from './env.ts'
import { quoteExactOut, swapInstructions, type Ix, type SwapInstructions } from './jup.ts'
import { mintRisks } from './mint-risks.ts'
import { connection, mintFacts } from './rpc.ts'
import { parseTransferRequest, toRaw } from './solanapay.ts'
import { KNOWN } from './tokens.ts'

export type Built = { cluster: Cluster; tx: string; reference: string[]; payRaw: string; lastValidBlockHeight: number; how: string; simulated?: boolean }

export async function buildPayment(p: { link: string; payer: string; payMint: string; cluster: Cluster }): Promise<Built> {
  const req = parseTransferRequest(p.link)
  if (!req.amount) throw new Error('no amount in the payment link')
  if (!req.splToken) throw new Error('SOL-denominated bills are not supported yet; ask for a USDC link')
  if (req.reference.length === 0) throw new Error('the payment link has no reference, so the payment could not be verified')
  const facts = await mintFacts(p.cluster, req.splToken)
  if (!facts) throw new Error('the requested token does not exist on this cluster')
  const stop = mintRisks(facts, 'bill').find((r) => r.level === 'stop')
  if (stop) throw new Error(stop.text)
  const billRaw = toRaw(req.amount, facts.decimals)

  if (p.cluster === 'devnet') {
    const r = await buildDevnetPayment({ payer: p.payer, payMint: p.payMint, billMint: req.splToken, billRaw, recipient: req.recipient, reference: req.reference })
    return { cluster: 'devnet', tx: r.tx, reference: req.reference, payRaw: r.payRaw, lastValidBlockHeight: r.lastValidBlockHeight, how: r.quotedFrom }
  }

  // The same checks the app shows before its Pay button, enforced here too: a request for a token that is not the
  // listed coin it claims to be, or paying with a token CoinGecko does not list, never gets a transaction.
  const billGuard = await guardMint(req.splToken)
  if (billGuard.status === 'lookalike' || billGuard.status === 'unlisted') throw new Error(billGuard.message)
  if (p.payMint !== req.splToken && (await guardMint(p.payMint)).status !== 'listed') {
    throw new Error('This token is not a coin CoinGecko lists for its contract, so Exact does not pay with it.')
  }

  const conn = connection('mainnet')
  const payer = new PublicKey(p.payer)
  const recipient = new PublicKey(req.recipient)
  const billMint = new PublicKey(req.splToken)
  const tokenProgram = new PublicKey(facts.programId)
  const payeeAta = getAssociatedTokenAddressSync(billMint, recipient, true, tokenProgram)
  const direct = p.payMint === req.splToken
  for (const maxAccounts of direct ? [undefined] : [undefined, 40, 30]) {
    const quote = direct ? null : await quoteExactOut(p.payMint, req.splToken, billRaw, undefined, maxAccounts)
    if (!direct && !quote) {
      if (maxAccounts === undefined) throw new Error('no route delivers this exact amount right now')
      continue
    }

    const swap = quote ? await swapInstructions(quote, p.payer, payeeAta.toBase58()) : undefined
    const alts = swap ? await loadAlts(conn, swap.addressLookupTableAddresses) : []
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed')
    const packed = packMainnetTx({ payer, recipient, billMint, tokenProgram, billRaw, billDecimals: facts.decimals, reference: req.reference, swap, alts, blockhash })
    if (!packed) continue

    const payRaw = quote ? BigInt(quote.inAmount) : billRaw
    const simulated = await simulateMainnet(conn, packed.tx, p.payMint, payer, payRaw)
    return {
      cluster: 'mainnet',
      tx: Buffer.from(packed.wire).toString('base64'),
      reference: req.reference,
      payRaw: payRaw.toString(),
      lastValidBlockHeight,
      how: direct ? 'transfer' : 'jupiter-exact-out',
      simulated,
    }
  }
  throw new Error("This token's route is too large for one transaction right now. Try another token.")
}

type MainnetTxParams = {
  payer: PublicKey
  recipient: PublicKey
  billMint: PublicKey
  tokenProgram: PublicKey
  billRaw: bigint
  billDecimals: number
  reference: string[]
  swap?: SwapInstructions
  alts: AddressLookupTableAccount[]
  blockhash: string
}

export function assembleMainnetTx(p: MainnetTxParams): VersionedTransaction {
  const { payer, recipient, billMint, tokenProgram, swap: si } = p
  const payeeAta = getAssociatedTokenAddressSync(billMint, recipient, true, tokenProgram)
  const ixs = [createAssociatedTokenAccountIdempotentInstruction(payer, payeeAta, recipient, billMint, tokenProgram)]
  if (si) {
    ixs.unshift(...si.computeBudgetInstructions.map(toIx))
    ixs.push(...si.setupInstructions.map(toIx))
    if (si.tokenLedgerInstruction) ixs.push(toIx(si.tokenLedgerInstruction))
    ixs.push(toIx(si.swapInstruction))
    if (si.cleanupInstruction) ixs.push(toIx(si.cleanupInstruction))
    ixs.push(...(si.otherInstructions ?? []).map(toIx), systemNoop(payer, p.reference))
  } else {
    const source = getAssociatedTokenAddressSync(billMint, payer, true, tokenProgram)
    const ix = createTransferCheckedInstruction(source, billMint, payeeAta, payer, p.billRaw, p.billDecimals, [], tokenProgram)
    ixs.push(withReferences(ix, p.reference))
  }
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: p.blockhash, instructions: ixs }).compileToV0Message(p.alts)
  return new VersionedTransaction(msg)
}

function packMainnetTx(p: MainnetTxParams): { tx: VersionedTransaction; wire: Uint8Array } | null {
  let tx
  try {
    tx = assembleMainnetTx(p)
  } catch (e) {
    if (e instanceof Error && /^(Max static account keys length exceeded|Max lookup table index exceeded|Account index overflow encountered during compilation)$/.test(e.message)) return null
    throw e
  }
  try {
    const wire = tx.serialize()
    return wire.length <= PACKET_DATA_SIZE ? { tx, wire } : null
  } catch (e) {
    // web3.js serializes v0 messages into a fixed-size buffer.
    if (e instanceof RangeError && (e.message === 'encoding overruns Uint8Array' || ('code' in e && e.code === 'ERR_OUT_OF_RANGE'))) return null
    throw e
  }
}

const JUPITER_SWAP_PROGRAM = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'

const WSOL = 'So11111111111111111111111111111111111111112'

// What the payer holds of the token they chose (lamports for SOL), read when a simulation fails: swap programs
// report an empty or short source account with their own error codes, so the balance itself decides the message.
async function heldRaw(conn: Connection, owner: PublicKey, mint: string): Promise<bigint> {
  if (mint === WSOL) return BigInt(await conn.getBalance(owner, 'confirmed'))
  const r = await conn.getTokenAccountsByOwner(owner, { mint: new PublicKey(mint) }, 'confirmed')
  return r.value.reduce((sum, a) => sum + a.account.data.readBigUInt64LE(64), 0n)
}

async function simulateMainnet(conn: Connection, tx: VersionedTransaction, payMint: string, payer: PublicKey, payRaw: bigint): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let result
  try {
    result = await Promise.race([
      conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 6_000) }),
    ])
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
  if (!result) return false

  const { err, logs } = result.value
  if (err === null) return true

  let message = 'The payment would fail on chain right now. Nothing was sent.'
  const failure = typeof err === 'object' && 'InstructionError' in err ? err.InstructionError : null
  const [ixIndex, reason] = Array.isArray(failure) ? failure : []
  const programIndex = tx.message.compiledInstructions[ixIndex]?.programIdIndex
  const jupiterSlippage = reason?.Custom === 6001 && tx.message.staticAccountKeys[programIndex]?.toBase58() === JUPITER_SWAP_PROGRAM
  if (err === 'AccountNotFound' || err === 'InsufficientFundsForFee' || err === 'InvalidAccountForFee') {
    message = 'This wallet has no SOL on mainnet for the network fee.'
  } else if (jupiterSlippage || logs?.some((line) => /SlippageToleranceExceeded|slippage tolerance exceeded/i.test(line))) {
    message = 'The price moved while preparing. Try again.'
  } else if (logs?.some((line) => /insufficient funds/i.test(line)) || (await heldRaw(conn, payer, payMint).catch(() => payRaw)) < payRaw) {
    const symbol = KNOWN[payMint]?.symbol ?? (await onchainToken(payMint).catch(() => null))?.symbol.trim()
    message = `Not enough ${symbol || 'of this token'} in this wallet for this payment.`
  }
  throw Object.assign(new Error(message), { detail: logs?.slice(0, 20) ?? [] })
}

function toIx(ix: Ix): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(ix.data, 'base64'),
  })
}

async function loadAlts(conn: Connection, addrs: string[]): Promise<AddressLookupTableAccount[]> {
  const out: AddressLookupTableAccount[] = []
  for (const a of addrs) {
    const r = await conn.getAddressLookupTable(new PublicKey(a))
    if (r.value) out.push(r.value)
  }
  return out
}

// The wallet signed (MWA signTransactions); we submit. On devnet the desk must already be the fee payer.
export async function sendSigned(p: { tx: string; cluster: Cluster }): Promise<{ signature: string }> {
  const tx = VersionedTransaction.deserialize(Buffer.from(p.tx, 'base64'))
  if (p.cluster === 'devnet') {
    const c = devnetConfig()
    const feePayer = tx.message.staticAccountKeys[0]?.toBase58()
    if (!c || feePayer !== c.desk) throw new Error('not a test-desk transaction')
  }
  const conn = connection(p.cluster)
  try {
    const signature = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3, skipPreflight: false })
    return { signature }
  } catch (e) {
    // The blockhash lives about 150 blocks (roughly 36 s on devnet, about a minute on mainnet) from the build. A slow
    // approval outlives it, preflight refuses the transaction, and nothing reaches the chain: say that plainly.
    if (/blockhash ?not ?found/i.test(e instanceof Error ? e.message : String(e))) throw new Error(EXPIRED)
    throw e
  }
}

export const EXPIRED = 'Approval took too long. Nothing was sent. Try again.'

export type Verification = {
  status: 'confirmed' | 'pending' | 'short' | 'failed'
  signature: string | null
  payeeReceivedRaw: string | null
  expectedRaw: string
  explorer: string | null
  checkedAt: string
  chain?: { slot: number; payeeBeforeRaw: string; payeeAfterRaw: string }
}

// Find the payment by its reference and check what the payee's token account actually received.
export async function verifyPayment(p: { link: string; cluster: Cluster }): Promise<Verification> {
  const req = parseTransferRequest(p.link)
  if (!req.splToken || !req.amount || req.reference.length === 0) throw new Error('need a token, an amount and a reference to verify')
  const facts = await mintFacts(p.cluster, req.splToken)
  if (!facts) throw new Error('unknown token on this cluster')
  const expected = toRaw(req.amount, facts.decimals)
  const conn = connection(p.cluster)
  const sigs = await conn.getSignaturesForAddress(new PublicKey(req.reference[0]), { limit: 10 }, 'confirmed')
  const checkedAt = new Date().toISOString()
  let awaitingDetails = sigs.length === 0
  for (const s of sigs) {
    if (s.err) continue
    const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
    // A signature can be visible before the RPC has indexed its balance changes.
    if (!tx?.meta) {
      awaitingDetails = true
      continue
    }
    if (tx.meta.err) continue
    const pre = tx.meta.preTokenBalances ?? []
    const post = tx.meta.postTokenBalances ?? []
    const amt = (arr: typeof pre) =>
      arr.filter((b) => b.mint === req.splToken && b.owner === req.recipient).reduce((n, b) => n + BigInt(b.uiTokenAmount.amount), 0n)
    const before = amt(pre)
    const after = amt(post)
    const delta = after - before
    const explorer = `https://explorer.solana.com/tx/${s.signature}${p.cluster === 'devnet' ? '?cluster=devnet' : ''}`
    return {
      status: delta >= expected ? 'confirmed' : 'short',
      signature: s.signature,
      payeeReceivedRaw: delta.toString(),
      expectedRaw: expected.toString(),
      explorer,
      checkedAt,
      chain: { slot: tx.slot, payeeBeforeRaw: before.toString(), payeeAfterRaw: after.toString() },
    }
  }
  if (awaitingDetails) return { status: 'pending', signature: null, payeeReceivedRaw: null, expectedRaw: expected.toString(), explorer: null, checkedAt }
  return { status: 'failed', signature: sigs[0].signature, payeeReceivedRaw: null, expectedRaw: expected.toString(), explorer: null, checkedAt }
}
