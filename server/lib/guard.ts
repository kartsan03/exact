// "Is this the token it says it is?" for a payment request's mint and for each held token.
// Evidence: CoinGecko's listed contract for the mint, else the listed coin that carries the same
// symbol and its official Solana contract. Plain words, no score.
import { coinByContract, coinById, onchainToken, searchCoins } from './cg.ts'
import { KNOWN } from './tokens.ts'

export type GuardStatus = 'listed' | 'lookalike' | 'unlisted' | 'native' | 'test'

export type Guard = {
  status: GuardStatus
  mint: string | null
  symbol: string
  name: string
  coinId: string | null
  realMint: string | null // for a lookalike: the listed coin's Solana contract
  realCoinId: string | null
  message: string // one plain sentence for the screen
}

export async function guardMint(mint: string | null, testTwins: Record<string, { symbol: string }> = {}): Promise<Guard> {
  if (!mint) {
    return { status: 'native', mint: null, symbol: 'SOL', name: 'Solana', coinId: 'solana', realMint: null, realCoinId: null, message: 'Native SOL.' }
  }
  const twin = testTwins[mint]
  if (twin) {
    return {
      status: 'test',
      mint,
      symbol: twin.symbol,
      name: `Devnet test ${twin.symbol}`,
      coinId: null,
      realMint: null,
      realCoinId: null,
      message: `Devnet test token minted by this app's test desk (stands in for ${twin.symbol.replace(/^t/, '')}).`,
    }
  }
  const known = KNOWN[mint]
  if (known) {
    return { status: 'listed', mint, symbol: known.symbol, name: known.name, coinId: known.coinId, realMint: mint, realCoinId: known.coinId, message: `This is the ${known.symbol} that CoinGecko lists for Solana.` }
  }
  const coin = await coinByContract(mint)
  if (coin) {
    return {
      status: 'listed',
      mint,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      coinId: coin.id,
      realMint: mint,
      realCoinId: coin.id,
      message: `This is ${coin.name} (${coin.symbol.toUpperCase()}), the contract CoinGecko lists for Solana.`,
    }
  }
  const tok = await onchainToken(mint)
  const symbol = (tok?.symbol ?? '').trim()
  const name = (tok?.name ?? '').trim()
  if (symbol) {
    // A listed coin with the same symbol whose official Solana contract is a different mint.
    const knownSame = Object.values(KNOWN).find((k) => k.symbol.toLowerCase() === symbol.toLowerCase())
    let realMint: string | null = knownSame?.mint ?? null
    let realCoinId: string | null = knownSame?.coinId ?? null
    let realName = knownSame?.name ?? ''
    if (!realMint) {
      const hits = (await searchCoins(symbol)).filter((c) => c.symbol.toLowerCase() === symbol.toLowerCase() && c.market_cap_rank !== null)
      hits.sort((a, b) => (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9))
      const top = hits[0]
      if (top) {
        const rec = await coinById(top.id)
        const sol = rec?.platforms?.solana
        if (sol) {
          realMint = sol
          realCoinId = top.id
          realName = rec?.name ?? top.name
        }
      }
    }
    if (realMint && realMint !== mint) {
      return {
        status: 'lookalike',
        mint,
        symbol,
        name,
        coinId: tok?.coinId ?? null,
        realMint,
        realCoinId,
        message: `This token calls itself ${symbol}, but the ${realName || symbol} that CoinGecko lists on Solana is a different contract (${short(realMint)}).`,
      }
    }
  }
  return {
    status: 'unlisted',
    mint,
    symbol: symbol || '?',
    name: name || 'Unknown token',
    coinId: tok?.coinId ?? null,
    realMint: null,
    realCoinId: null,
    message: 'CoinGecko lists no coin with this contract. That alone does not make it fake, but it cannot be checked here.',
  }
}

export function short(a: string): string {
  return `${a.slice(0, 4)}…${a.slice(-4)}`
}
