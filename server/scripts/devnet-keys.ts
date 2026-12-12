// One-time: create the devnet test desk + demo merchant keys (devnet only) outside the repo, then airdrop.
import { Connection, Keypair, LAMPORTS_PER_SOL } from '@solana/web3.js'
import bs58 from 'bs58'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const dir = process.argv[2]
if (!dir) throw new Error('usage: devnet-keys.ts <secrets dir>')
function load(name: string): Keypair {
  const p = `${dir}/${name}.json`
  if (existsSync(p)) return Keypair.fromSecretKey(bs58.decode(JSON.parse(readFileSync(p, 'utf8')).secret))
  const k = Keypair.generate()
  writeFileSync(p, JSON.stringify({ pubkey: k.publicKey.toBase58(), secret: bs58.encode(k.secretKey) }), { mode: 0o600 })
  return k
}
const desk = load('devnet_desk')
const merchant = load('devnet_merchant')
console.log('desk', desk.publicKey.toBase58(), 'merchant', merchant.publicKey.toBase58())
const conn = new Connection('https://api.devnet.solana.com', 'confirmed')
const bal = await conn.getBalance(desk.publicKey)
console.log('desk balance SOL', bal / LAMPORTS_PER_SOL)
if (bal < 0.5 * LAMPORTS_PER_SOL) {
  try {
    const sig = await conn.requestAirdrop(desk.publicKey, 2 * LAMPORTS_PER_SOL)
    await conn.confirmTransaction(sig, 'confirmed')
    console.log('airdrop ok', sig, (await conn.getBalance(desk.publicKey)) / LAMPORTS_PER_SOL)
  } catch (e) {
    console.log('airdrop failed:', String(e).slice(0, 200))
  }
}
