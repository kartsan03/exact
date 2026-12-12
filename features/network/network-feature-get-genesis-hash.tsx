import { Text } from 'react-native'
import { useUi } from '@/constants/theme'
import { ellipsify } from '@/utils/ellipsify'
import { useNetworkGetGenesisHash } from './use-network-get-genesis-hash'

export function NetworkFeatureGetGenesisHash() {
  const ui = useUi()
  const { data, isError } = useNetworkGetGenesisHash()

  if (!data) {
    return <Text style={ui.text}>Genesis Hash: {isError ? 'Unable to load' : 'Loading...'}</Text>
  }

  // A failed refetch keeps the last known value, so label it instead of passing it off as current.
  return (
    <Text style={ui.text}>
      Genesis Hash: {ellipsify(data, 8)}
      {isError ? <Text style={ui.danger}> (refresh failed)</Text> : null}
    </Text>
  )
}
