// Local check: OCR + total rules on a folder of bill photos. Usage: tsx scripts/ocr-variants.ts <dir>
import { readdirSync, readFileSync } from 'node:fs'
import { readImage } from '../lib/ocr.ts'
import { parseReceipt } from '../lib/receipt.ts'

const dir = process.argv[2]
for (const f of readdirSync(dir).filter((x) => /\.(png|jpe?g)$/i.test(x)).sort()) {
  const ocr = await readImage(readFileSync(`${dir}/${f}`))
  const r = parseReceipt(ocr.text)
  console.log(`${f.padEnd(20)} total=${r.total} ${r.currency} source=${r.source} conf=${ocr.confidence} ms=${ocr.ms} line=${JSON.stringify(r.line)}`)
}
process.exit(0)
