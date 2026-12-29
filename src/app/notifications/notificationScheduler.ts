import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { createThemeBase } from '@/src/core/foundation';
import type { ReminderNotificationPort } from '@/src/core/learning';
import { ANDROID_CHANNEL_ID } from './notificationIds';

export { ANDROID_CHANNEL_ID, DAILY_REMINDER_ID } from './notificationIds';

export type NotificationScheduler = ReminderNotificationPort & {
  isScheduled(id: string): Promise<boolean>;
  isSupported(): boolean;
};

export function createExpoNotificationScheduler(): NotificationScheduler {
  const supported = Platform.OS !== 'web';
  return {
    isSupported: () => supported,
    async cancel(id) {
      if (!supported) return;
      await Notifications.cancelScheduledNotificationAsync(id);
    },
    async ensureChannel() {
      if (Platform.OS !== 'android') return;
      const lightColor = createThemeBase('light').colors.primary;
      await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'study-reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200, 120, 200],
        lightColor,
      });
    },
    async requestPermission() {
      if (!supported) return false;
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
      return permission.granted;
    },
    async scheduleDaily(input) {
      await Notifications.scheduleNotificationAsync({
        identifier: input.id,
        content: { title: input.title, body: input.body },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: input.hour,
          minute: input.minute,
          channelId: ANDROID_CHANNEL_ID,
        },
      });
    },
    async isScheduled(id) {
      if (!supported) return false;
      try {
        const list = await Notifications.getAllScheduledNotificationsAsync();
        return list.some((item) => item.identifier === id);
      } catch {
        return false;
      }
    },
  };
}
