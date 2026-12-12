import React from 'react'
import { Text, View } from 'react-native'
import { NetworkFeatureGetVersion } from './network-feature-get-version'
import { NetworkFeatureGetGenesisHash } from './network-feature-get-genesis-hash'
import { NetworkUiSelect } from './network-ui-select'
import { useNetwork } from './use-network'
import { useUi } from '@/constants/theme'

export function NetworkFeatureIndex() {
  const ui = useUi()
  const { selectedNetwork, networks, setSelectedNetwork } = useNetwork()
  return (
    <View style={ui.stack}>
      <Text style={ui.secondary}>Network</Text>
      <NetworkUiSelect networks={networks} selectedNetwork={selectedNetwork} setSelectedNetwork={setSelectedNetwork} />
      <View style={ui.card}>
        <Text style={ui.text}>Connected to {selectedNetwork.label}</Text>
        <NetworkFeatureGetVersion />
        <NetworkFeatureGetGenesisHash />
      </View>
    </View>
  )
}
