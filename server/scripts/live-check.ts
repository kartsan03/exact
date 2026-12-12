// End-to-end check of a deployed (or local) API on devnet, with a fresh throwaway test wallet acting as the
// payer's wallet: health -> samples -> analyze (no wallet, mainnet data) -> lookalike stop -> test tokens ->
// analyze (devnet wallet) -> build (pay with tSKR) -> wallet signs -> send -> verify payee delta -> the server refuses
// to build for the lookalike -> a bill split in two, paid by two different wallets with two different tokens.
// Usage: tsx scripts/live-check.ts <base url>
import { Keypair, VersionedTransaction } from '@solana/web3.js'

const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, '')
const t0 = Date.now()
const log = (step: string, ok: boolean, detail: string) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${step.padEnd(28)} ${detail}`)
let fails = 0
async function call(path: string, body?: unknown) {
  const s = Date.now()
  const res = await fetch(`${base}/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const json = (await res.json()) as any
  return { status: res.status, json, ms: Date.now() - s }
}
function check(step: string, cond: boolean, detail: string) {
  if (!cond) fails += 1
  log(step, cond, detail)
}

const h = await call('health')
check('health', h.status === 200 && h.json.coingeckoKey === 'set' && h.json.devnetDesk === 'set', `${h.ms} ms caps=${JSON.stringify(h.json.caps)}`)
const s = await call('samples?cluster=devnet')
const cafe = s.json.samples?.find((x: any) => x.id === 'cafe')
const fake = s.json.samples?.find((x: any) => x.id === 'lookalike')
check('samples', !!cafe && !!fake, `${s.ms} ms ${s.json.samples?.map((x: any) => x.id).join(',')}`)

