import { NetworkFeatureIndex } from '@/features/network/network-feature-index'
import { AccountFeatureIndex } from '@/features/account/account-feature-index'
import { AppConfig } from '@/constants/app-config'
import { Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { TabFrame } from '@/components/tab-bar'
import React from 'react'
import { useUi } from '@/constants/theme'

export default function HomeScreen() {
  const ui = useUi()
  // Same geometry as before: the top inset comes from the frame (painted in the atmosphere colour), the other edges
  // from the safe area view.
  return (
    <TabFrame>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={ui.screen}>
        <View style={ui.content}>
          <Text style={ui.secondary}>App Config</Text>
          <View style={ui.card}>
            <Text style={ui.text}>
              Name <Text style={{ fontWeight: 'bold' }}>{AppConfig.identity.name}</Text>
            </Text>
            <Text style={ui.text}>
              URL <Text style={{ fontWeight: 'bold' }}>{AppConfig.identity.uri}</Text>
            </Text>
          </View>
          <AccountFeatureIndex />
          <NetworkFeatureIndex />
        </View>
      </SafeAreaView>
    </TabFrame>
  )
}
