import type { Logger } from '@/src/core/foundation';
import {
  syncDailyReminder as syncReminderCore,
  type ReminderNotificationPort,
  type ReminderSyncResult,
} from '@/src/core/learning';

export type DailyReminderInput = {
  enabled: boolean;
  time: string;
  lang?: string;
  port: ReminderNotificationPort;
  logger?: Logger;
};

export async function syncDailyReminderWithPort(
  input: DailyReminderInput,
): Promise<ReminderSyncResult> {
  return syncReminderCore({
    enabled: input.enabled,
    time: input.time,
    lang: input.lang,
    port: input.port,
    logger: input.logger,
  });
}
