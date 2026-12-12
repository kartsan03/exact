import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react'
import { useNetwork } from '@/features/network/use-network'
import type { Mode } from './api-types'
import { flags } from '@/constants/flags'

export const MODE_KEY = 'exact.mode.v1'
const ModeContext = createContext<{ mode: Mode; ready: boolean; setMode: (mode: Mode) => Promise<void> }>({
  mode: 'devnet',
  ready: false,
  setMode: async () => {},
})

export function ModeProvider({ children }: PropsWithChildren) {
  const { selectedNetwork, networks, setSelectedNetwork } = useNetwork()
  const [ready, setReady] = useState(false)
  const mode: Mode = selectedNetwork.id === 'solana:mainnet' && flags.mainnet ? 'mainnet' : 'devnet'
  useEffect(() => {
    let alive = true
    AsyncStorage.getItem(MODE_KEY)
      .then((value) => {
        if (!alive) return
        const network = networks.find(
          (n) => n.id === (value === 'mainnet' && flags.mainnet ? 'solana:mainnet' : 'solana:devnet'),
        )
        if (network) setSelectedNetwork(network)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setReady(true)
      })
    return () => {
      alive = false
    }
    // Restore once; later changes also come from the template's network picker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (ready) void AsyncStorage.setItem(MODE_KEY, mode).catch(() => {})
  }, [mode, ready])
  async function setMode(next: Mode) {
    if (next === 'mainnet' && !flags.mainnet) return
    await AsyncStorage.setItem(MODE_KEY, next)
    const network = networks.find((n) => n.id === `solana:${next}`)
    if (network) setSelectedNetwork(network)
  }
  return <ModeContext.Provider value={{ mode, ready, setMode }}>{children}</ModeContext.Provider>
}
export const useMode = () => useContext(ModeContext)
