import { Platform } from 'react-native'
import { requestWidgetUpdate } from 'react-native-android-widget'
import { flags } from '@/constants/flags'
import type { Analysis } from '@/lib/api-types'
import { saveSpendable, spendableFrom } from './spendable'
import { SpendableWidget } from './spendable-widget'
import { WIDGET_NAME } from './task-handler'

// After an analysis of the connected wallet: store the figure and redraw any placed widget. Never throws.
export async function updateWidget(a: Analysis) {
  if (!flags.widget || Platform.OS !== 'android') return
  const data = spendableFrom(a)
  if (!data) return
  try {
    await saveSpendable(data)
    await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => <SpendableWidget data={data} /> })
  } catch {}
}
