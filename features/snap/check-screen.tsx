import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Button, Caption, Card, ErrorText, Icon, Screen, UiPressable } from '@/components/exact-ui'
import { copy, splitLabel } from '@/constants/copy'
import { flags } from '@/constants/flags'
import { theme, useTheme, useUi } from '@/constants/theme'
import { ApiError, scanBill } from '@/lib/api'
import type { BillScan } from '@/lib/api-types'
import { billPhotoBase64 } from '@/lib/bill-photo'
import { localCurrency } from '@/lib/currency'
import { BillKeypad, CurrencyPicker, PeopleStepper } from '@/features/charge/bill-inputs'
import { BillScreen } from '@/features/charge/charge-screen'
import { SplitScreen } from '@/features/charge/split-screen'
import { useBillCreation } from '@/features/charge/use-bill-creation'

type Reading =
  { status: 'reading' | 'manual' } | { status: 'read'; scan: BillScan } | { status: 'failed'; message: string }

function scanError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'bad_request') return 'The server could not open this photo. Try a clear photo of the bill.'
    if (error.code === 'timeout') return 'Reading the bill took too long. Try again.'
    if (error.code === 'network' || error.status === 429) return error.message
  }
  return 'Could not read the bill. Try again or type in the amount.'
}

export function CheckScreen({ uri = '', sample = false }: { uri?: string; sample?: boolean }) {
  const ui = useUi()
  const { palette } = useTheme()
  const source: string | number = sample ? require('@/assets/images/sample-receipt.png') : uri
  const [phoneCurrency] = useState(localCurrency)
  const [reading, setReading] = useState<Reading>({ status: 'reading' })
  const [attempt, setAttempt] = useState(0)
  const [amount, setAmount] = useState('0')
  const [editing, setEditing] = useState(false)
  const [currency, setCurrency] = useState(phoneCurrency)
  const [people, setPeople] = useState(1)
  const { result, busy, error, ready, needsWallet, create, reset, connect } = useBillCreation()

  useEffect(() => {
    let active = true
    async function read() {
      try {
        if (!source) throw new Error('No photo')
        // Expo Image resolves bundled resources in Android release builds.
        const image = typeof source === 'number' ? await Image.loadAsync(source) : source
        const base64 = await billPhotoBase64(image)
        if (!active) return
        const scan = await scanBill({ image: base64, currency: phoneCurrency })
        if (!active) return
        setAmount(scan.total ?? '0')
        setCurrency(scan.currency ?? phoneCurrency)
        setEditing(scan.total === null)
        setReading({ status: 'read', scan })
      } catch (e) {
        if (active) setReading({ status: 'failed', message: scanError(e) })
      }
    }
    void read()
    return () => {
      active = false
    }
  }, [attempt, phoneCurrency, source])

  if (result) {
    if ('bill' in result) return <BillScreen bill={result.bill} close={reset} />
    return (
      <SplitScreen
        {...result}
        close={() => {
          reset()
          setPeople(1)
        }}
      />
    )
  }

  const scan = reading.status === 'read' ? reading.scan : undefined
  const candidates = scan?.candidates.filter((candidate) => candidate.amount !== scan.total) ?? []
  const count = flags.split ? people : 1
  const amountLabel = `${amount} ${currency.toUpperCase()}`
  // The photo and what was read from it sit on the atmosphere; the choices for the bill sit on the sheet.
  const hero = (
    <>
      <View style={[ui.inline, { gap: 14 }]}>
        {source !== '' && (
          <Image
            source={source}
            contentFit="cover"
            accessible
            accessibilityLabel="Bill photo"
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              borderWidth: 2,
              borderColor: palette.frostLine,
              backgroundColor: palette.frost,
            }}
          />
        )}
        <View style={[ui.shrink, { gap: 2 }]}>
          <Text style={[ui.text, ui.onHero, { fontFamily: theme.fonts.medium }]}>Paper bill</Text>
          <Text style={ui.heroCaption}>{sample ? 'Sample receipt' : 'Your photo'}</Text>
        </View>
      </View>
      <View aria-hidden style={{ height: 20 }} />
      {reading.status === 'reading' && (
        <Text style={[ui.text, { color: palette.ink }]} accessibilityLiveRegion="polite">
          Reading the bill…
        </Text>
      )}
      {(reading.status === 'manual' || scan) && (
        <View style={{ gap: 8 }}>
          {scan?.line && (
            <View style={{ gap: theme.space.xs, alignItems: 'flex-start' }}>
              <Text style={[ui.caption, { color: palette.ink }]}>We read</Text>
              <View
                style={{
                  borderRadius: theme.radii.tile,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  backgroundColor: palette.glass,
                  borderWidth: theme.line,
                  borderColor: palette.glassLine,
                }}
              >
                <Text style={ui.receiptText}>{scan.line}</Text>
              </View>
            </View>
          )}
          <UiPressable
            accessibilityRole="button"
            accessibilityLabel={amountLabel}
            accessibilityState={{ disabled: busy, expanded: editing }}
            disabled={busy}
            onPress={() => setEditing((shown) => !shown)}
            style={[ui.inline, { minHeight: theme.touch, borderRadius: theme.radii.button, gap: 10 }]}
            pressedStyle={{ opacity: theme.pressedOpacity }}
          >
            <Text style={[ui.primary, ui.shrink]} adjustsFontSizeToFit numberOfLines={1}>
              {amountLabel}
            </Text>
            <View
              aria-hidden
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: palette.glass,
                transform: [{ rotate: editing ? '180deg' : '0deg' }],
              }}
            >
              <Icon name="chevronDown" color={palette.ink} size={16} />
            </View>
          </UiPressable>
        </View>
      )}
    </>
  )
  return (
    <Screen hero={hero}>
      {reading.status === 'failed' && (
        <Card style={{ gap: 6 }}>
          <ErrorText error={reading.message} />
          <Button
            label="Try again"
            variant="link"
            onPress={() => {
              setReading({ status: 'reading' })
              setAttempt((n) => n + 1)
            }}
          />
          <Button
            label="Type it in instead"
            variant="link"
            onPress={() => {
              setEditing(true)
              setReading({ status: 'manual' })
            }}
          />
        </Card>
      )}
      {(reading.status === 'manual' || scan) && (
        <>
          {scan?.source === 'largest' && (
            <View style={[ui.inline, { alignItems: 'flex-start' }]}>
              <Icon name="alert" color={palette.stopInk} size={16} />
              <Text style={[ui.text, ui.shrink]}>
                No line said total. This is the largest amount on the bill: check it.
              </Text>
            </View>
          )}
          {scan?.total === null && <Text style={ui.text}>Could not find an amount on this photo. Type it in.</Text>}
          {editing && <BillKeypad setAmount={setAmount} disabled={busy} />}
          <Card style={{ gap: 12 }}>
            <View style={[ui.horizontal, { flexWrap: 'wrap' }]}>
              <CurrencyPicker
                currency={currency}
                setCurrency={setCurrency}
                billCurrency={scan?.currency ?? phoneCurrency}
                disabled={busy}
              />
              {flags.split && <PeopleStepper people={people} setPeople={setPeople} disabled={busy} />}
            </View>
            {candidates.length > 0 && (
              <View style={{ gap: 8 }}>
                <Caption>Other amounts on the bill</Caption>
                <View style={ui.actions}>
                  {candidates.map(({ amount: candidate, line }) => {
                    const label = `${candidate} ${currency.toUpperCase()}`
                    return (
                      <UiPressable
                        key={`${candidate}-${line}`}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ disabled: busy }}
                        disabled={busy}
                        onPress={() => setAmount(candidate)}
                        style={ui.chipTarget}
                      >
                        <View style={[ui.chip, { backgroundColor: palette.canvas, borderColor: palette.hairline }]}>
                          <Text style={[ui.chipText, ui.number, busy && ui.muted]}>{label}</Text>
                        </View>
                      </UiPressable>
                    )
                  })}
                </View>
              </View>
            )}
          </Card>
          {needsWallet && (
            <>
              <Text style={ui.text}>{copy.receivingWallet}</Text>
              <Button label={copy.connect} icon="wallet" style={{ gap: 10 }} disabled={busy} onPress={connect} />
            </>
          )}
          <Button
            label={count >= 2 ? splitLabel(count) : `Charge ${amountLabel}`}
            money
            variant="primary"
            icon={count >= 2 ? 'split' : 'arrowRight'}
            style={{ gap: 10 }}
            disabled={!ready || busy || !(Number(amount) > 0) || needsWallet}
            onPress={() => {
              void create(amount, currency, count)
            }}
          />
          <ErrorText error={error} />
        </>
      )}
      <View style={[ui.inline, { alignItems: 'flex-start' }]}>
        <Icon name="shield" color={palette.secondary} size={16} />
        <Text style={[ui.meta, ui.shrink]}>The photo is read on the Exact server and is not stored.</Text>
      </View>
    </Screen>
  )
}
