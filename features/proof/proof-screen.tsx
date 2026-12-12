import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import {
  Badge,
  Button,
  Caption,
  Card,
  ErrorText,
  ExternalLink,
  HeroAmount,
  Icon,
  Mark,
  Row,
  Screen,
  StatusPill,
  UiPressable,
} from '@/components/exact-ui'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { theme, useTheme, useUi } from '@/constants/theme'
import { flags } from '@/constants/flags'
import { copy } from '@/constants/copy'
import { useMode } from '@/lib/mode'
import { useAppearance } from '@/lib/appearance'
import { listPending, listReceipts, PaymentRecord, Receipt, saveReceipt } from '@/lib/receipts'
import { verify } from '@/lib/api'
import { fromRaw, shortAddress, time } from '@/lib/format'
import { notifyPaid } from '@/lib/notify'
import { useSgt } from '@/lib/use-sgt'
import app from '@/app.json'

// A row of equal options in one soft track; the chosen one is lifted onto the canvas.
function Segmented<T extends string>({
  options,
  value,
  disabled,
  onChange,
}: {
  options: readonly (readonly [T, string])[]
  value: T
  disabled: boolean
  onChange: (choice: T) => void
}) {
  const ui = useUi()
  const { palette } = useTheme()
  return (
    <View style={[ui.inline, { gap: 4, padding: 4, borderRadius: theme.radii.chip, backgroundColor: palette.surface }]}>
      {options.map(([choice, label]) => {
        const active = value === choice
        return (
          <UiPressable
            key={choice}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(choice)}
            style={[
              ui.grow,
              {
                minHeight: 44,
                borderRadius: theme.radii.chip,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 6,
              },
              active && [{ backgroundColor: palette.canvas }, ui.lift],
            ]}
          >
            {active && (
              <View aria-hidden style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: palette.ink }} />
            )}
            <Text style={[ui.pillText, { fontSize: 12 }, !active && ui.muted]}>{label}</Text>
          </UiPressable>
        )
      })}
    </View>
  )
}

