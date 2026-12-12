import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { CheckScreen } from '@/features/snap/check-screen'
import { selectBillPhoto, selectedBillPhoto } from '@/features/snap/selected-photo'

export default function BillCheckRoute() {
  const { sample } = useLocalSearchParams<{ sample?: string }>()
  const [uri] = useState(() => (sample === '1' ? '' : selectedBillPhoto()))
  useEffect(() => {
    if (uri) selectBillPhoto('')
  }, [uri])
  return <CheckScreen key={sample === '1' ? 'sample' : uri} uri={uri} sample={sample === '1'} />
}
