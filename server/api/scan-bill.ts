import { env } from '../lib/env.ts'
import { route } from '../lib/http.ts'
import { CapError, take } from '../lib/limits.ts'
import { readImage } from '../lib/ocr.ts'
import { parseReceipt } from '../lib/receipt.ts'

const MAX_BASE64 = 4_000_000 // Vercel's request body limit is 4.5 MB; the app shrinks photos to ~1600 px first

export default route('POST', async ({ body, ip }) => {
  const b64 = body.image
  if (typeof b64 !== 'string' || b64.length < 100 || b64.length > MAX_BASE64) throw new Error('send one JPEG or PNG photo under 3 MB')
  const image = Buffer.from(b64, 'base64')
  const jpeg = image[0] === 0xff && image[1] === 0xd8
  const png = image[0] === 0x89 && image[1] === 0x50 && image[2] === 0x4e && image[3] === 0x47
  if (!jpeg && !png) throw new Error('send one JPEG or PNG photo under 3 MB')
  if (!take(`scan:m:${ip}`, env.scanPerIpPerMinute(), 60_000) || !take(`scan:d:${ip}`, env.scanPerIpPerDay(), 86_400_000)) throw new CapError('bill scans from this network')
  if (!take('scan:all', env.scanPerDay(), 86_400_000)) throw new CapError('bill scans today')
  const ocr = await readImage(image)
  const hint = typeof body.currency === 'string' ? body.currency : null
  return { ...parseReceipt(ocr.text, hint), confidence: ocr.confidence, ms: ocr.ms, text: ocr.text.slice(0, 2000) }
})
