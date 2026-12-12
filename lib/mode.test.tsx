import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent } from '@testing-library/react-native'
import { Button, Text } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppConfig } from '@/constants/app-config'
import { NetworkProvider } from '@/features/network/network-provider'
import { useNetwork } from '@/features/network/use-network'
import { ModeProvider, MODE_KEY, useMode } from './mode'
import { renderWithProviders } from '@/test/test-utils'
function ModeView() {
  const { mode, ready, setMode } = useMode()
  const { chain } = useNetwork()
  return (
    <>
      <Text>{ready ? `${mode} · ${chain}` : 'Restoring'}</Text>
      <Button
        title="Mainnet"
        onPress={() => {
          void setMode('mainnet')
        }}
      />
    </>
  )
}
function Harness() {
  return (
    <NetworkProvider
      networks={AppConfig.networks}
      render={() => (
        <ModeProvider>
          <ModeView />
        </ModeProvider>
      )}
    />
  )
}
beforeEach(async () => {
  await AsyncStorage.clear()
})
describe('app mode', () => {
  it('defaults to devnet and switches the wallet chain with the persisted mode', async () => {
    const screen = await renderWithProviders(<Harness />)
    expect(await screen.findByText('devnet · solana:devnet')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: /mainnet/i }))
    expect(await screen.findByText('mainnet · solana:mainnet')).toBeTruthy()
    expect(await AsyncStorage.getItem(MODE_KEY)).toBe('mainnet')
  })
  it('restores mainnet before the product becomes ready', async () => {
    await AsyncStorage.setItem(MODE_KEY, 'mainnet')
    const screen = await renderWithProviders(<Harness />)
    expect(await screen.findByText('mainnet · solana:mainnet')).toBeTruthy()
  })
})
