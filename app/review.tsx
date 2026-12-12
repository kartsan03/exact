import { useLocalSearchParams } from 'expo-router'
import { ReviewScreen } from '@/features/pay/review-screen'
import type { Mode } from '@/lib/api-types'
export default function ReviewRoute() {
  const { link, cluster } = useLocalSearchParams<{ link?: string; cluster?: Mode }>()
  return (
    <ReviewScreen
      link={typeof link === 'string' ? link : ''}
      sampleCluster={cluster === 'mainnet' || cluster === 'devnet' ? cluster : undefined}
    />
  )
}
