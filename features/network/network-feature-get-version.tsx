import { Text } from 'react-native'
import { useUi } from '@/constants/theme'
import { useNetworkGetVersion } from './use-network-get-version'

export function NetworkFeatureGetVersion() {
  const ui = useUi()
  const { data, isError } = useNetworkGetVersion()

  if (!data) {
    return <Text style={ui.text}>Version: {isError ? 'Unable to load' : 'Loading...'}</Text>
  }

  // A failed refetch keeps the last known value, so label it instead of passing it off as current.
  return (
    <Text style={ui.text}>
      Version: {data.core} ({data.features}){isError ? <Text style={ui.danger}> (refresh failed)</Text> : null}
    </Text>
  )
}
