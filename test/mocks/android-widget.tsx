// Test stand-in for react-native-android-widget (its native module and Babel setup do not load under vitest).
// Widget primitives render nothing; tests inspect the element tree they are given.
import type { ReactNode } from 'react'
import { vi } from 'vitest'

type Props = { children?: ReactNode; [key: string]: unknown }
export const FlexWidget = (_: Props) => null
export const TextWidget = (_: Props) => null
export const requestWidgetUpdate = vi.fn(async () => {})
export const registerWidgetTaskHandler = vi.fn()
export type WidgetTaskHandlerProps = {
  widgetInfo: {
    widgetName: string
    widgetId: number
    height: number
    width: number
    screenInfo: Record<string, number>
  }
  widgetAction: 'WIDGET_ADDED' | 'WIDGET_UPDATE' | 'WIDGET_RESIZED' | 'WIDGET_DELETED' | 'WIDGET_CLICK'
  clickAction?: string
  clickActionData?: Record<string, unknown>
  renderWidget: (widget: ReactNode) => void
}
