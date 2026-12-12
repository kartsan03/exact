import { useEffect, useState } from 'react'
import { ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Attribution } from '@/components/attribution'
import {
  Badge,
  Button,
  Caption,
  Card,
  Disclosure,
  ErrorText,
  HeroAmount,
  Icon,
  Mark,
  Screen,
  StatusPill,
  UiPressable,
} from '@/components/exact-ui'
import { Hairline } from '@/components/hairline'
import { useSgt } from '@/lib/use-sgt'
import { updateWidget } from '@/features/widget/update'
import { theme, useTheme, useUi } from '@/constants/theme'
import { copy, payLabel } from '@/constants/copy'
import { flags } from '@/constants/flags'
import * as api from '@/lib/api'
import type { Analysis, Mode, PayOption } from '@/lib/api-types'
import { localCurrency } from '@/lib/currency'
import { fiat, shortAddress, time, token } from '@/lib/format'
import { findLink } from '@/lib/link'
import { useMode } from '@/lib/mode'
import { usePay } from './use-pay'

export const payable = (o: PayOption) => (o.status === 'ok' || o.status === 'costly') && o.payAmount !== null

function optionStatus(option: PayOption) {
  if (payable(option)) {
    const diff = option.extraVsBillPct
    if (diff === null) return 'Price comparison unavailable'
    if (Math.abs(diff) < 0.05) return 'At bill price'
    return `${Math.abs(diff).toFixed(1)}% ${diff > 0 ? 'above' : 'below'} bill price`
  }
  switch (option.status) {
    case 'insufficient':
      return 'Not enough'
    case 'unverified':
      return 'Unverified token'
    case 'too_small':
      return 'Too small to route'
    default:
      return 'No route right now'
  }
}

function onchain(analysis: Analysis) {
  return analysis.holdings.source === 'wallet' || analysis.options.some((o) => o.mark.source === 'pool')
}

function humanAmount(value: number) {
  return value > 0 && value < 0.01 ? '<0.01' : value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function RouteDetails({ analysis, option }: { analysis: Analysis; option?: PayOption }) {
  const ui = useUi()
  const { height } = useWindowDimensions()
  return (
    <ScrollView nestedScrollEnabled style={{ maxHeight: Math.min(280, height * 0.35) }}>
      <Card style={{ gap: 6, borderRadius: 20 }}>
        {option && (
          <>
            <Text style={[ui.text, ui.number, { fontFamily: theme.fonts.medium }]}>
              Exact quote · {token(option.payAmount, option.symbol)}
            </Text>
            <Text style={ui.meta}>Wallet balance · {token(option.balance, option.symbol)}</Text>
            <Text style={ui.meta}>
              USD price · {option.mark.usd === null ? 'Unavailable' : `$${option.mark.usd} per ${option.symbol}`}
              {option.mark.source === 'aggregated' ? ' · CoinGecko market price' : ''}
              {option.mark.source === 'pool' ? ' · GeckoTerminal pool price' : ''}
            </Text>
            <Text style={ui.meta}>
              Slippage limit ·{' '}
              {option.direct ? 'Direct transfer' : `Up to ${token(option.payAmountMax, option.symbol)}`}
            </Text>
            <Text style={ui.meta}>
              Route · {option.direct ? 'Direct transfer' : option.route.join(' → ') || 'Unavailable'}
            </Text>
            {option.priceImpactPct !== null && (
              <Text style={ui.meta}>Price impact · {option.priceImpactPct.toFixed(2)}%</Text>
            )}
            <Text style={ui.meta}>Paying token mint · {shortAddress(option.mint)}</Text>
            <Hairline />
          </>
        )}
        <Text style={ui.meta}>Payee · {shortAddress(analysis.request.recipient)}</Text>
        {analysis.guard.mint && <Text style={ui.meta}>Bill token mint · {shortAddress(analysis.guard.mint)}</Text>}
        {analysis.bill.fiat !== null && (
          <Text style={ui.meta}>Bill estimate · {fiat(analysis.bill.fiat, analysis.bill.currency)}</Text>
        )}
        <Text style={ui.meta}>Network fee · {analysis.fees.networkSol} SOL</Text>
        <Text style={ui.meta}>Account rent · {analysis.fees.accountRentSol} SOL</Text>
        <Text style={ui.meta}>{analysis.fees.note}</Text>
        {flags.widget && (
          <Text style={ui.meta}>Spendable Now uses your last wallet check. The widget shows an estimate.</Text>
        )}
        <Hairline />
        <Text style={ui.mono}>Quotes checked {time(analysis.analyzedAt)}</Text>
        {analysis.sources.map((s, i) => (
          <Text key={i} style={ui.meta}>
            {s.name} · {s.what}
          </Text>
        ))}
      </Card>
    </ScrollView>
  )
}

// The paying token's selection mark: a filled check when chosen, an empty ring when it can pay, a dash when not.
function Choice({ active, possible }: { active: boolean; possible: boolean }) {
  const { palette } = useTheme()
  return (
    <View
      aria-hidden
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: active ? 0 : 1.5,
        borderColor: possible ? palette.soft : palette.hairline,
        backgroundColor: active ? palette.accent : 'transparent',
      }}
    >
      {active ? (
        <Icon name="check" color={palette.canvas} size={14} />
      ) : (
        !possible && <View style={{ width: 8, height: 1.5, backgroundColor: palette.soft }} />
      )}
    </View>
  )
}

