import { useCallback, useRef, useState } from 'react'
import { Modal, ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera'
import * as ImagePicker from 'expo-image-picker'
import Clipboard from '@react-native-clipboard/clipboard'
import { useFocusEffect, useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Path, Rect } from 'react-native-svg'
import { Attribution } from '@/components/attribution'
import {
  AvatarStack,
  BarMeter,
  Button,
  Caption,
  ErrorText,
  HeroAmount,
  Icon,
  IconButton,
  Mark,
  Screen,
  SectionHeader,
  StatusPill,
  UiPressable,
} from '@/components/exact-ui'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { flags } from '@/constants/flags'
import { copy } from '@/constants/copy'
import { theme, useTheme, useUi } from '@/constants/theme'
import { selectBillPhoto } from '@/features/snap/selected-photo'
import { readSpendable, type Spendable } from '@/features/widget/spendable'
import { findLink } from '@/lib/link'
import { samples } from '@/lib/api'
import { fromRaw } from '@/lib/format'
import { useMode } from '@/lib/mode'
import { listReceipts, type Receipt } from '@/lib/receipts'

// The Exact monogram, the same geometric E as the launcher icon. Decorative: the word "Exact" beside it is the label.
function ExactMark() {
  return (
    <Svg
      width={30}
      height={30}
      viewBox="0 0 32 32"
      fill="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Rect x={1} y={1} width={30} height={30} rx={8} fill="rgba(20,27,31,0.72)" stroke="rgba(255,255,255,0.22)" />
      <Path
        d="M22 9h-8l-4 4v10h12M10 16h10"
        stroke="#ffffff"
        strokeWidth={2.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function SampleAction({
  label,
  description,
  icon,
  tone,
  disabled,
  onPress,
}: {
  label: string
  description: string
  icon: 'arrowUpRight' | 'shield' | 'bill'
  tone?: 'accent' | 'indigo' | 'stop'
  disabled: boolean
  onPress: () => void
}) {
  const ui = useUi()
  const { palette } = useTheme()
  return (
    <UiPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={ui.listRow}
      pressedStyle={ui.pressedRow}
    >
      <Mark tone={tone} icon={icon} />
      <View style={[ui.grow, { gap: 2 }]}>
        <Text style={[ui.text, { fontFamily: theme.fonts.medium }]}>{label}</Text>
        <Text style={ui.meta}>{description}</Text>
      </View>
      <Icon name="chevronRight" color={palette.secondary} size={18} />
    </UiPressable>
  )
}

// The wallet's last check, split by token: one card per token with its part of the figure.
function Buckets({ spendable }: { spendable: Spendable }) {
  const ui = useUi()
  const buckets = Array.isArray(spendable.buckets)
    ? spendable.buckets.filter((b) => typeof b?.symbol === 'string' && Number.isFinite(b.amount))
    : []
  if (!buckets.length) return null
  const currency = spendable.currency.toUpperCase()
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader
        title="Spendable by token"
        caption={spendable.cluster === 'devnet' ? 'Devnet test tokens' : 'Last wallet check'}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10, paddingRight: 20 }}
        style={{ marginRight: -20 }}
      >
        {buckets.map((bucket) => {
          const share = spendable.amount > 0 ? bucket.amount / spendable.amount : 0
          return (
            <View
              key={bucket.symbol}
              accessible
              accessibilityLabel={`${bucket.symbol}: ${money(bucket.amount)} ${currency}`}
              style={[ui.card, { width: 156, gap: 12, borderRadius: 22 }]}
            >
              <Text style={[ui.caption, { textTransform: 'none' }]}>{bucket.symbol}</Text>
              <BarMeter share={share} />
              <View style={{ gap: 2 }}>
                <HeroAmount
                  text={`${money(bucket.amount)} ${currency}`}
                  run={false}
                  style={{ fontSize: 26, lineHeight: 30, letterSpacing: -1 }}
                />
                <Caption>{`${Math.round(share * 100)}% of spendable`}</Caption>
              </View>
            </View>
          )
        })}
      </ScrollView>
    </View>
  )
}

function Recent({ receipts }: { receipts: Receipt[] }) {
  const ui = useUi()
  const router = useRouter()
  if (!receipts.length) return null
  return (
    <View style={{ gap: 8 }}>
      <SectionHeader
        title="Recent"
        caption="Verified on chain"
        right={
          flags.proof ? <Button label="See all" variant="chip" caps onPress={() => router.push('/proof')} /> : undefined
        }
      />
      {receipts.map((r) => {
        const amount = `${fromRaw(r.verification.payeeReceivedRaw!, r.decimals, 2)} USDC`
        const day = new Date(r.verification.checkedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        return (
          <UiPressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={`Receipt for ${amount}, ${copy[r.cluster]}, ${day}`}
            style={ui.listRow}
            pressedStyle={ui.pressedRow}
            onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: r.id } })}
          >
            <Mark tone="accent" icon={r.kind === 'charge' ? 'arrowDownLeft' : 'arrowUpRight'} />
            <View style={[ui.grow, { gap: 2 }]}>
              <Text style={[ui.text, ui.number]}>{amount}</Text>
              <Caption>{`${r.kind === 'charge' ? 'Received' : 'Paid'} · ${day}`}</Caption>
            </View>
            <StatusPill tone="accent">Verified</StatusPill>
          </UiPressable>
        )
      })}
    </View>
  )
}

