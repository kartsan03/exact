import { Platform, View } from 'react-native'
import { Button } from '@/components/button'
import React from 'react'
import { SolanaCluster } from '@wallet-ui/react-native-kit'
import { useUi } from '@/constants/theme'

export function NetworkUiSelect({
  networks,
  selectedNetwork,
  setSelectedNetwork,
}: {
  networks: SolanaCluster[]
  selectedNetwork: SolanaCluster
  setSelectedNetwork: (network: SolanaCluster) => void
}) {
  const ui = useUi()
  return (
    <View style={ui.stack}>
      {networks
        .filter((i) => i.id !== selectedNetwork.id)
        .map((network) => {
          const label = `Connect to ${network.label}`
          return (
            <View key={network.id}>
              <Button
                disabled={selectedNetwork.id === network.id}
                onPress={() => setSelectedNetwork(network)}
                label={Platform.OS === 'android' ? label.toUpperCase() : label}
              />
            </View>
          )
        })}
    </View>
  )
}
