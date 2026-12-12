// The home-screen widget (Android). Drawn by react-native-android-widget from plain widget primitives; colours come
// from the theme file so the look stays swappable in one place.
import { FlexWidget, TextWidget } from 'react-native-android-widget'
import { palettes } from '@/constants/theme'
import type { Spendable } from './spendable'
import app from '@/app.json'

type Hex = `#${string}`
// The home screen is outside the app's Appearance setting: the widget always wears the deep-teal atmosphere from the
// top of the app, with white figures on it.
const c = palettes.light as unknown as Record<'heroTop' | 'heroMid' | 'onHero' | 'onHeroSecondary', Hex>
const frost = 'rgba(255, 255, 255, 0.16)'
const frostLine = 'rgba(255, 255, 255, 0.26)'

function Action({ label, path }: { label: string; path: string }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `${app.expo.scheme}://${path}` }}
      accessibilityLabel={label}
      style={{
        flex: 1,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: frostLine,
        backgroundColor: frost,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <TextWidget text={label} style={{ fontSize: 13, color: c.onHero, fontFamily: 'sans-serif-medium' }} />
    </FlexWidget>
  )
}

// Same wording as the in-app credit (components/attribution.tsx).
export const PRICE_CREDIT = 'Price data by CoinGecko'

export function time(iso: string) {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function SpendableWidget({ data }: { data: Spendable | null }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        padding: 14,
        borderRadius: 24,
        backgroundGradient: { from: c.heroTop, to: c.heroMid, orientation: 'TL_BR' },
        flexDirection: 'column',
        flexGap: 6,
      }}
    >
      <FlexWidget
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: 'match_parent' }}
      >
        <TextWidget
          text="Spendable now"
          style={{ fontSize: 11, color: c.onHeroSecondary, fontFamily: 'monospace', letterSpacing: 0.8 }}
        />
        {/* CoinGecko's terms: credit the source wherever its prices are shown, so the credit sits beside the figure. */}
        {data && <TextWidget text={PRICE_CREDIT} style={{ fontSize: 11, color: c.onHeroSecondary }} />}
      </FlexWidget>
      {data ? (
        <>
          <TextWidget
            text={`${data.amount.toFixed(2)} ${data.currency.toUpperCase()}`}
            style={{ fontSize: 30, fontFamily: 'sans-serif-light', letterSpacing: -0.6, color: c.onHero }}
          />
          <TextWidget
            text={`${data.cluster === 'devnet' ? 'Devnet test tokens' : `${data.tokens} tokens you can pay with`} · updated ${time(data.updatedAt)}`}
            style={{ fontSize: 11, color: c.onHeroSecondary }}
          />
        </>
      ) : (
        <TextWidget
          text="Open Exact and connect a wallet to see what you can pay with."
          style={{ fontSize: 13, color: c.onHero }}
        />
      )}
      <FlexWidget style={{ flexDirection: 'row', flexGap: 8, width: 'match_parent' }}>
        <Action label="Pay" path="" />
        <Action label="Snap a bill" path="bill-camera" />
        <Action label="Charge" path="charge" />
      </FlexWidget>
    </FlexWidget>
  )
}
