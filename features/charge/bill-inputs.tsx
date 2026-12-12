import { useState, type Dispatch, type SetStateAction } from 'react'
import { Modal, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Card, Icon, IconButton, Screen, UiPressable } from '@/components/exact-ui'
import { copy } from '@/constants/copy'
import { theme, useTheme, useUi } from '@/constants/theme'
import { currencies } from '@/lib/currency'
import { useReducedMotion } from '@/lib/use-reduced-motion'

export function PeopleStepper({
  people,
  setPeople,
  disabled,
}: {
  people: number
  setPeople: Dispatch<SetStateAction<number>>
  disabled: boolean
}) {
  const ui = useUi()
  const { palette } = useTheme()
  return (
    <View
      style={[
        ui.inline,
        { gap: 4, padding: 4, borderRadius: theme.radii.chip, backgroundColor: palette.card, alignSelf: 'flex-start' },
      ]}
    >
      <IconButton
        icon="minus"
        label={copy.fewerPeople}
        size={40}
        style={{ backgroundColor: palette.canvas, borderColor: palette.canvas }}
        disabled={disabled || people === 1}
        onPress={() => setPeople((n) => Math.max(1, n - 1))}
      />
      <Text style={[ui.chipText, ui.number, { paddingHorizontal: 8 }]}>People: {people}</Text>
      <IconButton
        icon="plus"
        label={copy.morePeople}
        size={40}
        style={{ backgroundColor: palette.canvas, borderColor: palette.canvas }}
        disabled={disabled || people === 6}
        onPress={() => setPeople((n) => Math.min(6, n + 1))}
      />
    </View>
  )
}

export function BillKeypad({
  setAmount,
  disabled,
}: {
  setAmount: Dispatch<SetStateAction<string>>
  disabled: boolean
}) {
  const ui = useUi()
  const { palette } = useTheme()
  function key(value: string) {
    setAmount((amount) => {
      if (value === copy.keypadDelete) return amount.length <= 1 ? '0' : amount.slice(0, -1)
      if (value === '.') return amount.includes('.') ? amount : `${amount}.`
      if (amount.length >= 12 || (amount.includes('.') && amount.split('.')[1].length >= 2)) return amount
      return amount === '0' ? value : `${amount}${value}`
    })
  }
  return (
    <View style={{ gap: 8 }}>
      {[
        ['1', '2', '3'],
        ['4', '5', '6'],
        ['7', '8', '9'],
        ['.', '0', copy.keypadDelete],
      ].map((row, i) => (
        <View style={[ui.inline, { gap: 8 }]} key={i}>
          {row.map((value) => (
            <UiPressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={value}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => key(value)}
              style={[ui.key, value === copy.keypadDelete && { backgroundColor: palette.canvas }]}
              pressedStyle={{ backgroundColor: palette.surface }}
            >
              {value === copy.keypadDelete ? (
                <Icon name="backspace" color={disabled ? palette.secondary : palette.ink} size={24} />
              ) : (
                <Text style={[ui.keyText, ui.number, disabled && ui.muted]}>{value}</Text>
              )}
            </UiPressable>
          ))}
        </View>
      ))}
    </View>
  )
}

export function CurrencyPicker({
  currency,
  setCurrency,
  disabled,
  billCurrency = currency,
}: {
  currency: string
  setCurrency: (currency: string) => void
  disabled: boolean
  billCurrency?: string
}) {
  const ui = useUi()
  const { palette } = useTheme()
  const [open, setOpen] = useState(false)
  const reducedMotion = useReducedMotion()
  const choices = currencies.includes(billCurrency) ? currencies : [billCurrency, ...currencies]
  return (
    <>
      <Button
        label={`${copy.currencyPrefix}${currency.toUpperCase()}`}
        disabled={disabled}
        trailing={<Icon name="chevronDown" color={disabled ? palette.secondary : palette.ink} size={16} />}
        style={{ flexDirection: 'row', gap: 6, minHeight: 48, paddingHorizontal: 16, backgroundColor: palette.card }}
        onPress={() => setOpen(true)}
      />
      <Modal
        transparent
        visible={open}
        onRequestClose={() => setOpen(false)}
        animationType={reducedMotion ? 'none' : 'slide'}
      >
        <View style={ui.modalCanvas}>
          <SafeAreaView style={ui.sheet}>
            <Screen surface>
              <View
                aria-hidden
                style={{
                  alignSelf: 'center',
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: palette.hairline,
                }}
              />
              <View style={ui.horizontal}>
                <Text accessibilityRole="header" style={ui.title}>
                  Currency
                </Text>
                <Button label="Close currencies" variant="link" onPress={() => setOpen(false)} />
              </View>
              <Card style={[ui.actions, { gap: 10 }]}>
                {choices.map((code) => (
                  <Button
                    label={code.toUpperCase()}
                    key={code}
                    variant="chip"
                    selected={currency === code}
                    onPress={() => {
                      setCurrency(code)
                      setOpen(false)
                    }}
                  />
                ))}
              </Card>
            </Screen>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  )
}
