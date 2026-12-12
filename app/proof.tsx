import { Redirect } from 'expo-router'
import { flags } from '@/constants/flags'
import { ProofScreen } from '@/features/proof/proof-screen'
export default function ProofRoute() {
  return flags.proof ? <ProofScreen /> : <Redirect href="/" />
}