const mainLink = cafe.link.replace(/spl-token=[^&]+/, 'spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
const a0 = await call('analyze', { link: mainLink, fiat: 'eur', cluster: 'mainnet' })
check('analyze (no wallet, mainnet)', a0.status === 200 && a0.json.guard?.status === 'listed' && a0.json.options?.length >= 4, `${a0.ms} ms best=${a0.json.options?.[0]?.symbol} ${a0.json.options?.map((o: any) => `${o.symbol}:${o.status}:${o.extraVsBillPct?.toFixed?.(2)}%`).join(' ')}`)
const a1 = await call('analyze', { link: fake.link, cluster: 'mainnet' })
check('lookalike stopped', a1.status === 200 && a1.json.guard?.status === 'lookalike' && a1.json.best === null, `${a1.ms} ms "${a1.json.guard?.message}"`)

// Seeker Genesis Token: the current holder of the sample token from the Solana Mobile docs (member 20).
const g = await call('sgt?wallet=D2ehKLUQApN8ZxcANjwuTJC7bk7BMJn2voofXy17tCrs')
check('sgt: docs sample holder', g.status === 200 && g.json.holds === true && g.json.memberNumber === '20', `holds=${g.json.holds} member=${g.json.memberNumber}`)

const wallet = Keypair.generate()
const f = await call('faucet', { wallet: wallet.publicKey.toBase58() })
check('test tokens', f.status === 200 && !!f.json.signature, `${f.ms} ms ${f.json.signature ?? f.json.error}`)

const a2 = await call('analyze', { link: cafe.link, wallet: wallet.publicKey.toBase58(), fiat: 'eur', cluster: 'devnet' })
const skr = a2.json.options?.find((o: any) => o.symbol === 'tSKR')
check('analyze (devnet wallet)', a2.status === 200 && a2.json.guard?.status === 'test' && skr?.status === 'ok', `${a2.ms} ms ${a2.json.options?.map((o: any) => `${o.symbol}:${o.status}:${o.payAmount}`).join(' ')}`)

const b = await call('build', { link: cafe.link, payer: wallet.publicKey.toBase58(), payMint: skr?.mint, cluster: 'devnet' })
check('build (pay with tSKR)', b.status === 200 && !!b.json.tx, `${b.ms} ms how=${b.json.how} payRaw=${b.json.payRaw} ${b.json.error ?? ''}`)
const tx = VersionedTransaction.deserialize(Buffer.from(b.json.tx, 'base64'))
tx.sign([wallet]) // what the wallet app does on approval
const sent = await call('send', { tx: Buffer.from(tx.serialize()).toString('base64'), cluster: 'devnet' })
check('send', sent.status === 200 && !!sent.json.signature, `${sent.ms} ms ${sent.json.signature ?? sent.json.error}`)

let v: any = null
for (let i = 0; i < 20; i++) {
  v = await call('verify', { link: cafe.link, cluster: 'devnet' })
  if (v.json.status === 'confirmed') break
  await new Promise((r) => setTimeout(r, 1500))
}
check('verify payee got exact tUSDC', v.json.status === 'confirmed' && v.json.payeeReceivedRaw === v.json.expectedRaw, `received=${v.json.payeeReceivedRaw} expected=${v.json.expectedRaw} ${v.json.explorer}`)

// Spoofed mint: the server itself refuses to build a payment for the lookalike request (not only the app).
const sp = await call('build', { link: fake.link, payer: wallet.publicKey.toBase58(), payMint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3', cluster: 'mainnet' })
check('build refuses the lookalike', sp.status === 400 && !sp.json.tx && /calls itself/.test(sp.json.error ?? ''), `${sp.status} "${sp.json.error}"`)

// A 3.00 EUR bill split in two, each share paid by a different wallet with a different token; the organizer
// (the demo merchant) must receive each share exactly.
const shares = await Promise.all([1, 2].map((n) => call('charge', { amount: '1.50', currency: 'eur', cluster: 'devnet', label: `Share ${n} of 2` })))
check('split: two share bills', shares.every((x) => x.status === 200 && x.json.link), shares.map((x) => `${x.json.fiat} ${x.json.currency} = ${x.json.usdc} USDC`).join(' | '))
for (const [i, symbol] of [[0, 'tSKR'], [1, 'tBONK']] as const) {
  const friend = Keypair.generate()
  const ff = await call('faucet', { wallet: friend.publicKey.toBase58() })
  const fa = await call('analyze', { link: shares[i].json.link, wallet: friend.publicKey.toBase58(), cluster: 'devnet' })
  const opt = fa.json.options?.find((o: any) => o.symbol === symbol)
  const fb = await call('build', { link: shares[i].json.link, payer: friend.publicKey.toBase58(), payMint: opt?.mint, cluster: 'devnet' })
  let sig = ''
  if (ff.status === 200 && fb.status === 200) {
    const ftx = VersionedTransaction.deserialize(Buffer.from(fb.json.tx, 'base64'))
    ftx.sign([friend])
    sig = (await call('send', { tx: Buffer.from(ftx.serialize()).toString('base64'), cluster: 'devnet' })).json.signature ?? ''
  }
  let fv: any = null
  for (let k = 0; k < 20 && sig; k++) {
    fv = (await call('verify', { link: shares[i].json.link, cluster: 'devnet' })).json
    if (fv.status === 'confirmed') break
    await new Promise((r) => setTimeout(r, 1500))
  }
  check(`split: share ${i + 1} by wallet ${i + 1} with ${symbol}`, fv?.status === 'confirmed' && fv.payeeReceivedRaw === fv.expectedRaw, `wallet ${friend.publicKey.toBase58().slice(0, 6)} paid ${opt?.payAmount} ${symbol} -> received=${fv?.payeeReceivedRaw} expected=${fv?.expectedRaw} ${fv?.explorer ?? fb.json.error ?? ''}`)
}
console.log(`\n${fails === 0 ? 'ALL PASS' : `${fails} FAILED`} in ${((Date.now() - t0) / 1000).toFixed(1)} s against ${base}`)
process.exit(fails === 0 ? 0 : 1)
