// OCR of a bill photo on the server (tesseract.js, English LSTM model shipped with the function; no keys, no
// outside service). One worker per warm instance; recognition is serialized so two requests never share it.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { existsSync } from 'node:fs'

type Worker = { recognize: (image: Buffer) => Promise<{ data: { text: string; confidence: number } }> }
let worker: Promise<Worker> | null = null
let queue: Promise<unknown> = Promise.resolve()

function langPath(): string {
  // Bundled: <out>/api/scan-bill.js next to <out>/ocr/. Source/tests: server/lib/ocr.ts next to server/ocr/.
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [join(here, '..', 'ocr'), join(process.cwd(), 'ocr')]
  return candidates.find((p) => existsSync(join(p, 'eng.traineddata.gz'))) ?? candidates[0]
}

async function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker } = await import('tesseract.js')
    return (await createWorker('eng', 1, { langPath: langPath(), cachePath: '/tmp/exact-ocr', gzip: true })) as unknown as Worker
  })().catch((e) => {
    worker = null
    throw e
  })
  return worker
}

export async function readImage(image: Buffer): Promise<{ text: string; confidence: number; ms: number }> {
  const run = queue.then(async () => {
    const t0 = Date.now()
    const w = await getWorker()
    const { data } = await w.recognize(image)
    return { text: data.text, confidence: Math.round(data.confidence), ms: Date.now() - t0 }
  })
  queue = run.catch(() => undefined)
  return run
}
