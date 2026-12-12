// Mainnet mints we know by heart, plus the devnet test twins minted by our devnet test desk.
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const WSOL = 'So11111111111111111111111111111111111111112'
export const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
export const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
export const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
export const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
export const WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'

export type KnownToken = { mint: string; symbol: string; name: string; decimals: number; coinId: string }

export const KNOWN: Record<string, KnownToken> = {
  [USDC]: { mint: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6, coinId: 'usd-coin' },
  [WSOL]: { mint: WSOL, symbol: 'SOL', name: 'Solana', decimals: 9, coinId: 'solana' },
  [SKR]: { mint: SKR, symbol: 'SKR', name: 'Seeker', decimals: 6, coinId: 'seeker' },
  [BONK]: { mint: BONK, symbol: 'BONK', name: 'Bonk', decimals: 5, coinId: 'bonk' },
  [JUP]: { mint: JUP, symbol: 'JUP', name: 'Jupiter', decimals: 6, coinId: 'jupiter-exchange-solana' },
  [USDT]: { mint: USDT, symbol: 'USDT', name: 'Tether', decimals: 6, coinId: 'tether' },
  [WIF]: { mint: WIF, symbol: 'WIF', name: 'dogwifhat', decimals: 6, coinId: 'dogwifcoin' },
}

// Devnet test tokens: same decimals as their mainnet twin, priced at the twin's live mainnet quote.
// Addresses are filled in by scripts/devnet-setup.ts and kept in devnet-mints.json (public addresses).
export type DevnetTwin = { devnetMint: string; mainnetMint: string; symbol: string; decimals: number }
