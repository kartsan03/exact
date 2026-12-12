// Local dev server: serves api/*.ts handlers with a tiny Vercel-like req/res shim.
// BUNDLE=1 serves the deploy bundles in .vercel-out/api/*.js instead (what Vercel runs).
import { createServer } from 'node:http'
import { readdirSync } from 'node:fs'

const port = Number(process.env.PORT ?? 8787)
const routes: Record<string, (req: any, res: any) => unknown> = {}
const DIR = process.env.BUNDLE ? '../.vercel-out/api' : '../api'
const EXT = process.env.BUNDLE ? '.js' : '.ts'
for (const f of readdirSync(new URL(DIR, import.meta.url))) {
  if (!f.endsWith(EXT)) continue
  routes[f.slice(0, -EXT.length)] = (await import(new URL(`${DIR}/${f}`, import.meta.url).href)).default
}
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`)
  const name = url.pathname.replace(/^\/api\//, '')
  const h = routes[name]
  if (!h) return void res.writeHead(404).end('{}')
  let raw = ''
  for await (const c of req) raw += c
  const vreq = Object.assign(req, { body: raw ? JSON.parse(raw) : {}, query: Object.fromEntries(url.searchParams) })
  const vres = Object.assign(res, {
    status(code: number) { res.statusCode = code; return vres },
    json(o: unknown) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); return vres },
  })
  await h(vreq, vres)
}).listen(port, () => console.log(`dev api on :${port}`))
