import { PropsWithChildren, ReactNode, useEffect } from 'react'
import {
  Animated,
  Image,
  Linking,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewProps,
  ViewStyle,
  useAnimatedValue,
} from 'react-native'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useRouter } from 'expo-router'
import { useTheme, useUi } from '@/constants/theme'
import { flags } from '@/constants/flags'
import { copy } from '@/constants/copy'
import { useMode } from '@/lib/mode'
import { useReducedMotion } from '@/lib/use-reduced-motion'
import { formatError } from '@/utils/format-error'
import { CharReveal } from './char-reveal'
import { Hairline } from './hairline'
import { Icon, IconName } from './icons'
import { Button, UiPressable } from './button'

export { Button, UiPressable } from './button'
export { Icon } from './icons'

const grain = require('../assets/images/grain.png')

// The top of every screen: deep teal that clears into mist and then into the white sheet, with a soft glow and a
// film grain so the colour reads as atmosphere rather than a flat fill.
export function Atmosphere({ glow = true }: { glow?: boolean }) {
  const { palette, scheme } = useTheme()
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.heroTop} />
            <Stop offset="0.26" stopColor={palette.heroMid} />
            <Stop offset="0.52" stopColor={palette.heroMist} />
            <Stop offset="0.74" stopColor={palette.heroFog} />
            <Stop offset="0.94" stopColor={palette.canvas} />
          </LinearGradient>
          <RadialGradient id="glow" cx="0.72" cy="0.6" rx="0.62" ry="0.42" fx="0.72" fy="0.6">
            <Stop offset="0" stopColor={palette.glow} stopOpacity={scheme === 'dark' ? 0.55 : 0.9} />
            <Stop offset="1" stopColor={palette.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#sky)" />
        {glow && <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />}
      </Svg>
      <Image source={grain} resizeMode="repeat" style={[StyleSheet.absoluteFill, { opacity: 0.55 }]} />
    </View>
  )
}

export function Screen({
  children,
  surface = false,
  hero,
}: PropsWithChildren<{ surface?: boolean; hero?: ReactNode }>) {
  const ui = useUi()
  return (
    <ScrollView
      style={[ui.screen, surface && ui.cardFill]}
      contentContainerStyle={hero ? ui.heroContent : ui.content}
      keyboardShouldPersistTaps="handled"
    >
      {hero ? (
        <>
          <View style={ui.heroBlock}>
            <Atmosphere />
            {hero}
          </View>
          <View style={ui.sheetBody}>{children}</View>
        </>
      ) : (
        children
      )}
    </ScrollView>
  )
}

export function Card({ style, raised = false, ...props }: ViewProps & { raised?: boolean }) {
  const ui = useUi()
  return <View style={[ui.card, raised && ui.raisedCard, style]} {...props} />
}

export function Badge({
  children,
  accent = false,
  best = false,
  onHero = false,
}: PropsWithChildren<{ accent?: boolean; best?: boolean; onHero?: boolean }>) {
  const ui = useUi()
  return (
    <View style={[ui.chip, accent && ui.accentCard, best && ui.bestChip, onHero && ui.frostChip]}>
      <Text style={[ui.chipText, accent && ui.verified, best && ui.bestText, onHero && ui.onHero]}>{children}</Text>
    </View>
  )
}

// A status pill with a leading dot: confirmed (accent), waiting (neutral) or stopped (coral).
export function StatusPill({
  children,
  tone = 'neutral',
  textStyle,
}: PropsWithChildren<{ tone?: 'accent' | 'neutral' | 'stop'; textStyle?: StyleProp<TextStyle> }>) {
  const ui = useUi()
  const { palette } = useTheme()
  const color = tone === 'accent' ? palette.accent : tone === 'stop' ? palette.stopInk : palette.secondary
  return (
    <View style={[ui.chip, ui.inline, { gap: 6 }, tone === 'accent' && ui.accentCard, tone === 'stop' && ui.markStop]}>
      <View aria-hidden style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      <Text style={[ui.chipText, { color }, textStyle]}>{children}</Text>
    </View>
  )
}

