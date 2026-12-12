import { Text, View } from 'react-native'
import React from 'react'
import { AccountFeatureGetBalance } from '@/features/account/account-feature-get-balance'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { useUi } from '@/constants/theme'
import { AccountFeatureSignMessage } from '@/features/account/account-feature-sign-message'
import { AccountFeatureSignTransaction } from '@/features/account/account-feature-sign-transaction'
import { AccountFeatureSignIn } from '@/features/account/account-feature-sign-in'
import { AccountFeatureDisconnect } from '@/features/account/account-feature-disconnect'
import { AccountFeatureConnect } from '@/features/account/account-feature-connect'

export function AccountFeatureIndex() {
  const ui = useUi()
  const { account } = useSeekerWallet()

  return (
    <View style={ui.stack}>
      <Text style={ui.secondary}>Account</Text>
      {account ? (
        <View style={ui.stack}>
          <View style={ui.card}>
            <Text style={ui.text}>Connected to {account.label}</Text>
            <AccountFeatureGetBalance address={account.address} />
          </View>
          <AccountFeatureSignIn account={account} />
          <AccountFeatureSignMessage address={account.address} />
          <AccountFeatureSignTransaction address={account.address} />
          <AccountFeatureDisconnect />
        </View>
      ) : (
        <View style={ui.stack}>
          <AccountFeatureConnect />
          <AccountFeatureSignIn />
        </View>
      )}
    </View>
  )
}
