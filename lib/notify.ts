import { Platform } from 'react-native'
import { flags } from '@/constants/flags'
let permissionSetup: Promise<void> | undefined

export function prepareNotifications(): Promise<void> {
  if (!flags.notifications) return Promise.resolve()
  if (!permissionSetup)
    permissionSetup = (async () => {
      const notifications = await import('expo-notifications')
      if (Platform.OS === 'android')
        await notifications.setNotificationChannelAsync('payments', {
          name: 'Payments',
          importance: notifications.AndroidImportance.DEFAULT,
        })
      const current = await notifications.getPermissionsAsync()
      if (!current.granted && current.canAskAgain) await notifications.requestPermissionsAsync()
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      })
    })().catch(() => {})
  return permissionSetup
}

export async function notifyPaid(amount: string) {
  if (flags.haptics) {
    try {
      const haptics = await import('expo-haptics')
      await haptics.notificationAsync(haptics.NotificationFeedbackType.Success)
    } catch {}
  }
  if (!flags.notifications) return
  try {
    await permissionSetup
    const notifications = await import('expo-notifications')
    if (!(await notifications.getPermissionsAsync()).granted) return
    await notifications.scheduleNotificationAsync({
      content: { title: `Paid: ${amount} USDC received` },
      trigger: Platform.OS === 'android' ? { channelId: 'payments' } : null,
    })
  } catch {}
}
