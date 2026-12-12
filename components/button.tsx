import { ReactNode, useState } from 'react'
import { Pressable, PressableProps, StyleProp, Text, View, ViewStyle } from 'react-native'
import { theme, useTheme, useUi } from '@/constants/theme'
import { useReducedMotion } from '@/lib/use-reduced-motion'
import { Icon, IconName } from './icons'

export function UiPressable({
  style,
  pressedStyle,
  ...props
}: Omit<PressableProps, 'style' | 'onFocus' | 'onBlur'> & {
  style?: StyleProp<ViewStyle>
  pressedStyle?: StyleProp<ViewStyle>
}) {
  const ui = useUi()
  const reduced = useReducedMotion()
  const [focused, setFocused] = useState(false)
  return (
    <Pressable
      {...props}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        style,
        pressed && pressedStyle,
        focused && ui.focused,
        pressed && { opacity: theme.pressedOpacity },
        pressed && !reduced && { transform: [{ scale: 0.98 }] },
      ]}
    />
  )
}

// Variants: primary (obsidian pill), outline (soft grey pill), frost (on the deep-teal atmosphere), glass (on the
// mist part of the atmosphere), chip (small pill) and link (text only). `caps` sets the label as a mono capitals
// pill label; leave it off for any label a person or a test reads as an exact sentence.
export function Button({
  label,
  onPress,
  disabled = false,
  variant = 'outline',
  selected,
  money = false,
  caps = false,
  leading,
  icon,
  trailing,
  testID,
  style,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  variant?: 'outline' | 'primary' | 'link' | 'chip' | 'frost' | 'glass'
  selected?: boolean
  money?: boolean
  caps?: boolean
  leading?: ReactNode
  icon?: IconName
  trailing?: ReactNode
  testID?: string
  style?: StyleProp<ViewStyle>
}) {
  const ui = useUi()
  const { palette } = useTheme()
  const primary = variant === 'primary'
  const link = variant === 'link'
  const chip = variant === 'chip'
  const frost = variant === 'frost'
  const glass = variant === 'glass'
  const iconColor = disabled ? palette.secondary : primary ? palette.primaryText : frost ? palette.onHero : palette.ink
  const lead = leading ?? (icon ? <Icon name={icon} color={iconColor} size={18} /> : null)
  return (
    <UiPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[
        link ? ui.link : chip ? ui.chipTarget : ui.button,
        primary && (disabled ? ui.disabledButton : ui.primaryButton),
        frost && ui.frostButton,
        glass && ui.glassButton,
        !!lead && ui.horizontal,
        !!icon && !leading && { justifyContent: 'center' },
        selected && ui.selectedControl,
        style,
      ]}
    >
      {({ pressed }) => {
        const text = (
          <Text
            style={[
              chip ? ui.chipText : caps ? ui.pillText : ui.buttonText,
              link && [ui.linkLabel, pressed ? ui.pressedLinkText : ui.linkText],
              primary && ui.primaryButtonText,
              frost && ui.frostButtonText,
              disabled && ui.muted,
              !!leading && ui.grow,
            ]}
          >
            {money
              ? label.split(/(\d[\d,.]* (?:[A-Z]{3,}|t[A-Z]+)\b)/).map((part, index) => (
                  <Text key={index} style={index % 2 ? ui.number : undefined}>
                    {part}
                  </Text>
                ))
              : label}
          </Text>
        )
        return chip ? (
          <View style={[ui.chip, selected && [ui.selectedControl, ui.accentCard]]}>{text}</View>
        ) : (
          <>
            {lead}
            {text}
            {trailing}
          </>
        )
      }}
    </UiPressable>
  )
}
