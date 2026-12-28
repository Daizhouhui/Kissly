import type { ReminderSyncResult } from '@/src/core/learning';
import { logger } from '@/src/app/runtime/services';
import { syncDailyReminderWithPort } from './dailyReminderCore';
import { createExpoNotificationScheduler, DAILY_REMINDER_ID } from './notificationScheduler';

export { syncDailyReminderWithPort } from './dailyReminderCore';

export async function syncDailyReminder(
  enabled: boolean,
  time: string,
  lang?: string,
): Promise<ReminderSyncResult> {
  return syncDailyReminderWithPort({
    enabled,
    time,
    lang,
    port: createExpoNotificationScheduler(),
    logger,
  });
}

export async function getDailyReminderScheduled(): Promise<boolean> {
  return createExpoNotificationScheduler().isScheduled(DAILY_REMINDER_ID);
}
