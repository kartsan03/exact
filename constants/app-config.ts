import { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import { flags } from './flags'
import {
  createSolanaDevnet,
  createSolanaLocalnet,
  createSolanaMainnet,
  createSolanaTestnet,
  SolanaCluster,
} from '@wallet-ui/react-native-kit'

export class AppConfig {
  static apiBase = process.env.EXPO_PUBLIC_API_URL ?? 'https://exact-api.vercel.app'
  static identity: DappIdentity = { name: 'Exact', uri: 'https://exact-api.vercel.app' }
  static networks: SolanaCluster[] = [
    createSolanaDevnet({ url: 'https://api.devnet.solana.com' }),
    createSolanaLocalnet({ url: 'http://localhost:8899' }),
    createSolanaTestnet({ url: 'https://api.testnet.solana.com' }),
    ...(flags.mainnet ? [createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' })] : []),
  ]
}
