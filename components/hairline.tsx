import { useEffect } from 'react'
import { Animated, StyleProp, ViewStyle, useAnimatedValue } from 'react-native'
import { useUi } from '@/constants/theme'
import { useReducedMotion } from '@/lib/use-reduced-motion'

export function Hairline({ index = 0, style }: { index?: number; style?: StyleProp<ViewStyle> }) {
  const ui = useUi()
  const reduced = useReducedMotion()
  const progress = useAnimatedValue(1)
  useEffect(() => {
    if (reduced) {
      progress.setValue(1)
      return
    }
    progress.setValue(0)
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 250,
      delay: Math.min(50, Math.max(0, index) * 30),
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [index, reduced, progress])
  return (
    <Animated.View
      accessible={false}
      style={[ui.hairline, style, { transform: [{ scaleX: reduced ? 1 : progress }] }]}
    />
  )
}
