import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { Attribution } from '@/components/attribution'
import {
  Badge,
  Button,
  Caption,
  Card,
  ErrorText,
  HeroAmount,
  Mark,
  Screen,
  StatusPill,
  TabHeading,
} from '@/components/exact-ui'
import { theme, useTheme, useUi } from '@/constants/theme'
import { copy, splitLabel } from '@/constants/copy'
import { flags } from '@/constants/flags'
import * as api from '@/lib/api'
import type { Bill } from '@/lib/api-types'
import { currencies, localCurrency } from '@/lib/currency'
import { fromRaw, time } from '@/lib/format'
import { saveReceipt } from '@/lib/receipts'
import { notifyPaid, prepareNotifications } from '@/lib/notify'
import { AwakeQr, billRecord } from './bill'
import { BillKeypad, CurrencyPicker, PeopleStepper } from './bill-inputs'
import { useBillCreation } from './use-bill-creation'
import { SplitScreen } from './split-screen'

export function BillScreen({ bill, close }: { bill: Bill; close: () => void }) {
  const ui = useUi()
  const { palette } = useTheme()
  const router = useRouter()
  const [focused, setFocused] = useState(false)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )
  const saved = useRef(false)
  const [receiptSaved, setReceiptSaved] = useState(false)
  const permissionAsked = useRef(false)
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    if (focused && !permissionAsked.current) {
      permissionAsked.current = true
      void prepareNotifications()
    }
  }, [focused])
  const query = useQuery({
    queryKey: ['bill-verification', bill.link, bill.cluster],
    queryFn: () => api.verify({ link: bill.link, cluster: bill.cluster }),
    enabled: focused,
    refetchInterval: (q) => (['confirmed', 'short', 'failed'].includes(q.state.data?.status ?? '') ? false : 2000),
    retry: false,
  })
  useEffect(() => {
    const verification = query.data
    if (!focused || verification?.status !== 'confirmed' || saved.current) return
    saved.current = true
    void (async () => {
      try {
        await saveReceipt(billRecord(bill), verification)
        setReceiptSaved(true)
        void notifyPaid(fromRaw(verification.payeeReceivedRaw!, 6, 2))
      } catch (e) {
        saved.current = false
        setError(e)
      }
    })()
  }, [bill, focused, query.data])
  const confirmed = query.data?.status === 'confirmed'
  const failed = query.data?.status === 'short' || query.data?.status === 'failed'
  const hero = (
    <>
      <View style={ui.horizontal}>
        <View style={[ui.inline, ui.shrink, { gap: 12 }]}>
          <Mark tone={confirmed ? 'accent' : 'frost'} icon={confirmed ? 'check' : 'charge'} />
          <Text style={[ui.text, ui.onHero, ui.shrink, { fontFamily: theme.fonts.medium }]}>
            {confirmed ? 'Payment received' : 'Show this QR to the payer'}
          </Text>
        </View>
        <Badge onHero>{copy[bill.cluster]}</Badge>
      </View>
      <View aria-hidden style={{ height: 28 }} />
      <View style={{ gap: 6 }}>
        <Caption style={{ color: palette.ink }}>Amount due</Caption>
        <HeroAmount text={`${bill.usdc} USDC`} run={false} />
        <Text style={[ui.text, ui.number]}>
          {bill.fiat} {bill.currency.toUpperCase()} = {bill.usdc} USDC
        </Text>
        <Text style={[ui.meta, { color: palette.ink }]}>Rate checked {time(bill.rateAt)}</Text>
      </View>
      <Attribution />
    </>
  )
  return (
    <Screen hero={hero}>
      {focused && !confirmed && <AwakeQr link={bill.link} />}
      <Card style={{ gap: 10 }}>
        <View style={[ui.inline, { gap: 12 }]}>
          <StatusPill tone={confirmed ? 'accent' : failed ? 'stop' : 'neutral'}>
            {confirmed ? 'Success' : failed ? 'Stopped' : 'Pending'}
          </StatusPill>
        </View>
        <Text accessibilityLiveRegion="polite" style={[ui.text, confirmed && ui.verified, failed && ui.danger]}>
          {query.data?.status === 'short'
            ? copy.short
            : query.data?.status === 'failed'
              ? 'The payment failed on chain.'
              : query.data?.status === 'confirmed'
                ? receiptSaved
                  ? copy.paid
                  : 'Payment confirmed. Saving receipt…'
                : 'Waiting for payment…'}
        </Text>
        <ErrorText error={error || query.error} />
        {(error || query.isError) && (
          <Button
            label="Check again"
            variant="link"
            onPress={() => {
              void query.refetch()
            }}
          />
        )}
      </Card>
      {flags.onePhone && !confirmed && (
        <Button
          label={copy.onePhone}
          icon="arrowUpRight"
          style={{ gap: 10, minHeight: 52 }}
          onPress={() => router.push({ pathname: '/review', params: { link: bill.link, cluster: bill.cluster } })}
        />
      )}
      {receiptSaved && (
        <Button
          label="View receipt"
          variant="primary"
          icon="receipts"
          style={{ gap: 10 }}
          onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: bill.reference } })}
        />
      )}
      <Button label={copy.newBill} icon="plus" style={{ gap: 10, minHeight: 52 }} onPress={close} />
    </Screen>
  )
}
export function ChargeScreen() {
  const ui = useUi()
  const { palette } = useTheme()
  const { result, busy, error, ready, needsWallet, create, reset, connect } = useBillCreation()
  const [amount, setAmount] = useState('0')
  const [currency, setCurrency] = useState(() => {
    const code = localCurrency()
    return currencies.includes(code) ? code : 'usd'
  })
  const [people, setPeople] = useState(1)
  const count = flags.split ? people : 1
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
  const hero = (
    <>
      <TabHeading title={copy.charge} />
      <View aria-hidden style={{ height: 20 }} />
      <View style={{ gap: 4, alignItems: 'center' }}>
        <Caption style={{ color: palette.ink }}>{count >= 2 ? `Bill for ${count} people` : 'Amount to charge'}</Caption>
        <HeroAmount text={`${amount} ${currency.toUpperCase()}`} size="hero" run={false} center />
      </View>
    </>
  )
  return (
    <Screen hero={hero}>
      <View style={[ui.horizontal, { flexWrap: 'wrap' }]}>
        <CurrencyPicker currency={currency} setCurrency={setCurrency} disabled={busy} />
        {flags.split && <PeopleStepper people={people} setPeople={setPeople} disabled={busy} />}
      </View>
      <BillKeypad setAmount={setAmount} disabled={busy} />
      {needsWallet && (
        <Button label={copy.connect} icon="wallet" style={{ gap: 10 }} disabled={busy} onPress={connect} />
      )}
      <Button
        label={count >= 2 ? splitLabel(count) : copy.showQr}
        variant="primary"
        icon={count >= 2 ? 'split' : 'arrowRight'}
        style={{ gap: 10 }}
        disabled={!ready || busy || !(Number(amount) > 0) || needsWallet}
        onPress={() => {
          void create(amount, currency, count)
        }}
      />
      <ErrorText error={error} />
    </Screen>
  )
}
