import React from 'react'
import { useTheme } from '@/constants/theme'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'

export function AccountFeatureConnect() {
  const { scheme } = useTheme()
  const { account, connect } = useSeekerWallet()

  return (
    <SeekerConnectButton
      enabled={!account}
      theme={scheme}
      onPress={() => connect().catch(console.warn)}
      style={{ height: 56 }}
      testID="connect-with-seeker"
    />
  )
}
