// One real mainnet payment through a deployed Exact API, from a throwaway wallet funded with a few dollars of SOL:
// (prep) swap a little SOL to SKR in the throwaway wallet -> a fresh Solana Pay request for <amount> USDC to a second
// throwaway wallet -> analyze -> build (pay with SKR) -> sign (what the wallet app does) -> send -> verify the payee's
// exact USDC. Keys live outside the repo. Writes the evidence as JSON.
// Usage: tsx scripts/mainnet-proof.ts <api base url> <secrets dir> <evidence dir> [amount USDC, default 1.00] [--go]
// Without --go it stops after build (the server simulates the payment on mainnet) and spends nothing.
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, VersionedTransaction } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import bs58 from 'bs58'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const [baseArg, dir, outDir, amountArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const go = process.argv.includes('--go')
if (!baseArg || !dir || !outDir) throw new Error('usage: mainnet-proof.ts <api base> <secrets dir> <evidence dir> [amount] [--go]')
const base = baseArg.replace(/\/$/, '')
const amount = amountArg ?? '1.00'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const SOL = 'So11111111111111111111111111111111111111112'
const JUP = 'https://lite-api.jup.ag/swap/v1'
const conn = new Connection(process.env.MAINNET_RPC ?? 'https://api.mainnet-beta.solana.com', 'confirmed')
const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), api: base, amount }
const save = () => {
  mkdirSync(outDir, { recursive: true })
  writeFileSync(`${outDir}/mainnet_proof.json`, JSON.stringify(evidence, null, 2))
}