export function PayScreen() {
  const ui = useUi()
  const { palette } = useTheme()
  const { height } = useWindowDimensions()
  const router = useRouter()
  const wallet = useSeekerWallet()
  const { mode, ready } = useMode()
  const [permission, requestPermission] = useCameraPermissions()
  const [scanning, setScanning] = useState(false)
  const scanned = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [spendable, setSpendable] = useState<Spendable | null>(null)
  const [receipts, setReceipts] = useState<Receipt[]>([])
  useFocusEffect(
    useCallback(() => {
      let alive = true
      void Promise.all([readSpendable(), listReceipts().catch(() => [])]).then(([s, r]) => {
        if (!alive) return
        setSpendable(s)
        setReceipts(r.slice(0, 3))
      })
      return () => {
        alive = false
      }
    }, []),
  )
  const open = (text: string) => {
    const link = findLink(text)
    setScanning(false)
    router.push({ pathname: '/review', params: { link } })
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  async function allowCamera(message: string) {
    const result = permission?.granted ? permission : await requestPermission()
    if (!result.granted) throw new Error(message)
  }
  async function sample(id: string) {
    const data = await samples(mode)
    const found = data.samples.find((s) => s.id === id)
    if (!found) throw new Error('This sample is not available right now.')
    router.push({
      pathname: '/review',
      params: { link: findLink(found.link), cluster: id === 'lookalike' ? 'mainnet' : found.cluster },
    })
  }
  const shown = spendable && spendable.cluster === mode ? spendable : null
  const hero = (
    <>
      <View style={ui.horizontal}>
        <View style={ui.inline}>
          <ExactMark />
          <Text style={[ui.text, ui.onHero, { fontFamily: theme.fonts.medium, fontSize: 18, letterSpacing: -0.3 }]}>
            Exact
          </Text>
        </View>
        <Button
          label={wallet.account ? 'Wallet connected' : copy.connect}
          variant="frost"
          icon={wallet.account ? 'check' : 'wallet'}
          style={{ minHeight: 44, paddingHorizontal: 14, gap: 8 }}
          testID={wallet.account ? undefined : 'connect-with-seeker'}
          selected={!!wallet.account}
          disabled={!ready || busy}
          onPress={() => {
            if (wallet.account) router.push(flags.proof ? '/proof' : '/wallet')
            else
              void run(async () => {
                await wallet.connect()
              })
          }}
        />
      </View>
      <View aria-hidden style={{ height: Math.max(28, Math.min(112, height * 0.12)) }} />
      <View style={{ gap: 6 }}>
        <Caption style={{ color: palette.ink }}>
          {shown ? `Spendable now · ${copy[mode]}` : `Solana Pay · ${copy[mode]}`}
        </Caption>
        {shown ? (
          <>
            <HeroAmount text={`${money(shown.amount)} ${shown.currency.toUpperCase()}`} size="hero" />
            <Attribution />
          </>
        ) : (
          <Text accessibilityRole="header" style={[ui.headline, { paddingBottom: 6 }]}>
            Pay with what you hold.
          </Text>
        )}
      </View>
      <View style={[ui.inline, { gap: 10 }]}>
        {flags.cameraScan && (
          <Button
            label="Scan a QR"
            variant="primary"
            caps
            icon="scan"
            style={[ui.grow, { gap: 10 }]}
            disabled={!ready || busy}
            onPress={() => {
              void run(async () => {
                await allowCamera('Allow camera access to scan a QR.')
                scanned.current = false
                setScanning(true)
              })
            }}
          />
        )}
        <Button
          label="Paste"
          variant="glass"
          caps
          icon="paste"
          style={[ui.grow, { gap: 10, minHeight: 56 }]}
          disabled={!ready || busy}
          onPress={() => {
            void run(async () => open(await Clipboard.getString()))
          }}
        />
        {flags.imageScan && (
          <IconButton
            icon="image"
            label="QR from an image"
            size={56}
            style={{ backgroundColor: palette.glass, borderColor: palette.glassLine }}
            disabled={!ready || busy}
            onPress={() => {
              void run(async () => {
                const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
                if (result.canceled) return
                const codes = await scanFromURLAsync(result.assets[0].uri, ['qr'])
                const code = codes.find((c) => /solana:/i.test(c.data))
                if (!code) throw new Error('No Solana Pay QR found in this image.')
                open(code.data)
              })
            }}
          />
        )}
      </View>
    </>
  )
  return (
    <>
      <Screen hero={hero}>
        <ErrorText error={error} />
        <SectionHeader title="Try it without a wallet" caption="No wallet · no funds needed" />
        <View style={{ gap: 8 }}>
          <SampleAction
            label={copy.demo}
            description="Review a friend's bill split and pick a token"
            icon="arrowUpRight"
            tone="accent"
            disabled={!ready || busy}
            onPress={() => {
              void run(() => sample('cafe'))
            }}
          />
          <SampleAction
            label={copy.lookalike}
            description="See how a fake USDC request is stopped"
            icon="shield"
            tone="stop"
            disabled={!ready || busy}
            onPress={() => {
              void run(() => sample('lookalike'))
            }}
          />
          {flags.snapBill && (
            <SampleAction
              label={copy.sampleReceipt}
              description="Read a paper receipt and split it with friends"
              icon="bill"
              tone="indigo"
              disabled={!ready || busy}
              onPress={() => router.push({ pathname: '/bill-check', params: { sample: '1' } })}
            />
          )}
        </View>
        {shown && <Buckets spendable={shown} />}
        {flags.snapBill && (
          <View style={[ui.card, { gap: 14, padding: 20, borderRadius: 28 }]}>
            <View style={ui.horizontal}>
              <AvatarStack people={6} max={4} size={42} />
              <Caption>Up to 6 people</Caption>
            </View>
            <View style={{ gap: 4 }}>
              <Text style={ui.title}>Split a paper bill</Text>
              <Text style={ui.meta}>Photograph a receipt, check the total and share the bill.</Text>
            </View>
            <View style={[ui.inline, { gap: 10 }]}>
              <Button
                label={copy.snapBill}
                variant="primary"
                icon="camera"
                style={[ui.grow, { gap: 8, minHeight: 52 }]}
                disabled={!ready || busy}
                onPress={() => {
                  void run(async () => {
                    await allowCamera('Allow camera access to take a photo of the bill.')
                    router.push('/bill-camera')
                  })
                }}
              />
              <Button
                label={copy.billFromPhoto}
                icon="image"
                style={[ui.grow, { gap: 8, minHeight: 52, backgroundColor: palette.raised }]}
                disabled={!ready || busy}
                onPress={() => {
                  void run(async () => {
                    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
                    if (result.canceled) return
                    selectBillPhoto(result.assets[0].uri)
                    router.push('/bill-check')
                  })
                }}
              />
            </View>
          </View>
        )}
        <Recent receipts={receipts} />
      </Screen>
      {flags.cameraScan && (
        <Modal visible={scanning} onRequestClose={() => setScanning(false)}>
          <SafeAreaView style={[ui.screen, { backgroundColor: palette.heroTop }]}>
            <CameraView
              style={ui.screen}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={
                scanning
                  ? ({ data }) => {
                      if (scanned.current) return
                      scanned.current = true
                      try {
                        open(data)
                      } catch (e) {
                        setError(e)
                        setScanning(false)
                      }
                    }
                  : undefined
              }
            />
            <View style={{ padding: 20 }}>
              <Button label="Cancel scan" variant="frost" onPress={() => setScanning(false)} />
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  )
}
