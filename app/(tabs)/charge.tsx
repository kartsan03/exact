import { Redirect } from 'expo-router'
import { TabFrame } from '@/components/tab-bar'
import { flags } from '@/constants/flags'
import { ChargeScreen } from '@/features/charge/charge-screen'
export default function ChargeRoute() {
  return flags.charge ? (
    <TabFrame>
      <ChargeScreen />
    </TabFrame>
  ) : (
    <Redirect href="/" />
  )
}
