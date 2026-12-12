import { Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useFonts } from 'expo-font'
import { Geist_300Light } from '@expo-google-fonts/geist/300Light'
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular'
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium'
import { GeistMono_400Regular } from '@expo-google-fonts/geist-mono/400Regular'
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono/500Medium'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'
import { View } from 'react-native'
import { theme, useTheme, useUi } from '@/constants/theme'
import { copy } from '@/constants/copy'
import { AppearanceProvider, useAppearance } from '@/lib/appearance'
import { useReducedMotion } from '@/lib/use-reduced-motion'

void SplashScreen.preventAutoHideAsync().catch(() => {})
const regular = { fontFamily: theme.fonts.regular, fontWeight: theme.weights.regular }
const medium = { fontFamily: theme.fonts.medium, fontWeight: theme.weights.medium }
export default function RootLayout() {
  return (
    <AppearanceProvider>
      <RootNavigation />
    </AppearanceProvider>
  )
}

function RootNavigation() {
  const { ready } = useAppearance()
  const reduced = useReducedMotion()
  const { palette, scheme } = useTheme()
  const ui = useUi()
  const navigationTheme = {
    dark: scheme === 'dark',
    colors: {
      primary: palette.accent,
      background: palette.canvas,
      card: palette.heroTop,
      text: palette.ink,
      border: palette.hairline,
      notification: palette.accent,
    },
    fonts: { regular, medium, bold: medium, heavy: medium },
  }
  const [loaded, error] = useFonts({
    Geist_300Light,
    Geist_400Regular,
    Geist_500Medium,
    GeistMono_400Regular,
    GeistMono_500Medium,
  })
  useEffect(() => {
    if (loaded && ready) void SplashScreen.hideAsync().catch(() => {})
  }, [loaded, ready])
  if (error) throw error
  if (!loaded || !ready) return null
  return (
    <AppProviders>
      <ThemeProvider value={navigationTheme}>
        <Stack
          screenOptions={{
            headerTitleStyle: { fontFamily: theme.fonts.medium, fontSize: theme.sizes.base },
            headerTintColor: palette.onHero,
            headerShadowVisible: false,
            headerBackground: () => <View style={ui.header} />,
            headerUserInterfaceStyle: 'dark',
            animation: reduced ? 'none' : 'fade_from_bottom',
            contentStyle: { backgroundColor: palette.canvas },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, headerBackground: undefined }} />
          <Stack.Screen name="review" options={{ title: 'Review' }} />
          <Stack.Screen name="receipt/[id]" options={{ title: 'Receipt', animation: 'none' }} />
          <Stack.Screen name="proof" options={{ title: 'Proof' }} />
          <Stack.Screen name="bill-camera" options={{ title: copy.snapBill }} />
          <Stack.Screen name="bill-check" options={{ title: 'Check the bill' }} />
          <Stack.Screen name="wallet" options={{ headerShown: false, headerBackground: undefined }} />
        </Stack>
        {/* Every screen starts in the deep-teal atmosphere, so the status bar is always light. */}
        <StatusBar style="light" />
      </ThemeProvider>
    </AppProviders>
  )
}