export function Mark({
  children,
  tone,
  large = false,
  icon,
}: PropsWithChildren<{
  tone?: 'accent' | 'indigo' | 'primary' | 'stop' | 'frost'
  large?: boolean
  icon?: IconName
}>) {
  const ui = useUi()
  const { palette } = useTheme()
  const color =
    tone === 'accent'
      ? palette.accent
      : tone === 'indigo'
        ? palette.indigoInk
        : tone === 'primary'
          ? palette.primaryFill
          : tone === 'stop'
            ? palette.stopInk
            : tone === 'frost'
              ? palette.onHero
              : palette.ink
  return (
    <View
      aria-hidden
      style={[
        ui.mark,
        large && ui.markLarge,
        tone === 'accent' && ui.markAccent,
        tone === 'indigo' && ui.markIndigo,
        tone === 'primary' && ui.markPrimary,
        tone === 'stop' && ui.markStop,
        tone === 'frost' && ui.frostChip,
      ]}
    >
      {icon ? (
        <Icon name={icon} color={color} size={large ? 28 : 20} />
      ) : (
        <Text
          style={[
            ui.markText,
            tone === 'accent' && ui.verified,
            tone === 'indigo' && ui.markIndigoText,
            tone === 'primary' && ui.markPrimaryText,
            tone === 'stop' && ui.danger,
          ]}
        >
          {children}
        </Text>
      )}
    </View>
  )
}

// One large figure: the whole part in ink, the cents and unit softened, read out as one amount.
export function HeroAmount({
  text,
  run = true,
  size = 'primary',
  style,
  center = false,
}: {
  text: string
  run?: boolean
  size?: 'primary' | 'hero'
  style?: StyleProp<TextStyle>
  center?: boolean
}) {
  const ui = useUi()
  return (
    <CharReveal
      text={text}
      run={run}
      style={[size === 'hero' ? ui.heroFigure : ui.primary, center && ui.centered, style]}
      fractionStyle={ui.fraction}
      unitStyle={ui.unit}
    />
  )
}

