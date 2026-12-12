import { Linking, Text, View } from 'react-native'
import { theme, useTheme, useUi } from '@/constants/theme'
import { UiPressable } from './button'

// CoinGecko's terms: credit the source wherever its prices are shown. A small branded credit that sits right under
// the quoted figure instead of a disclaimer block.
function Credit({
  lead,
  brand,
  url,
  dot,
  onHero,
}: {
  lead: string
  brand: string
  url: string
  dot: string
  onHero?: boolean
}) {
  const ui = useUi()
  const { palette } = useTheme()
  return (
    <UiPressable
      accessibilityRole="button"
      accessibilityLabel={`${lead}${brand}`}
      onPress={() => {
        void Linking.openURL(url).catch(() => {})
      }}
      style={[ui.inline, { minHeight: 40, alignSelf: 'flex-start', gap: 7 }]}
    >
      <View aria-hidden style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
      <Text style={[ui.meta, onHero && { color: palette.onHeroSecondary }]}>
        {lead}
        <Text style={{ fontFamily: theme.fonts.medium, color: onHero ? palette.onHero : palette.ink }}>{brand}</Text>
      </Text>
    </UiPressable>
  )
}

export function Attribution({ onchain = false, onHero = false }: { onchain?: boolean; onHero?: boolean }) {
  return (
    <View>
      <Credit lead="Price data by " brand="CoinGecko" url="https://www.coingecko.com" dot="#8dc63f" onHero={onHero} />
      {onchain && (
        <Credit
          lead="On-chain data provided by "
          brand="GeckoTerminal"
          url="https://www.geckoterminal.com"
          dot="#4bb7a8"
          onHero={onHero}
        />
      )}
    </View>
  )
}
