import { useEffect } from 'react'
import { Animated, StyleProp, Text, TextStyle, useAnimatedValue } from 'react-native'
import { useUi } from '@/constants/theme'
import { useReducedMotion } from '@/lib/use-reduced-motion'

// "4.20 USDC" -> ["4", ".20", " USDC"]: the whole part, the fraction and the unit, so a large figure can soften its
// cents and unit while the full amount stays one piece of text for reading and for accessibility.
export function amountParts(text: string) {
  const match = /^(.*?\d)(\.\d+)?(\s.*)?$/.exec(text)
  return match ? { whole: match[1], fraction: match[2] ?? '', unit: match[3] ?? '' } : null
}

export function CharReveal({
  text,
  run = true,
  style,
  fractionStyle,
  unitStyle,
}: {
  text: string
  run?: boolean
  style?: StyleProp<TextStyle>
  fractionStyle?: StyleProp<TextStyle>
  unitStyle?: StyleProp<TextStyle>
}) {
  const ui = useUi()
  const reduced = useReducedMotion()
  const offset = useAnimatedValue(0)
  useEffect(() => {
    if (reduced || !run) return
    offset.setValue(6)
    const animation = Animated.spring(offset, { toValue: 0, speed: 20, bounciness: 0, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [text, run, reduced, offset])
  const parts = fractionStyle || unitStyle ? amountParts(text) : null
  return (
    <Animated.Text
      accessibilityLabel={text}
      style={[ui.text, ui.number, style, { transform: [{ translateY: reduced || !run ? 0 : offset }] }]}
    >
      {parts ? (
        <>
          {parts.whole}
          {parts.fraction ? <Text style={fractionStyle}>{parts.fraction}</Text> : null}
          {parts.unit ? <Text style={unitStyle}>{parts.unit}</Text> : null}
        </>
      ) : (
        text
      )}
    </Animated.Text>
  )
}