export function Caption({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  const ui = useUi()
  return <Text style={[ui.caption, style]}>{children}</Text>
}

export function SectionHeader({ title, caption, right }: { title: string; caption?: string; right?: ReactNode }) {
  const ui = useUi()
  return (
    <View style={[ui.horizontal, { alignItems: 'flex-end', paddingTop: 4 }]}>
      <View style={[ui.shrink, { gap: 2 }]}>
        <Text accessibilityRole="header" style={ui.title}>
          {title}
        </Text>
        {caption && <Caption>{caption}</Caption>}
      </View>
      {right}
    </View>
  )
}

// Overlapping circles for the people on a bill, with a "+N" circle once there are more than `max`.
export function AvatarStack({
  people,
  paid = [],
  max = 4,
  size = 44,
}: {
  people: number
  paid?: boolean[]
  max?: number
  size?: number
}) {
  const ui = useUi()
  const { palette } = useTheme()
  const tints = [palette.indigo, palette.accent, palette.heroMid, palette.primaryFill]
  const shown = Math.min(people, people > max ? max - 1 : max)
  const extra = people - shown
  return (
    <View aria-hidden style={ui.inline}>
      {Array.from({ length: shown }, (_, i) => (
        <View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            marginLeft: i === 0 ? 0 : -size * 0.32,
            backgroundColor: tints[i % tints.length],
            borderWidth: 3,
            borderColor: paid[i] ? palette.accent : palette.canvas,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={[ui.chipText, { color: i % tints.length === 3 ? palette.primaryText : '#ffffff' }]}>
            {paid[i] ? '✓' : `F${i + 1}`}
          </Text>
        </View>
      ))}
      {extra > 0 && (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            marginLeft: -size * 0.32,
            backgroundColor: palette.surface,
            borderWidth: 3,
            borderColor: palette.canvas,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={[ui.chipText, { fontSize: 15 }]}>+{extra}</Text>
        </View>
      )}
    </View>
  )
}

// A fine vertical-bar meter: `share` of the bars (0-1) are drawn in ink, the rest as faint hairlines.
export function BarMeter({ share, bars = 26, height = 34 }: { share: number; bars?: number; height?: number }) {
  const { palette } = useTheme()
  const reduced = useReducedMotion()
  const grow = useAnimatedValue(1)
  useEffect(() => {
    if (reduced) {
      grow.setValue(1)
      return
    }
    grow.setValue(0)
    const animation = Animated.timing(grow, { toValue: 1, duration: 520, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [share, reduced, grow])
  const filled = Math.max(1, Math.round(Math.min(1, Math.max(0, share)) * bars))
  const peak = Math.floor(bars * 0.42)
  return (
    <Animated.View
      aria-hidden
      style={{
        height,
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 2,
        transformOrigin: 'bottom',
        transform: [{ scaleY: grow }],
      }}
    >
      {Array.from({ length: bars }, (_, i) => {
        const on = i >= peak - Math.floor(filled / 2) && i < peak - Math.floor(filled / 2) + filled
        const shape = 0.38 + 0.62 * Math.exp(-((i - peak) ** 2) / (2 * (bars / 5) ** 2))
        return (
          <View
            key={i}
            style={{
              width: on ? 2 : 1.5,
              height: Math.max(6, height * (on ? Math.max(0.55, shape) : shape * 0.55)),
              borderRadius: 1,
              backgroundColor: on ? palette.ink : palette.soft,
              opacity: on ? 1 : 0.45,
            }}
          />
        )
      })}
    </Animated.View>
  )
}

// A round icon control: frost on the atmosphere, soft grey on the sheet.
export function IconButton({
  icon,
  label,
  onPress,
  tone = 'soft',
  disabled = false,
  size = 48,
  style,
}: {
  icon: IconName
  label: string
  onPress: () => void
  tone?: 'soft' | 'frost' | 'primary'
  disabled?: boolean
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  const ui = useUi()
  const { palette } = useTheme()
  const color = tone === 'frost' ? palette.onHero : tone === 'primary' ? palette.primaryText : palette.ink
  return (
    <UiPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
        },
        tone === 'frost' && { backgroundColor: palette.frost, borderColor: palette.frostLine },
        tone === 'soft' && { backgroundColor: palette.surface, borderColor: palette.surface },
        tone === 'primary' && { backgroundColor: palette.primaryFill, borderColor: palette.primaryFill },
        disabled && { opacity: 0.5 },
        style,
      ]}
      pressedStyle={ui.pressedRow}
    >
      <Icon name={icon} color={color} />
    </UiPressable>
  )
}

export function Disclosure({ label, expanded, onPress }: { label: string; expanded: boolean; onPress: () => void }) {
  const ui = useUi()
  const { palette } = useTheme()
  return (
    <UiPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={[ui.actionRow, ui.horizontal, { paddingHorizontal: 4 }]}
      pressedStyle={ui.pressedRow}
    >
      <View style={ui.inline}>
        <Icon name="spark" color={palette.secondary} size={16} />
        <Text style={ui.caption}>{label}</Text>
      </View>
      <View aria-hidden style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
        <Icon name="chevronDown" color={palette.secondary} size={18} />
      </View>
    </UiPressable>
  )
}

export function Row({
  children,
  index = 0,
  separator = true,
}: PropsWithChildren<{ index?: number; separator?: boolean }>) {
  const ui = useUi()
  return (
    <View style={ui.row}>
      {children}
      {separator && <Hairline index={index} style={ui.rowSeparator} />}
    </View>
  )
}

export function ExternalLink({ label, url }: { label: string; url: string }) {
  return (
    <Button
      label={label}
      variant="link"
      onPress={() => {
        void Linking.openURL(url).catch(() => {})
      }}
    />
  )
}

export function ErrorText({ error }: { error: unknown }) {
  const ui = useUi()
  return error ? (
    <Text accessibilityRole="alert" style={[ui.text, ui.danger]}>
      {formatError(error)}
    </Text>
  ) : null
}

export function ProofButton() {
  const router = useRouter()
  const ui = useUi()
  return flags.proof ? (
    <Button label={copy.proof} variant="link" style={ui.headerLink} onPress={() => router.push('/proof')} />
  ) : null
}

export function ModeChip({ onHero = false }: { onHero?: boolean }) {
  const { mode } = useMode()
  const router = useRouter()
  return (
    <Button
      label={copy[mode]}
      variant={onHero ? 'frost' : 'chip'}
      disabled={!flags.proof}
      onPress={() => router.push('/proof')}
    />
  )
}

export function TabHeading({ title }: { title: string }) {
  const ui = useUi()
  return (
    <View style={ui.horizontal}>
      <Text accessibilityRole="header" style={[ui.title, ui.onHero]}>
        {title}
      </Text>
      <ModeChip onHero />
    </View>
  )
}
