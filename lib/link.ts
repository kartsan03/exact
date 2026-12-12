export function findLink(text: string): string {
  const match = text.match(/solana:[^\s"'<>]+/i)
  if (!match) throw new Error('No Solana Pay link found. Paste or scan a payment link.')
  const link = match[0].replace(/[.,;!)\]}]+$/, '')
  let path: string
  try {
    path = decodeURIComponent(link.slice(7).split('?')[0])
  } catch {
    throw new Error('This payment link could not be read.')
  }
  if (/^https?:/i.test(path))
    throw new Error('This is a transaction request. Ask for a Solana Pay transfer link with an amount.')
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(path)) throw new Error('The payee address could not be read.')
  return `solana:${link.slice(7)}`
}
