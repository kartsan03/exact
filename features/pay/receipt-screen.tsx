import { ReactNode, useCallback, useState } from 'react'
import { Share, Text, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Attribution } from '@/components/attribution'
import {
  Badge,
  Button,
  Caption,
  Card,
  Disclosure,
  ErrorText,
  ExternalLink,
  HeroAmount,
  Mark,
  Screen,
  StatusPill,
} from '@/components/exact-ui'
import { copy } from '@/constants/copy'
import { theme, useTheme, useUi } from '@/constants/theme'
import { flags } from '@/constants/flags'
import { fiat, fromRaw, shortAddress, time } from '@/lib/format'
import { listReceipts, Receipt } from '@/lib/receipts'

function SlipLine({ label, children }: { label: string; children: ReactNode }) {
  const ui = useUi()
  return (
    <View style={ui.receiptLine}>
      <Text style={ui.receiptLabel}>{label}</Text>
      <Text selectable style={[ui.receiptText, ui.receiptValue]}>
        {children}
      </Text>
    </View>
  )
}

export function ReceiptScreen({ id }: { id: string }) {
  const ui = useUi()
  const { palette } = useTheme()
  const [stored, setReceipt] = useState<Receipt>()
  const [loaded, setLoaded] = useState(false)
  const [details, setDetails] = useState(false)
  const [error, setError] = useState<unknown>()
  const router = useRouter()
  useFocusEffect(
    useCallback(() => {
      let alive = true
      setLoaded(false)
      setDetails(false)
      listReceipts()
        .then((items) => {
          if (alive) setReceipt(items.find((r) => r.id === id))
        })
        .catch((e) => {
          if (alive) setError(e)
        })
        .finally(() => {
          if (alive) setLoaded(true)
        })
      return () => {
        alive = false
      }
    }, [id]),
  )
  const receipt = stored?.id === id && stored.verification.status === 'confirmed' ? stored : undefined
  const v = receipt?.verification
  const received = v?.payeeReceivedRaw ? fromRaw(v.payeeReceivedRaw, receipt!.decimals, 2) : ''
  const explorer = v?.explorer && /^https:\/\/explorer\.solana\.com\/tx\//.test(v.explorer) ? v.explorer : undefined
  const spend = receipt?.spend
  const spendText = spend
    ? `${spend.amount === null ? `${spend.raw} raw units of` : spend.amount} ${spend.symbol}${spend.quoted ? ' (quoted)' : ''}`
    : 'Not available'
  const fee =
    receipt?.cluster === 'devnet'
      ? '0 SOL (sponsored)'
      : receipt?.networkFeeSol === undefined
        ? 'Not available'
        : `${receipt.networkFeeSol} SOL (estimate)`
  const hero = receipt && v && (
    <View testID="receipt-slip" style={{ gap: theme.space.md }}>
      <View style={[ui.inline, { gap: 12 }]}>
        <Mark tone="accent" icon="check" />
        <Text accessibilityRole="header" style={[ui.text, ui.onHero, ui.shrink, { fontFamily: theme.fonts.medium }]}>
          {copy.paid}
        </Text>
      </View>
      <View aria-hidden style={{ height: 36 }} />
      <View style={{ gap: 6 }}>
        <Caption style={{ color: palette.ink }}>Verified amount</Caption>
        <HeroAmount text={`${received} USDC`} run={false} />
        <Text style={[ui.meta, { color: palette.ink }]}>
          {`The payee received ${v.payeeReceivedRaw === v.expectedRaw ? 'exactly ' : ''}${received} USDC`}
        </Text>
      </View>
      <View style={ui.actions}>
        <Badge>{copy[receipt.cluster]}</Badge>
        {receipt.seeker && <Badge accent>Genesis Token holder</Badge>}
      </View>
    </View>
  )
  const stats = receipt &&
    v && [
      { label: 'Status', value: <StatusPill tone="accent">Confirmed</StatusPill> },
      {
        label: 'Fee',
        value: (
          <Text style={[ui.text, ui.number]}>
            {receipt.cluster === 'devnet'
              ? '0 SOL'
              : receipt.networkFeeSol === undefined
                ? '–'
                : `${receipt.networkFeeSol} SOL`}
          </Text>
        ),
      },
      { label: 'Checked', value: <Text style={[ui.text, ui.number]}>{time(v.checkedAt)}</Text> },
    ]
  return (
    <Screen hero={hero || undefined}>
      {receipt && v ? (
        <>
          <View style={[ui.card, ui.inline, { padding: 0, gap: 0, alignItems: 'stretch' }]}>
            {stats!.map((stat, index) => (
              <View
                key={stat.label}
                style={[
                  ui.grow,
                  { padding: 14, gap: 8 },
                  index > 0 && { borderLeftWidth: theme.line, borderColor: palette.hairline },
                ]}
              >
                <Caption>{stat.label}</Caption>
                {stat.value}
              </View>
            ))}
          </View>
          <Button
            label="Share Receipt"
            variant="primary"
            icon="share"
            style={{ gap: 10 }}
            onPress={() => {
              const message = [copy.paid, `${received} USDC · ${copy[receipt.cluster]}`, explorer]
                .filter(Boolean)
                .join('\n')
              void Share.share({ message }).catch(setError)
            }}
          />
          <Disclosure label="Chain proof details" expanded={details} onPress={() => setDetails(!details)} />
          {details && (
            <Card raised style={{ gap: 4 }}>
              <SlipLine label="Bill">
                {fromRaw(v.expectedRaw, receipt.decimals, 2)} USDC{'\n'}≈ {fiat(receipt.fiat, receipt.currency)}
              </SlipLine>
              <SlipLine label="Paid with">{spendText}</SlipLine>
              <SlipLine label="Payee received">{received} USDC</SlipLine>
              <SlipLine label="Network fee">{fee}</SlipLine>
              <SlipLine label="Reference">{shortAddress(receipt.id)}</SlipLine>
              <SlipLine label="Time">
                {time(v.checkedAt)} local{'\n'}
                {new Date(v.checkedAt).toISOString().replace('T', ' ').replace('Z', ' UTC')}
              </SlipLine>
              <Text selectable style={[ui.codeBlock, { marginTop: 8 }]}>
                {JSON.stringify(
                  {
                    signature: v.signature,
                    ...v.chain,
                    expectedRaw: v.expectedRaw,
                    payeeReceivedRaw: v.payeeReceivedRaw,
                  },
                  null,
                  2,
                )}
              </Text>
              {receipt.cluster === 'devnet' && (
                <Text style={ui.meta}>Devnet test, priced at the live mainnet quote</Text>
              )}
              {explorer && <ExternalLink label="View transaction" url={explorer} />}
              <Attribution onchain={receipt.onchain} />
            </Card>
          )}
        </>
      ) : (
        <Card style={ui.hero}>
          <Text accessibilityLiveRegion="polite" style={ui.text}>
            {loaded ? 'Receipt not found on this phone.' : 'Loading receipt…'}
          </Text>
        </Card>
      )}
      <ErrorText error={error} />
      <View style={ui.horizontal}>
        {flags.proof && <Button label={copy.proof} variant="link" onPress={() => router.push('/proof')} />}
        <Button label={copy.home} variant="link" onPress={() => router.replace('/')} />
      </View>
    </Screen>
  )
}
