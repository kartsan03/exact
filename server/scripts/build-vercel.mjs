// Bundle each api/*.ts into one ESM file (lib code inlined, npm packages external) under .vercel-out/.
// Vercel then serves plain JS functions: no TypeScript transform at deploy time.
import { build } from 'esbuild'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const out = new URL('../.vercel-out/', import.meta.url).pathname
rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}/api`, { recursive: true })
const entries = readdirSync(new URL('../api', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => `api/${f}`)
// Bundle npm packages too: @solana/web3.js -> rpc-websockets (CJS) requires an ESM-only uuid, which a runtime
// without require(esm) rejects. A banner gives bundled CJS code a real `require` for node built-ins.
await build({
  entryPoints: entries, bundle: true, platform: 'node', format: 'esm', target: 'node20', outdir: `${out}/api`,
  logLevel: 'warning', minify: false,
  // OCR runs tesseract.js in a worker thread that loads its WebAssembly core from files: ship it as a package.
  external: ['tesseract.js'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path'; const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);" },
})
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
writeFileSync(
  `${out}/package.json`,
  JSON.stringify({ name: pkg.name, private: true, type: 'module', engines: pkg.engines, dependencies: { 'tesseract.js': JSON.parse(readFileSync(new URL('../node_modules/tesseract.js/package.json', import.meta.url))).version } }, null, 2),
)
// tesseract.js is installed by Vercel from package.json (uploaded node_modules folders are dropped); its cores are
// added with includeFiles (v7 loads the full core even for LSTM-only work), the English model ships in ocr/.
cpSync(new URL('../ocr/', import.meta.url).pathname, `${out}/ocr`, { recursive: true })
writeFileSync(
  `${out}/vercel.json`,
  JSON.stringify(
    {
      // One key per function: overlapping globs are rejected ("pattern doesn't match any Serverless Functions").
      functions: Object.fromEntries(
        entries.map((e) => {
          const f = e.replace(/\.ts$/, '.js')
          return [f, f === 'api/scan-bill.js' ? { maxDuration: 30, includeFiles: '{ocr/**,node_modules/tesseract.js-core/**}' } : { maxDuration: 20 }]
        }),
      ),
    },
    null,
    2,
  ),
)
console.log('built', entries.length, 'functions into', out)
