// Devnet test desk: lets anyone (a judge with an empty test wallet) run the whole payment for real on
// devnet. The desk mints test twins of mainnet tokens, hands out a starter bundle, pays network fees,
// and settles a test payment atomically at the live MAINNET exact-out quote:
//   payer -> desk : test token (amount from the live mainnet quote)
//   desk  -> payee: exact test USDC
// Both legs are in one transaction; the desk co-signs, the payer signs once in their wallet.
import {
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from '@solana/web3.js'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token'
import bs58 from 'bs58'
import { DEVNET } from './devnet-mints.ts'
import { env } from './env.ts'
import { quoteExactOut } from './jup.ts'
import { CapError, take } from './limits.ts'
import { connection } from './rpc.ts'
import { toRaw } from './solanapay.ts'

export type DevnetToken = { symbol: string; devnetMint: string; mainnetMint: string; decimals: number; starter: string }
export type DevnetConfig = { desk: string; merchant: string; tokens: DevnetToken[] }

let cfg: DevnetConfig | null | undefined
export function devnetConfig(): DevnetConfig | null {
  if (cfg !== undefined) return cfg
  const c = process.env.DEVNET_CONFIG ? (JSON.parse(process.env.DEVNET_CONFIG) as DevnetConfig) : DEVNET
  cfg = c.tokens?.length ? c : null
  return cfg
}
export function setDevnetConfigForTests(c: DevnetConfig | null) {
  cfg = c
}

export function twinOf(devnetMint: string): DevnetToken | null {
  return devnetConfig()?.tokens.find((t) => t.devnetMint === devnetMint) ?? null
}
export function testUsdc(): DevnetToken | null {
  return devnetConfig()?.tokens.find((t) => t.symbol === 'tUSDC') ?? null
}

function desk(): Keypair {
  const s = env.deskSecret()
  if (!s) throw new Error('devnet desk is not configured')
  return Keypair.fromSecretKey(bs58.decode(s))
}

export async function devnetHoldings(wallet: string) {
  const c = devnetConfig()
  if (!c) return []
  const conn = connection('devnet')
  const owner = new PublicKey(wallet)
  const res = await conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID })
  const out = []
  for (const t of c.tokens) {
    const acc = res.value.find((a) => a.account.data.parsed?.info?.mint === t.devnetMint)
    const ui = Number(acc?.account.data.parsed?.info?.tokenAmount?.uiAmountString ?? 0)
    if (ui > 0) out.push({ mint: t.devnetMint, pricedAs: t.mainnetMint, symbol: t.symbol, name: `Devnet test ${t.symbol.slice(1)}`, decimals: t.decimals, balance: ui, priceUsd: null as number | null, reserveUsd: null as number | null })
  }
  return out
}