export function ProofScreen() {
  const ui = useUi()
  const { palette } = useTheme()
  const { appearance, ready, setAppearance } = useAppearance()
  const { mode, setMode } = useMode()
  const wallet = useSeekerWallet()
  const sgt = useSgt(wallet.account?.address)
  const [receipts, setReceipts] = useState<Receipt[]>()
  const [pending, setPending] = useState<PaymentRecord[]>([])
  const [error, setError] = useState<unknown>()
  const [checkingId, setCheckingId] = useState<string>()
  const checking = checkingId !== undefined
  const [message, setMessage] = useState('')
  const router = useRouter()
  const load = useCallback(async () => {
    const [saved, waiting] = await Promise.all([listReceipts(), listPending()])
    setReceipts(saved)
    setPending(waiting)
  }, [])
  useFocusEffect(
    useCallback(() => {
      void load().catch(setError)
    }, [load]),
  )
  async function check(record: PaymentRecord) {
    if (checking) return
    setCheckingId(record.id)
    setError(undefined)
    setMessage('')
    try {
      const result = await verify({ link: record.link, cluster: record.cluster })
      if (result.status === 'confirmed') {
        const receipt = await saveReceipt(record, result)
        if (record.kind === 'charge') void notifyPaid(fromRaw(result.payeeReceivedRaw!, record.decimals, 2))
        await load()
        router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })
      } else if (result.status === 'short') setError(new Error(copy.short))
      else if (result.status === 'failed') setError(new Error('The payment failed on chain.'))
      else setMessage('Not seen on chain yet. You can check again.')
    } catch (e) {
      setError(e)
    } finally {
      setCheckingId(undefined)
    }
  }
  const count = receipts?.length ?? 0
  const hero = (
    <>
      <View style={ui.horizontal}>
        <View style={[ui.inline, ui.shrink, { gap: 12 }]}>
          <Mark tone="frost" icon="shield" />
          <View style={[ui.shrink, { gap: 2 }]}>
            <Text style={[ui.text, ui.onHero, { fontFamily: theme.fonts.medium }]}>Proof of payment</Text>
            <Text style={ui.heroCaption}>Checked on chain</Text>
          </View>
        </View>
        <Badge onHero>{copy[mode]}</Badge>
      </View>
      <View aria-hidden style={{ height: 36 }} />
      <View style={{ gap: 6 }}>
        <Caption style={{ color: palette.ink }}>Saved on this phone</Caption>
        <HeroAmount text={`${count} ${count === 1 ? 'receipt' : 'receipts'}`} run={false} />
      </View>
    </>
  )
  return (
    <Screen hero={hero}>
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={ui.title}>
          Receipts
        </Text>
        {!receipts?.length && (
          <Text style={ui.meta}>{receipts ? 'Your verified payments will appear here.' : 'Loading receipts…'}</Text>
        )}
        {receipts?.map((r) => {
          const label = `${fromRaw(r.verification.payeeReceivedRaw!, r.decimals, 2)} USDC · ${copy[r.cluster]}`
          const checkedAt = time(r.verification.checkedAt)
          const date = new Date(r.verification.checkedAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
          return (
            <UiPressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`${label} · ${checkedAt}`}
              style={ui.listRow}
              pressedStyle={ui.pressedRow}
              onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: r.id } })}
            >
              <Mark tone="accent" icon={r.kind === 'charge' ? 'arrowDownLeft' : 'arrowUpRight'} />
              <View style={[ui.grow, { gap: 4 }]}>
                <Text style={[ui.text, ui.number]}>{label}</Text>
                <View style={[ui.inline, { flexWrap: 'wrap', gap: 6 }]}>
                  <StatusPill tone="accent">Success</StatusPill>
                  <Text style={ui.meta}>{date}</Text>
                </View>
              </View>
              <Icon name="chevronRight" color={palette.secondary} size={18} />
            </UiPressable>
          )
        })}
      </View>
      {pending.length > 0 && (
        <Card style={{ gap: 4 }}>
          {pending.map((r, index) => (
            <Row key={r.id} index={index} separator={index < pending.length - 1}>
              <View style={ui.horizontal}>
                <Text style={[ui.text, ui.shrink]}>
                  {r.kind === 'charge' ? 'Open bill' : 'Payment to check'} · {copy[r.cluster]}
                </Text>
                <StatusPill>Pending</StatusPill>
              </View>
              <Button
                label={checkingId === r.id ? 'Verifying…' : `Check payment · ${time(r.createdAt)}`}
                variant="link"
                disabled={checking}
                onPress={() => {
                  void check(r)
                }}
              />
            </Row>
          ))}
        </Card>
      )}
      {message && <Text style={ui.text}>{message}</Text>}
      {flags.sgt && wallet.account && (
        <Card style={{ gap: 6 }}>
          <View style={[ui.inline, { gap: 12 }]}>
            <Mark tone="indigo" icon="spark" />
            <View style={[ui.grow, { gap: 2 }]}>
              <Text style={[ui.text, { fontFamily: theme.fonts.medium }]}>Seeker Genesis Token</Text>
              <Text accessibilityLiveRegion="polite" style={[ui.text, !sgt.isError && sgt.data?.holds && ui.verified]}>
                {sgt.isError
                  ? 'Could not check right now'
                  : sgt.data
                    ? sgt.data.holds
                      ? `Held · member #${sgt.data.memberNumber}`
                      : 'Not in this wallet'
                    : 'Checking…'}
              </Text>
            </View>
          </View>
          <Text style={ui.meta}>Read from Solana mainnet. Nothing is sent or signed.</Text>
        </Card>
      )}
      {wallet.account && (
        <Card style={{ gap: 10 }}>
          <View style={[ui.inline, { gap: 12 }]}>
            <Mark icon="wallet" />
            <View style={[ui.grow, { gap: 2 }]}>
              <Text style={[ui.text, { fontFamily: theme.fonts.medium }]}>Wallet</Text>
              <Text style={ui.receiptText}>{shortAddress(wallet.account.address)}</Text>
            </View>
          </View>
          <Button
            label="Disconnect"
            onPress={() => {
              void wallet.disconnect().catch(setError)
            }}
            style={{ backgroundColor: palette.canvas }}
          />
        </Card>
      )}
      <Text accessibilityRole="header" style={[ui.title, { paddingTop: 6 }]}>
        Settings
      </Text>
      <Card style={{ gap: 10 }}>
        <Text style={ui.text}>Mode: {copy[mode]}</Text>
        <View style={ui.actions}>
          <Button
            label={copy.devnet}
            variant="chip"
            selected={mode === 'devnet'}
            disabled={checking}
            onPress={() => {
              void setMode('devnet').catch(setError)
            }}
          />
          {flags.mainnet && (
            <Button
              label={copy.mainnet}
              variant="chip"
              selected={mode === 'mainnet'}
              disabled={checking}
              onPress={() => {
                void setMode('mainnet').catch(setError)
              }}
            />
          )}
        </View>
      </Card>
      <Card style={{ gap: 10 }}>
        <Text style={ui.text}>Appearance</Text>
        <Segmented
          options={
            [
              ['system', 'System'],
              ['dark', 'Dark'],
              ['light', 'Light'],
            ] as const
          }
          value={appearance}
          disabled={!ready}
          onChange={(choice) => {
            void setAppearance(choice).catch(setError)
          }}
        />
      </Card>
      <Card style={{ gap: 6 }}>
        <ExternalLink label="Powered by CoinGecko API" url="https://www.coingecko.com/en/api/" />
        <Caption>Version {app.expo.version}</Caption>
        <Text style={ui.meta}>
          No physical Seeker was used to build this; Seeker features are tested on an emulator.
        </Text>
      </Card>
      <ErrorText error={error} />
      <Button label={copy.home} variant="link" onPress={() => router.replace('/')} />
    </Screen>
  )
}
