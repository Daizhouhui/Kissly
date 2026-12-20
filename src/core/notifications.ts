import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { tr, trIn } from './i18n';
import { parseReminderTime } from './reminder';

/** F-21：Expo 本地通知封装。每日定时提醒 + 应用内完成目标提示。 */

export const DAILY_REMINDER_ID = 'kissly-daily-study';
const ANDROID_CHANNEL_ID = 'study-reminders';

let handlerInstalled = false;

export function installNotificationHandler(): void {
  if (handlerInstalled || Platform.OS === 'web') return;
  handlerInstalled = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // 某些环境（Expo Go / Web）不支持通知处理器，忽略即可。
  }
}

export type ReminderSyncResult =
  | { status: 'scheduled'; hour: number; minute: number }
  | { status: 'disabled' }
  | { status: 'denied' }
  | { status: 'unavailable'; message: string };

export async function syncDailyReminder(
  enabled: boolean,
  time: string,
  lang?: string
): Promise<ReminderSyncResult> {
  const text = (source: string) => (lang ? trIn(lang, source) : tr(source));
  if (Platform.OS === 'web') {
    return { status: 'unavailable', message: text('网页版不支持本地通知') };
  }
  try {
    installNotificationHandler();
    await Notifications.cancelScheduledNotificationAsync(DAILY_REMINDER_ID).catch(
      () => {}
    );
    if (!enabled) return { status: 'disabled' };

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: text('学习提醒'),
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200, 120, 200],
        lightColor: '#446B5B',
      });
    }

    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) return { status: 'denied' };

    const { hour, minute } = parseReminderTime(time);
    await Notifications.scheduleNotificationAsync({
      identifier: DAILY_REMINDER_ID,
      content: {
        title: text('Kissly 每日学习'),
        body: text('打开 Kissly，完成今日新增生词与句子收藏目标吧'),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: ANDROID_CHANNEL_ID,
      },
    });
    return { status: 'scheduled', hour, minute };
  } catch (error) {
    return {
      status: 'unavailable',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function getDailyReminderScheduled(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const list = await Notifications.getAllScheduledNotificationsAsync();
    return list.some((item) => item.identifier === DAILY_REMINDER_ID);
  } catch {
    return false;
  }
}