// Starter bundle: the desk opens the payer's test-token accounts and mints the starter amounts.
// No signature from the payer is needed.
export async function faucet(wallet: string, ip: string): Promise<{ signature: string; tokens: { symbol: string; amount: string }[] }> {
  const c = devnetConfig()
  if (!c) throw new Error('devnet test tokens are not set up')
  if (!take(`faucet:w:${wallet}`, env.faucetPerWalletPerDay(), 86_400_000)) throw new CapError('test tokens for this wallet today')
  if (!take(`faucet:ip:${ip}`, env.faucetPerWalletPerDay() * 3, 86_400_000)) throw new CapError('test tokens from this network today')
  if (!take('faucet:all', env.faucetPerDay(), 86_400_000)) throw new CapError('test tokens today')
  const d = desk()
  const owner = new PublicKey(wallet)
  const ixs: TransactionInstruction[] = []
  for (const t of c.tokens) {
    const mint = new PublicKey(t.devnetMint)
    const ata = getAssociatedTokenAddressSync(mint, owner, true)
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(d.publicKey, ata, owner, mint))
    ixs.push(createMintToInstruction(mint, ata, d.publicKey, toRaw(t.starter, t.decimals)))
  }
  const conn = connection('devnet')
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed')
  const msg = new TransactionMessage({ payerKey: d.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message()
  const tx = new VersionedTransaction(msg)
  tx.sign([d])
  const signature = await conn.sendTransaction(tx, { maxRetries: 3 })
  await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
  return { signature, tokens: c.tokens.map((t) => ({ symbol: t.symbol, amount: t.starter })) }
}

// One atomic devnet payment, priced at the live mainnet quote. Returns a transaction the desk has
// already signed (as fee payer and for its own leg); the payer adds their signature in the wallet.
export async function buildDevnetPayment(p: {
  payer: string
  payMint: string // devnet test mint the payer spends
  billMint: string // devnet test USDC
  billRaw: bigint
  recipient: string
  reference: string[]
}): Promise<{ tx: string; payRaw: string; lastValidBlockHeight: number; quotedFrom: string }> {
  const c = devnetConfig()
  if (!c) throw new Error('devnet test tokens are not set up')
  const usdc = testUsdc()
  if (!usdc || p.billMint !== usdc.devnetMint) throw new Error('devnet bills must be in test USDC')
  const payTok = twinOf(p.payMint)
  if (!payTok) throw new Error('not a devnet test token')
  const d = desk()
  const payer = new PublicKey(p.payer)
  const recipient = new PublicKey(p.recipient)
  const billMint = new PublicKey(usdc.devnetMint)
  const payeeAta = getAssociatedTokenAddressSync(billMint, recipient, true)
  const ixs: TransactionInstruction[] = []
  let payRaw = p.billRaw
  let quotedFrom = 'direct'
  ixs.push(createAssociatedTokenAccountIdempotentInstruction(d.publicKey, payeeAta, recipient, billMint))
  if (payTok.devnetMint === usdc.devnetMint) {
    const pay = createTransferCheckedInstruction(getAssociatedTokenAddressSync(billMint, payer, true), billMint, payeeAta, payer, p.billRaw, usdc.decimals)
    withReferences(pay, p.reference)
    ixs.push(pay)
  } else {
    const q = await quoteExactOut(payTok.mainnetMint, usdc.mainnetMint, p.billRaw)
    if (!q) throw new Error(`no live mainnet route for ${payTok.symbol.slice(1)} right now`)
    payRaw = BigInt(q.inAmount)
    quotedFrom = 'jupiter-mainnet-exact-out'
    const payMint = new PublicKey(payTok.devnetMint)
    const deskPayAta = getAssociatedTokenAddressSync(payMint, d.publicKey, true)
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(d.publicKey, deskPayAta, d.publicKey, payMint))
    ixs.push(createTransferCheckedInstruction(getAssociatedTokenAddressSync(payMint, payer, true), payMint, deskPayAta, payer, payRaw, payTok.decimals))
    const out = createTransferCheckedInstruction(getAssociatedTokenAddressSync(billMint, d.publicKey, true), billMint, payeeAta, d.publicKey, p.billRaw, usdc.decimals)
    withReferences(out, p.reference)
    ixs.push(out)
  }
  const conn = connection('devnet')
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed')
  const msg = new TransactionMessage({ payerKey: d.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message()
  const tx = new VersionedTransaction(msg)
  tx.sign([d])
  return { tx: Buffer.from(tx.serialize()).toString('base64'), payRaw: payRaw.toString(), lastValidBlockHeight, quotedFrom }
}

// Solana Pay: reference keys ride along as read-only, non-signer accounts on the transfer.
export function withReferences(ix: TransactionInstruction, refs: string[]) {
  for (const r of refs) ix.keys.push({ pubkey: new PublicKey(r), isSigner: false, isWritable: false })
  return ix
}

export function systemNoop(payer: PublicKey, refs: string[]): TransactionInstruction {
  // 0-lamport self transfer that carries reference keys (used where the paying instruction is a swap).
  return withReferences(SystemProgram.transfer({ fromPubkey: payer, toPubkey: payer, lamports: 0 }), refs)
}
