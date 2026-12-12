// Server configuration. Every secret comes from the environment (Vercel sensitive env vars in production,
// a local .env file that is never committed in development). Nothing here is shipped in the APK.
export type Cluster = 'mainnet' | 'devnet'

function num(name: string, fallback: number): number {
  const v = process.env[name]
  const n = v === undefined || v === '' ? NaN : Number(v)
  return Number.isFinite(n) ? n : fallback
}

export const env = {
  coingeckoKey: () => process.env.COINGECKO_API_KEY ?? '',
  coingeckoBase: () => process.env.COINGECKO_BASE ?? 'https://pro-api.coingecko.com/api/v3',
  jupiterBase: () => process.env.JUPITER_BASE ?? 'https://lite-api.jup.ag/swap/v1',
  rpc: (c: Cluster) =>
    c === 'mainnet'
      ? (process.env.MAINNET_RPC ?? 'https://api.mainnet-beta.solana.com')
      : (process.env.DEVNET_RPC ?? 'https://api.devnet.solana.com'),
  deskSecret: () => process.env.DEVNET_DESK_SECRET ?? '',
  // Hard caps (owner asked for them before going live). Per server instance.
  cgPerMinute: () => num('CAP_CG_PER_MIN', 30),
  cgPerDay: () => num('CAP_CG_PER_DAY', 2000),
  ipPerMinute: () => num('CAP_IP_PER_MIN', 30),
  ipPerDay: () => num('CAP_IP_PER_DAY', 600),
  faucetPerWalletPerDay: () => num('CAP_FAUCET_PER_WALLET_DAY', 3),
  faucetPerDay: () => num('CAP_FAUCET_PER_DAY', 50),
  maxBillUsd: () => num('CAP_MAX_BILL_USD', 500),
  scanPerIpPerMinute: () => num('CAP_SCAN_IP_PER_MIN', 6),
  scanPerIpPerDay: () => num('CAP_SCAN_IP_PER_DAY', 60),
  scanPerDay: () => num('CAP_SCAN_PER_DAY', 1000),
}
