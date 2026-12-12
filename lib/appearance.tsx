import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react'
import { useColorScheme } from 'react-native'

export const APPEARANCE_KEY = 'exact.appearance.v1'
export type Scheme = 'dark' | 'light'
export type AppearanceChoice = 'system' | Scheme

const AppearanceContext = createContext<{
  appearance: AppearanceChoice
  scheme: Scheme
  ready: boolean
  setAppearance: (choice: AppearanceChoice) => Promise<void>
}>({
  appearance: 'light',
  scheme: 'light',
  ready: false,
  setAppearance: async () => {},
})

export function AppearanceProvider({ children }: PropsWithChildren) {
  const system = useColorScheme() ?? 'light'
  const [appearance, setChoice] = useState<AppearanceChoice>('light')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    void AsyncStorage.getItem(APPEARANCE_KEY)
      .then((choice) => {
        if (alive && (choice === 'dark' || choice === 'light' || choice === 'system')) setChoice(choice)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setReady(true)
      })
    return () => {
      alive = false
    }
  }, [])

  async function setAppearance(choice: AppearanceChoice) {
    setChoice(choice)
    await AsyncStorage.setItem(APPEARANCE_KEY, choice)
  }

  return (
    <AppearanceContext.Provider
      value={{ appearance, scheme: appearance === 'system' ? system : appearance, ready, setAppearance }}
    >
      {children}
    </AppearanceContext.Provider>
  )
}

export const useAppearance = () => useContext(AppearanceContext)
