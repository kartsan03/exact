import { Tabs } from 'expo-router'
import { PillTabBar } from '@/components/tab-bar'
import { flags } from '@/constants/flags'
import { useTheme } from '@/constants/theme'
export default function TabLayout() {
  const { palette } = useTheme()
  return (
    <Tabs
      tabBar={(props) => <PillTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: palette.canvas } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Pay', tabBarAccessibilityLabel: 'Pay' }} />
      <Tabs.Screen
        name="charge"
        options={{ title: 'Charge', tabBarAccessibilityLabel: 'Charge', href: flags.charge ? '/charge' : null }}
      />
    </Tabs>
  )
}
