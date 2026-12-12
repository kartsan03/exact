import { useLocalSearchParams } from 'expo-router'
import { ReceiptScreen } from '@/features/pay/receipt-screen'
export default function ReceiptRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ReceiptScreen id={id} />
}
