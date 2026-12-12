import { cgCalls } from '../lib/cg.ts'
import { devnetConfig } from '../lib/devnet.ts'
import { env } from '../lib/env.ts'
import { route } from '../lib/http.ts'

export default route('GET', async () => ({
  ok: true,
  coingeckoKey: env.coingeckoKey() ? 'set' : 'missing',
  devnetDesk: env.deskSecret() ? 'set' : 'missing',
  devnetTokens: devnetConfig()?.tokens.length ?? 0,
  caps: { cgPerMinute: env.cgPerMinute(), cgPerDay: env.cgPerDay(), ipPerMinute: env.ipPerMinute(), ipPerDay: env.ipPerDay(), faucetPerWalletPerDay: env.faucetPerWalletPerDay(), faucetPerDay: env.faucetPerDay(), maxBillUsd: env.maxBillUsd() },
  cgCallsThisInstance: cgCalls,
  at: new Date().toISOString(),
}))
