import type { WidgetTaskHandlerProps } from 'react-native-android-widget'
import { readSpendable } from './spendable'
import { SpendableWidget } from './spendable-widget'

export const WIDGET_NAME = 'Spendable'

export async function widgetTaskHandler({ widgetInfo, widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetInfo.widgetName !== WIDGET_NAME) return
  if (widgetAction === 'WIDGET_ADDED' || widgetAction === 'WIDGET_UPDATE' || widgetAction === 'WIDGET_RESIZED') {
    renderWidget(<SpendableWidget data={await readSpendable()} />)
  }
}
