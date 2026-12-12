import { useMemo } from 'react'
import { View, useWindowDimensions } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { create as createQr } from 'qrcode'
import { useKeepAwake } from 'expo-keep-awake'
import { theme, useTheme, useUi } from '@/constants/theme'
import type { Bill } from '@/lib/api-types'
import type { PaymentRecord } from '@/lib/receipts'

export function billRecord(bill: Bill): PaymentRecord {
  return {
    id: bill.reference,
    kind: 'charge',
    link: bill.link,
    cluster: bill.cluster,
    decimals: 6,
    fiat: Number(bill.fiat),
    currency: bill.currency,
    onchain: false,
    spend: null,
    ...(bill.cluster === 'devnet' ? { networkFeeSol: 0 } : {}),
    createdAt: new Date().toISOString(),
  }
}
export function AwakeQr({ link }: { link: string }) {
  const ui = useUi()
  const { palette } = useTheme()
  useKeepAwake()
  const { width } = useWindowDimensions()
  const size = Math.max(theme.touch, width - theme.space.xl * 2 - theme.space.sm * 2)
  const quietZone = useMemo(() => (4 * size) / createQr(link, { errorCorrectionLevel: 'M' }).modules.size, [link, size])
  return (
    <View style={ui.qrPanel} accessibilityLabel="Payment QR code">
      <QRCode
        value={link}
        size={size}
        quietZone={quietZone}
        ecl="M"
        color={palette.qrInk}
        backgroundColor={palette.qrPanel}
      />
    </View>
  )
}
