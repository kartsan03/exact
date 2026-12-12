import { useCallback, useEffect, useRef, useState } from 'react'
import { Share, Text, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { queryOptions, useQueries } from '@tanstack/react-query'
import { Attribution } from '@/components/attribution'
import {
  AvatarStack,
  Badge,
  Button,
  Caption,
  Card,
  ErrorText,
  HeroAmount,
  Icon,
  Mark,
  Screen,
  SectionHeader,
  StatusPill,
  UiPressable,
} from '@/components/exact-ui'
import { allPaidLabel, copy, shareLabel, shareMessage, splitLabel } from '@/constants/copy'
import { flags } from '@/constants/flags'
import { theme, useTheme, useUi } from '@/constants/theme'
import * as api from '@/lib/api'
import type { Bill } from '@/lib/api-types'
import { fromRaw } from '@/lib/format'
import { notifyPaid, prepareNotifications } from '@/lib/notify'
import { saveReceipt } from '@/lib/receipts'
import { AwakeQr, billRecord } from './bill'

export function SplitScreen({
  bills,
  amount,
  currency,
  close,
}: {
  bills: Bill[]
  amount: string
  currency: string
  close: () => void
}) {
  const ui = useUi()
  const { palette } = useTheme()
  const router = useRouter()
  const [focused, setFocused] = useState(false)
  const [selected, setSelected] = useState<number>()
  const [saveErrors, setSaveErrors] = useState<Record<string, unknown>>({})
  const handled = useRef(new Set<string>())
  const permissionAsked = useRef(false)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )
  useEffect(() => {
    if (focused && !permissionAsked.current) {
      permissionAsked.current = true
      void prepareNotifications()
    }
  }, [focused])
  const queries = useQueries({
    queries: bills.map((bill) =>
      queryOptions({
        queryKey: ['bill-verification', bill.link, bill.cluster],
        queryFn: () => api.verify({ link: bill.link, cluster: bill.cluster }),
        enabled: (q) => focused && q.state.data?.status !== 'confirmed',
        refetchInterval: (q) => (['confirmed', 'short', 'failed'].includes(q.state.data?.status ?? '') ? false : 2000),
        retry: false,
      }),
    ),
  })
  useEffect(() => {
    if (!focused) return
    bills.forEach((bill, i) => {
      const verification = queries[i].data
      if (verification?.status !== 'confirmed' || handled.current.has(bill.reference)) return
      handled.current.add(bill.reference)
      void saveReceipt(billRecord(bill), verification)
        .then(() => notifyPaid(fromRaw(verification.payeeReceivedRaw!, 6, 2)))
        .catch((error) => setSaveErrors((errors) => ({ ...errors, [bill.reference]: error })))
    })
  }, [bills, focused, queries])
  const paid = queries.map((q) => q.data?.status === 'confirmed')
  const count = paid.filter(Boolean).length
  const allPaid = count === bills.length
  const summary = allPaid ? allPaidLabel(bills.length) : `${count} of ${bills.length} paid`
  const error =
    Object.values(saveErrors)[0] ||
    queries.find((q) => q.error)?.error ||
    (queries.some((q) => q.data?.status === 'short')
      ? copy.short
      : queries.some((q) => q.data?.status === 'failed')
        ? 'The payment failed on chain.'
        : undefined)
  const share = selected === undefined ? undefined : bills[selected]
  const shareAmount = (bill: Bill) => `${bill.fiat} ${bill.currency.toUpperCase()} = ${bill.usdc} USDC`
  const equalShares = bills.length > 0 && bills.every((bill) => shareAmount(bill) === shareAmount(bills[0]))
  const tints = [palette.indigo, palette.accent, palette.heroMid, palette.primaryFill]
  const hero = (
    <>
      <View style={ui.horizontal}>
        <View style={[ui.inline, ui.shrink, { gap: 12 }]}>
          <Mark tone={allPaid ? 'accent' : 'frost'} icon={allPaid ? 'check' : 'split'} />
          <Text style={[ui.text, ui.onHero, ui.shrink, { fontFamily: theme.fonts.medium }]}>
            {splitLabel(bills.length)}
          </Text>
        </View>
        {bills[0] && <Badge onHero>{copy[bills[0].cluster]}</Badge>}
      </View>
      <View aria-hidden style={{ height: 24 }} />
      <View style={{ gap: 6 }}>
        <Caption style={{ color: palette.ink }}>Bill total</Caption>
        <HeroAmount text={`${amount} ${currency.toUpperCase()}`} run={false} />
        {equalShares && <Text style={[ui.text, ui.number]}>{shareAmount(bills[0])} each</Text>}
      </View>
      <View style={{ gap: 8 }}>
        <View aria-hidden style={[ui.inline, { gap: 4 }]}>
          {bills.map((bill, i) => (
            <View
              key={bill.reference}
              style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: paid[i] ? palette.accent : palette.soft }}
            />
          ))}
        </View>
        <Text
          accessibilityLiveRegion="polite"
          style={[ui.meta, { color: palette.ink }, allPaid && [ui.verified, { fontFamily: theme.fonts.medium }]]}
        >
          {summary}
        </Text>
      </View>
    </>
  )
  return (
    <Screen hero={hero}>
      {share && selected !== undefined ? (
        <>
          <View style={[ui.inline, { gap: 12 }]}>
            <Mark tone={paid[selected] ? 'accent' : 'indigo'}>{`F${selected + 1}`}</Mark>
            <View style={[ui.grow, { gap: 2 }]}>
              <Text style={ui.title}>{shareLabel(selected + 1, bills.length)}</Text>
              <Text style={[ui.text, ui.number]}>{shareAmount(share)}</Text>
            </View>
          </View>
          {focused && !paid[selected] && <AwakeQr link={share.link} />}
          <Card style={{ gap: 10 }}>
            <View style={ui.inline}>
              <StatusPill tone={paid[selected] ? 'accent' : 'neutral'}>{paid[selected] ? 'Paid' : 'Owed'}</StatusPill>
              <Badge>{copy[share.cluster]}</Badge>
            </View>
            <Text style={[ui.text, paid[selected] && ui.verified]}>
              {paid[selected] ? copy.paid : 'Waiting for payment…'}
            </Text>
          </Card>
          {flags.onePhone && !paid[selected] && (
            <Button
              label={copy.onePhone}
              icon="arrowUpRight"
              style={{ gap: 10, minHeight: 52 }}
              onPress={() => router.push({ pathname: '/review', params: { link: share.link, cluster: share.cluster } })}
            />
          )}
          {!paid[selected] && (
            <Button
              label={copy.sendShare}
              icon="share"
              style={{ gap: 10, minHeight: 52 }}
              onPress={() => {
                const label = shareLabel(selected + 1, bills.length)
                const amount = `${share.fiat} ${share.currency.toUpperCase()}`
                // Friends who are not next to this phone pay from their own phone with the same request.
                void Share.share({
                  message: shareMessage(label, amount, share.usdc, share.link, share.cluster === 'devnet'),
                }).catch(() => {})
              }}
            />
          )}
          <Button label={copy.allShares} variant="link" onPress={() => setSelected(undefined)} />
        </>
      ) : (
        <View style={{ gap: 8 }}>
          <SectionHeader
            title="Shares"
            caption="Tap a share to show its QR"
            right={<AvatarStack people={bills.length} paid={paid} max={4} size={36} />}
          />
          {bills.map((bill, i) => {
            const label = shareLabel(i + 1, bills.length)
            const status = paid[i] ? copy.paid : 'Waiting for payment…'
            return (
              <UiPressable
                key={bill.reference}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={`Friend ${i + 1}. ${shareAmount(bill)}. ${status}`}
                style={ui.listRow}
                pressedStyle={ui.pressedRow}
                onPress={() => setSelected(i)}
              >
                {({ pressed }) => (
                  <>
                    <View
                      aria-hidden
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: paid[i] ? palette.accentSurface : tints[i % tints.length],
                      }}
                    >
                      {paid[i] ? (
                        <Icon name="check" color={palette.accent} size={18} />
                      ) : (
                        <Text
                          style={[ui.chipText, { color: i % tints.length === 3 ? palette.primaryText : '#ffffff' }]}
                        >{`F${i + 1}`}</Text>
                      )}
                    </View>
                    <View style={[ui.grow, { gap: 2 }]}>
                      <Text style={[ui.text, { fontFamily: theme.fonts.medium }]}>
                        Friend {i + 1} · {label}
                      </Text>
                      {!equalShares && <Text style={[ui.meta, ui.number]}>{shareAmount(bill)}</Text>}
                      <Text style={[ui.meta, paid[i] && (pressed ? ui.pressedLinkText : ui.verified)]}>{status}</Text>
                    </View>
                    <StatusPill tone={paid[i] ? 'accent' : 'neutral'}>{paid[i] ? 'Paid' : 'Owed'}</StatusPill>
                  </>
                )}
              </UiPressable>
            )
          })}
        </View>
      )}
      <ErrorText error={error} />
      {error && (
        <Button
          label="Check again"
          variant="link"
          onPress={() => {
            Object.keys(saveErrors).forEach((reference) => handled.current.delete(reference))
            setSaveErrors({})
            queries.forEach((q, i) => {
              if (!paid[i]) void q.refetch()
            })
          }}
        />
      )}
      {allPaid && <Button label={copy.newBill} variant="primary" icon="plus" style={{ gap: 10 }} onPress={close} />}
      <Attribution />
    </Screen>
  )
}
