// Floating pill navigation: round icon buttons, and the active tab opens into a wider pill with its label. The bar
// takes its own space under the screen (it never covers content), so every row above it stays tappable.
import { PropsWithChildren } from 'react'
import { Text, View } from 'react-native'
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated'
import { useRouter } from 'expo-router'
import type { BottomTabBarProps } from 'expo-router/tabs'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { copy } from '@/constants/copy'
import { flags } from '@/constants/flags'
import { useTheme, useUi } from '@/constants/theme'
import { useReducedMotion } from '@/lib/use-reduced-motion'
import { UiPressable } from './button'
import { Icon, IconName } from './icons'

const icons: Record<string, IconName> = { index: 'home', charge: 'charge' }

// Paints the status-bar strip of a header-less tab in the atmosphere's top colour.
export function TabFrame({ children }: PropsWithChildren) {
  const { palette } = useTheme()
  const insets = useSafeAreaInsets()
  return <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: palette.heroTop }}>{children}</View>
}

function Item({
  label,
  accessibilityLabel,
  icon,
  focused,
  onPress,
}: {
  label: string
  accessibilityLabel: string
  icon: IconName
  focused: boolean
  onPress: () => void
}) {
  const ui = useUi()
  const { palette } = useTheme()
  const reduced = useReducedMotion()
  return (
    <Animated.View layout={reduced ? undefined : LinearTransition.springify().damping(20).stiffness(220)}>
      <UiPressable
        accessibilityRole="tab"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected: focused }}
        onPress={onPress}
        style={[
          {
            height: 52,
            minWidth: 52,
            borderRadius: 26,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: palette.card,
            borderWidth: 1,
            borderColor: palette.hairline,
            overflow: 'hidden',
          },
          focused && { paddingLeft: 4, paddingRight: 16, gap: 10, justifyContent: 'flex-start' },
        ]}
      >
        {/* No shadow or elevation here: on Android an elevated child inside an animated layout draws its shadow as a
            square box past the pill. A hairline ring gives the active badge its contrast instead. */}
        <View
          style={[
            {
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              elevation: 0,
              shadowOpacity: 0,
            },
            focused && { backgroundColor: palette.raised, borderWidth: 1, borderColor: palette.hairline },
          ]}
        >
          <Icon name={icon} color={focused ? palette.ink : palette.secondary} size={20} />
        </View>
        {focused && (
          <Animated.View entering={reduced ? undefined : FadeIn.duration(220)} style={ui.inline}>
            <Text style={[ui.pillText, { fontSize: 12 }]}>{label}</Text>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: palette.ink }} />
          </Animated.View>
        )}
      </UiPressable>
    </Animated.View>
  )
}

export function PillTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { palette } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  return (
    <View
      style={{
        backgroundColor: palette.canvas,
        paddingTop: 10,
        paddingBottom: Math.max(insets.bottom, 8) + 8,
        alignItems: 'center',
      }}
    >
      <View role="tablist" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key]
          if (options.hidden) return null
          const focused = index === state.index
          const label = typeof options.title === 'string' ? options.title : route.name
          return (
            <Item
              key={route.key}
              label={label}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              icon={icons[route.name] ?? 'home'}
              focused={focused}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
                if (!focused && !event.defaultPrevented) navigateToTab(route.key)
              }}
            />
          )
        })}
        {flags.proof && (
          <Item
            label={copy.proof}
            accessibilityLabel={copy.proof}
            icon="receipts"
            focused={false}
            onPress={() => router.push('/proof')}
          />
        )}
      </View>
    </View>
  )
}