function load(name: string): Keypair {
  const p = `${dir}/${name}.json`
  if (existsSync(p)) return Keypair.fromSecretKey(bs58.decode(JSON.parse(readFileSync(p, 'utf8')).secret))
  const k = Keypair.generate()
  writeFileSync(p, JSON.stringify({ pubkey: k.publicKey.toBase58(), secret: bs58.encode(k.secretKey) }), { mode: 0o600 })
  return k
}
async function call(path: string, body?: unknown) {
  const res = await fetch(`${base}/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: res.status, json: (await res.json()) as any }
}
async function tokenRaw(owner: PublicKey, mint: string): Promise<bigint> {
  const r = await conn.getTokenAccountsByOwner(owner, { mint: new PublicKey(mint) })
  let sum = 0n
  for (const a of r.value) sum += a.account.data.readBigUInt64LE(64)
  return sum
}

const payer = load('mainnet_payer')
const payee = load('mainnet_payee')
const sol = await conn.getBalance(payer.publicKey)
let skr = await tokenRaw(payer.publicKey, SKR)
console.log(`payer ${payer.publicKey.toBase58()}  SOL ${sol / LAMPORTS_PER_SOL}  SKR raw ${skr}`)
console.log(`payee ${payee.publicKey.toBase58()}`)
evidence.payer = payer.publicKey.toBase58()
evidence.payee = payee.publicKey.toBase58()
if (sol < 0.01 * LAMPORTS_PER_SOL) {
  console.log('payer needs SOL first (about 3 USD); nothing done')
  process.exit(2)
}

// Prep: enough SKR for the bill plus 30% headroom, bought with SOL (not part of the proof).
const need = await (await fetch(`${JUP}/quote?${new URLSearchParams({ inputMint: SKR, outputMint: USDC, amount: String(Math.round(Number(amount) * 1e6)), swapMode: 'ExactOut', slippageBps: '100' })}`)).json()
const skrNeeded = (BigInt(need.inAmount) * 13n) / 10n
if (skr < (BigInt(need.inAmount) * 105n) / 100n) {
  const q = await (await fetch(`${JUP}/quote?${new URLSearchParams({ inputMint: SOL, outputMint: SKR, amount: String(skrNeeded - skr), swapMode: 'ExactOut', slippageBps: '100' })}`)).json()
  console.log(`prep: buy ${skrNeeded - skr} raw SKR for ${Number(q.inAmount) / LAMPORTS_PER_SOL} SOL`)
  if (!go) {
    console.log('dry run: stopping before any spend (pass --go)')
    process.exit(0)
  }
  const sw = await (await fetch(`${JUP}/swap`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quoteResponse: q, userPublicKey: payer.publicKey.toBase58(), wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 100_000, priorityLevel: 'medium' } } }) })).json()
  const tx = VersionedTransaction.deserialize(Buffer.from(sw.swapTransaction, 'base64'))
  tx.sign([payer])
  const sig = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 })
  await conn.confirmTransaction(sig, 'confirmed')
  skr = await tokenRaw(payer.publicKey, SKR)
  evidence.prepSwap = sig
  console.log(`prep swap ${sig}  SKR raw now ${skr}`)
  save()
}

// The proof: a fresh Solana Pay request, paid with SKR through the API, verified by the payee's USDC delta.
const reference = Keypair.generate().publicKey.toBase58()
const link = `solana:${payee.publicKey.toBase58()}?amount=${amount}&spl-token=${USDC}&reference=${reference}&label=Exact&message=Mainnet%20proof`
evidence.link = link
const a = await call('analyze', { link, wallet: payer.publicKey.toBase58(), fiat: 'eur', cluster: 'mainnet' })
const opt = a.json.options?.find((o: any) => o.mint === SKR)
console.log(`analyze ${a.status} guard=${a.json.guard?.status} SKR option=${opt?.status} pay=${opt?.payAmount} extra=${opt?.extraVsBillPct}%`)
evidence.analyze = { guard: a.json.guard, skr: opt, billRisks: a.json.billRisks }
save()
if (opt?.status !== 'ok') {
  console.log('SKR option not ok: stopping')
  process.exit(1)
}
const payeeAta = getAssociatedTokenAddressSync(new PublicKey(USDC), payee.publicKey, true)
const before = await tokenRaw(payee.publicKey, USDC)
const b = await call('build', { link, payer: payer.publicKey.toBase58(), payMint: SKR, cluster: 'mainnet' })
console.log(`build ${b.status} how=${b.json.how} payRaw=${b.json.payRaw} simulated=${b.json.simulated} ${b.json.error ?? ''}`)
evidence.build = { status: b.status, how: b.json.how, payRaw: b.json.payRaw, simulated: b.json.simulated, error: b.json.error }
save()
if (b.status !== 200 || b.json.simulated !== true) process.exit(1)
if (!go) {
  console.log('dry run: built and simulated on mainnet; stopping before signing (pass --go)')
  process.exit(0)
}
const tx = VersionedTransaction.deserialize(Buffer.from(b.json.tx, 'base64'))
tx.sign([payer]) // what the wallet app does on approval
const sent = await call('send', { tx: Buffer.from(tx.serialize()).toString('base64'), cluster: 'mainnet' })
console.log(`send ${sent.status} ${sent.json.signature ?? sent.json.error}`)
evidence.send = sent.json
save()
let v: any = null
for (let i = 0; i < 30; i++) {
  v = (await call('verify', { link, cluster: 'mainnet' })).json
  if (v.status === 'confirmed') break
  await new Promise((r) => setTimeout(r, 2000))
}
const after = await tokenRaw(payee.publicKey, USDC)
evidence.verify = v
evidence.independentRead = { payeeAta: payeeAta.toBase58(), before: before.toString(), after: after.toString(), delta: (after - before).toString() }
evidence.finishedAt = new Date().toISOString()
save()
console.log(`verify ${v.status} received=${v.payeeReceivedRaw} expected=${v.expectedRaw} independent delta=${after - before} ${v.explorer ?? ''}`)
process.exit(v.status === 'confirmed' && v.payeeReceivedRaw === v.expectedRaw && after - before === BigInt(v.expectedRaw) ? 0 : 1)
