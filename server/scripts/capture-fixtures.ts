// Saves real responses of every endpoint (a fresh devnet test wallet pays the demo bill) as JSON fixtures.
// Usage: tsx scripts/capture-fixtures.ts <base url> <out dir>
import { Keypair, VersionedTransaction } from '@solana/web3.js'
import { mkdirSync, writeFileSync } from 'node:fs'

const [base = 'http://localhost:8787', out = 'fixtures'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
async function call(name: string, path: string, body?: unknown) {
  const res = await fetch(`${base}/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json()
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ request: { path, body: body ?? null }, status: res.status, response: json }, null, 2))
  console.log(name, res.status)
  return json as any
}
await call('health', 'health')
const sd = await call('samples_devnet', 'samples?cluster=devnet')
await call('samples_mainnet', 'samples?cluster=mainnet')
const cafe = sd.samples.find((x: any) => x.id === 'cafe')
const fake = sd.samples.find((x: any) => x.id === 'lookalike')
const mainLink = cafe.link.replace(/spl-token=[^&]+/, 'spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
await call('analyze_mainnet_example', 'analyze', { link: mainLink, fiat: 'eur', cluster: 'mainnet' })
await call('analyze_lookalike', 'analyze', { link: fake.link, cluster: 'mainnet' })
await call('analyze_devnet_no_wallet', 'analyze', { link: cafe.link, fiat: 'eur', cluster: 'devnet' })
await call('analyze_bad_link', 'analyze', { link: 'hello there', cluster: 'mainnet' })
const w = Keypair.generate()
await call('analyze_devnet_empty_wallet', 'analyze', { link: cafe.link, wallet: w.publicKey.toBase58(), fiat: 'eur', cluster: 'devnet' })
await call('faucet', 'faucet', { wallet: w.publicKey.toBase58() })
const a = await call('analyze_devnet_wallet', 'analyze', { link: cafe.link, wallet: w.publicKey.toBase58(), fiat: 'eur', cluster: 'devnet' })
const skr = a.options.find((o: any) => o.symbol === 'tSKR')
await call('verify_pending', 'verify', { link: cafe.link, cluster: 'devnet' })
const b = await call('build_devnet_tskr', 'build', { link: cafe.link, payer: w.publicKey.toBase58(), payMint: skr.mint, cluster: 'devnet' })
const tx = VersionedTransaction.deserialize(Buffer.from(b.tx, 'base64'))
tx.sign([w])
await call('send', 'send', { tx: Buffer.from(tx.serialize()).toString('base64'), cluster: 'devnet' })
for (let i = 0; i < 20; i++) {
  const v = await call('verify_confirmed', 'verify', { link: cafe.link, cluster: 'devnet' })
  if (v.status === 'confirmed') break
  await new Promise((r) => setTimeout(r, 1500))
}
await call('charge_devnet_eur', 'charge', { amount: '12.50', currency: 'eur', cluster: 'devnet' })
await call('charge_mainnet_usd', 'charge', { amount: '3', currency: 'usd', cluster: 'mainnet', recipient: 'n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh' })