export function ReviewScreen({ link, sampleCluster }: { link: string; sampleCluster?: Mode }) {
  const ui = useUi()
  const { palette } = useTheme()
  const wallet = useSeekerWallet()
  const { mode, setMode, ready } = useMode()
  const cluster = sampleCluster ?? mode
  const matches = wallet.chain === `solana:${cluster}`
  const address = matches ? wallet.account?.address : undefined
  const sgt = useSgt(address)
  const router = useRouter()
  const currency = localCurrency()
  const [selected, setSelected] = useState<string | null>(null)
  const [details, setDetails] = useState(false)
  const [error, setError] = useState<unknown>()
  const [working, setWorking] = useState(false)
  const { state, pay } = usePay(wallet.signTransactions)
  const busy = !['idle', 'error', 'confirmed'].includes(state.stage)
  const query = useQuery({
    queryKey: ['analysis', link, address, currency, cluster],
    queryFn: () => api.analyze({ link: findLink(link), wallet: address, fiat: currency, cluster }),
    enabled: ready,
    retry: false,
  })
  const analysis = query.data
  const best = analysis?.best ?? analysis?.options.find(payable)?.mint ?? null
  useEffect(() => {
    setSelected(best)
    if (analysis) void updateWidget(analysis)
  }, [analysis, best])
  const option = analysis?.options.find((o) => o.mint === selected && payable(o))
  const billStop = analysis?.billRisks?.find((r) => r.level === 'stop')
  const guardStop = !!analysis && ['lookalike', 'unlisted'].includes(analysis.guard.status)
  const stopped = guardStop || !!billStop
  const usdc =
    !!analysis &&
    ['USDC', 'tUSDC'].includes(analysis.request.symbol) &&
    ['listed', 'test'].includes(analysis.guard.status)
  const allowed = usdc && !stopped && (cluster !== 'mainnet' || flags.mainnet)
  async function action(fn: () => Promise<unknown>) {
    setWorking(true)
    setError(undefined)
    try {
      await fn()
    } catch (e) {
      setError(e)
    } finally {
      setWorking(false)
    }
  }
  // Who asks (on the deep teal), then the amount once the atmosphere has cleared to mist.
  const hero = analysis && (
    <>
      <View style={ui.horizontal}>
        <View style={[ui.inline, ui.shrink, { gap: 12 }]}>
          <Mark tone={stopped ? 'stop' : 'frost'} icon={stopped ? 'alert' : 'arrowUpRight'} />
          <View style={[ui.shrink, { gap: 2 }]}>
            <Text numberOfLines={2} style={[ui.text, ui.onHero, { fontFamily: theme.fonts.medium }]}>
              {analysis.request.label || 'Payment request'}
            </Text>
            <Text style={ui.heroCaption}>Solana Pay request</Text>
          </View>
        </View>
        <Badge onHero>{copy[cluster]}</Badge>
      </View>
      <View aria-hidden style={{ height: 36 }} />
      <View style={{ gap: 6 }}>
        <Caption style={{ color: palette.ink }}>{stopped ? 'Requested' : 'Amount due'}</Caption>
        <HeroAmount text={token(analysis.bill.amount, usdc ? 'USDC' : analysis.request.symbol)} />
        {analysis.request.message && <Text style={[ui.meta, { color: palette.ink }]}>{analysis.request.message}</Text>}
      </View>
      {usdc && analysis.guard.status === 'listed' && <StatusPill tone="accent">Real USDC</StatusPill>}
    </>
  )
  return (
    <View style={ui.screen}>
      <Screen hero={hero || undefined}>
        {!analysis && (
          <Text style={ui.text}>{query.isError ? 'The bill could not be loaded.' : 'Reading the bill…'}</Text>
        )}
        <ErrorText error={query.error} />
        {query.isError && (
          <Button
            label="Try again"
            variant="link"
            onPress={() => {
              void query.refetch()
            }}
          />
        )}
        {analysis && (
          <>
            {stopped ? (
              <Card
                style={[ui.stop, ui.lift, { borderWidth: 1, borderColor: palette.stop, padding: 20, gap: 10 }]}
                testID="token-stop"
              >
                <View style={[ui.inline, { gap: 12 }]}>
                  <Mark tone="stop" icon="shield" />
                  <Text accessibilityRole="header" style={[ui.secondary, ui.danger, ui.shrink]}>
                    {copy.stop}
                  </Text>
                </View>
                {guardStop && <Text style={ui.text}>{analysis.guard.message}</Text>}
                {billStop && <Text style={ui.text}>{billStop.text}</Text>}
                {analysis.guard.realMint && (
                  <View style={[ui.chip, { backgroundColor: palette.canvas, borderColor: palette.canvas }]}>
                    <Text style={[ui.mono, { color: palette.ink }]}>
                      Real contract: {shortAddress(analysis.guard.realMint)}
                    </Text>
                  </View>
                )}
                <Text style={ui.meta}>Nothing can be paid from this request.</Text>
              </Card>
            ) : (
              <>
                {!usdc && (
                  <Text style={ui.text}>
                    {analysis.guard.message}
                    {'\n'}Ask for a bill in USDC.
                  </Text>
                )}
                {analysis.billRisks?.map((r) => (
                  <View key={r.code} style={[ui.inline, { alignItems: 'flex-start' }]}>
                    <Icon name="alert" color={r.level === 'info' ? palette.secondary : palette.stopInk} size={16} />
                    <Text style={[r.level === 'info' ? ui.meta : ui.text, ui.shrink]}>{r.text}</Text>
                  </View>
                ))}
                <View style={{ gap: 2 }}>
                  <Text accessibilityRole="header" style={ui.title}>
                    Paying token
                  </Text>
                  <Text style={ui.meta}>
                    {analysis.holdings.source === 'example'
                      ? copy.example
                      : analysis.holdings.source === 'wallet'
                        ? 'Your wallet'
                        : copy.devnetHoldings}
                  </Text>
                </View>
                {analysis.options.length > 0 && (
                  <View testID="ranked-options" style={{ gap: 8 }}>
                    {analysis.options.map((o) => {
                      const active = selected === o.mint
                      const disabled = busy || !payable(o)
                      const status = optionStatus(o)
                      return (
                        <UiPressable
                          key={o.mint}
                          accessibilityRole="button"
                          accessibilityLabel={o.symbol}
                          accessibilityHint={`${humanAmount(o.balance)} ${o.symbol} available. ${status}`}
                          accessibilityState={{ selected: active, disabled }}
                          disabled={disabled}
                          onPress={() => setSelected(o.mint)}
                          style={[
                            ui.card,
                            { borderRadius: 20, paddingVertical: 14, borderWidth: 1, borderColor: palette.card },
                            active && [ui.accentCard, { borderColor: palette.accent }],
                            !payable(o) && { opacity: 0.72 },
                          ]}
                          pressedStyle={ui.pressedRow}
                        >
                          <View style={[ui.inline, { gap: 12 }]}>
                            <Mark tone={active ? 'accent' : undefined}>
                              {o.symbol.replace(/^t(?=[A-Z])/, '').slice(0, 1)}
                            </Mark>
                            <View style={[ui.grow, { gap: 2 }]}>
                              <Text style={[ui.text, { fontFamily: theme.fonts.medium }]}>{o.symbol}</Text>
                              <Text style={[ui.meta, ui.number]}>
                                {humanAmount(o.balance)} {o.symbol} available
                              </Text>
                            </View>
                            {o.mint === best && payable(o) && <Badge best>{copy.best}</Badge>}
                            <Choice active={active} possible={payable(o)} />
                          </View>
                          {active && o.payAmount !== null && (
                            <Text style={[ui.text, ui.number, { paddingLeft: 52 }]}>
                              Est. spend · {humanAmount(Number(o.payAmount))} {o.symbol}
                            </Text>
                          )}
                          <Text style={[ui.meta, { paddingLeft: 52 }]}>{status}</Text>
                          {o.risks
                            ?.filter((r) => r.level !== 'stop')
                            .map((r) => (
                              <Text key={r.code} style={[ui.meta, { paddingLeft: 52 }]}>
                                {r.text}
                              </Text>
                            ))}
                        </UiPressable>
                      )
                    })}
                  </View>
                )}
                {analysis.partial.length > 0 && (
                  <Text style={ui.meta}>Some data is unavailable. Try again for fresh quotes.</Text>
                )}
                {cluster === 'devnet' && address && analysis.options.length === 0 && (
                  <Button
                    label={copy.faucet}
                    variant="primary"
                    icon="spark"
                    style={{ gap: 10 }}
                    disabled={working || busy || query.isFetching}
                    onPress={() => {
                      void action(async () => {
                        await api.faucet(address)
                        await query.refetch({ throwOnError: true })
                      })
                    }}
                  />
                )}
                {!matches && allowed && (
                  <Button
                    label={`Switch to ${copy[cluster]}`}
                    disabled={working || busy}
                    onPress={() => {
                      void action(() => setMode(cluster))
                    }}
                  />
                )}
                {!address && matches && allowed && (
                  <Button
                    label={copy.connect}
                    variant="primary"
                    icon="wallet"
                    style={{ gap: 10 }}
                    disabled={working || busy}
                    onPress={() => {
                      void action(wallet.connect)
                    }}
                  />
                )}
                <Attribution onchain={onchain(analysis)} />
              </>
            )}
            <Button label={copy.home} variant="link" disabled={busy} onPress={() => router.replace('/')} />
          </>
        )}
        <ErrorText error={error} />
      </Screen>
      {analysis && !stopped && (
        <View style={ui.footer}>
          {busy && (
            <View style={[ui.inline, { paddingVertical: 4 }]}>
              <View aria-hidden style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accent }} />
              <Text accessibilityLiveRegion="polite" style={ui.text}>
                {state.stage === 'preparing'
                  ? copy.preparing
                  : state.stage === 'approving'
                    ? copy.approving
                    : state.stage === 'sending'
                      ? copy.sending
                      : copy.checking}
              </Text>
            </View>
          )}
          {state.stage === 'error' && <ErrorText error={state.message} />}
          {state.submitted && state.stage === 'error' && flags.proof && (
            <Button label="Check from Proof" variant="link" onPress={() => router.push('/proof')} />
          )}
          {allowed && address && option && !state.submitted && (
            <Button
              label={payLabel(analysis.bill.amount, option.symbol)}
              variant="primary"
              leading={<Mark tone="primary" icon="arrowRight" />}
              style={ui.payButton}
              money
              disabled={busy || working || query.isFetching || query.isError}
              onPress={() => {
                setDetails(false)
                if (flags.haptics) {
                  void import('expo-haptics')
                    .then((haptics) => haptics.impactAsync(haptics.ImpactFeedbackStyle.Light))
                    .catch(() => {})
                }
                void (async () => {
                  const receipt = await pay({
                    link,
                    payer: address,
                    analysis,
                    option,
                    seeker: flags.sgt && !sgt.isError && sgt.data?.holds === true,
                  })
                  if (receipt) router.replace({ pathname: '/receipt/[id]', params: { id: receipt.id } })
                })()
              }}
            />
          )}
          <Disclosure label="Math & route details" expanded={details} onPress={() => setDetails(!details)} />
          {details && <RouteDetails analysis={analysis} option={option} />}
        </View>
      )}
    </View>
  )
}
