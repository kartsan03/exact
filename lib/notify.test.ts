import { beforeEach, describe, expect, it, vi } from 'vitest'
const notifications = vi.hoisted(() => ({
  setNotificationChannelAsync: vi.fn(async () => {}),
  getPermissionsAsync: vi.fn(async () => ({ granted: false, canAskAgain: true })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true })),
  setNotificationHandler: vi.fn(),
  scheduleNotificationAsync: vi.fn(async () => 'notification'),
  AndroidImportance: { DEFAULT: 3 },
}))
vi.mock('expo-notifications', () => notifications)
vi.mock('expo-haptics', () => ({
  notificationAsync: vi.fn(async () => {}),
  NotificationFeedbackType: { Success: 'success' },
}))
beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  notifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true })
})
describe('payment notifications', () => {
  it('asks at QR preparation and does not ask again when a payment arrives', async () => {
    const { prepareNotifications, notifyPaid } = await import('./notify')
    await prepareNotifications()
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledOnce()
    notifications.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true })
    await notifyPaid('13.55')
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledOnce()
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ content: { title: 'Paid: 13.55 USDC received' } }),
    )
  })
  it('never requests permission from the paid handler', async () => {
    const { notifyPaid } = await import('./notify')
    await notifyPaid('13.55')
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled()
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled()
  })
})
