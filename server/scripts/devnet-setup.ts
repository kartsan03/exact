// One-time devnet setup: test twins of mainnet tokens (desk = mint authority) + the desk's test-USDC float.
// Writes lib/devnet-mints.ts (public addresses only). Usage: tsx scripts/devnet-setup.ts <secrets dir>
import { Connection, Keypair } from '@solana/web3.js'
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from '@solana/spl-token'
import bs58 from 'bs58'
import { readFileSync, writeFileSync } from 'node:fs'
import { BONK, JUP, SKR, USDC } from '../lib/tokens.ts'

const dir = process.argv[2]
const key = (n: string) => Keypair.fromSecretKey(bs58.decode(JSON.parse(readFileSync(`${dir}/${n}.json`, 'utf8')).secret))
const desk = key('devnet_desk')
const merchant = key('devnet_merchant')
const conn = new Connection('https://api.devnet.solana.com', 'confirmed')
const plan = [
  { symbol: 'tUSDC', mainnetMint: USDC, decimals: 6, starter: '15' },
  { symbol: 'tSKR', mainnetMint: SKR, decimals: 6, starter: '5000' },
  { symbol: 'tBONK', mainnetMint: BONK, decimals: 5, starter: '3000000' },
  { symbol: 'tJUP', mainnetMint: JUP, decimals: 6, starter: '60' },
]
const tokens = []
for (const t of plan) {
  const mint = await createMint(conn, desk, desk.publicKey, null, t.decimals)
  console.log(t.symbol, mint.toBase58())
  tokens.push({ symbol: t.symbol, devnetMint: mint.toBase58(), mainnetMint: t.mainnetMint, decimals: t.decimals, starter: t.starter })
}
const usdc = tokens[0]
const ata = await getOrCreateAssociatedTokenAccount(conn, desk, new (await import('@solana/web3.js')).PublicKey(usdc.devnetMint), desk.publicKey)
await mintTo(conn, desk, ata.mint, ata.address, desk, 100_000n * 10n ** 6n)
console.log('desk tUSDC float minted', ata.address.toBase58())
writeFileSync(new URL('../lib/devnet-mints.ts', import.meta.url), `// Public devnet addresses of the test desk, the demo merchant and the test tokens (scripts/devnet-setup.ts, ${new Date().toISOString().slice(0, 10)}).
import type { DevnetConfig } from './devnet.ts'

export const DEVNET: DevnetConfig = ${JSON.stringify({ desk: desk.publicKey.toBase58(), merchant: merchant.publicKey.toBase58(), tokens }, null, 2)}
`)
console.log('balance left SOL', (await conn.getBalance(desk.publicKey)) / 1e9)
