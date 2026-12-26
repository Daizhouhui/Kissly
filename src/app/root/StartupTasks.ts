import { AppState } from 'react-native';
import { resolveSettings } from '@/src/core/settings';
import { setActiveLanguage } from '@/src/app/i18n/i18nFacade';
import { installNotificationHandler } from '@/src/app/notifications/installNotificationHandler';
import { syncDailyReminder } from '@/src/app/notifications/dailyReminder';
import { hydrateYoutubeStatus, setYoutubeStatus } from '@/src/app/runtime/youtubeStatusStore';
import {
  hydrateSyncStatus,
  kv,
  learning,
  logger,
  settingsStore,
  subscriptions,
  sync,
  titleTranslation,
} from '@/src/app/runtime/services';

const LEGACY_IMPORT_KEY = 'appShell.legacyImported.v1';
const SYNC_STAMPS_KEY = 'appShell.settingsSyncStamps.v1';
const SYNC_UPDATED_KEY = 'appShell.settingsSyncUpdatedAt.v1';

let started = false;

async function migrateLegacyState(): Promise<void> {
  const legacy = await kv.get<Record<string, unknown>>('app');
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return;

  const existingSettings = await kv.get<unknown>('settings');
  if (existingSettings === undefined && legacy.settings && typeof legacy.settings === 'object') {
    const resolved = resolveSettings(legacy.settings);
    await kv.set('settings', resolved);
  }

  if (await kv.get<unknown>(LEGACY_IMPORT_KEY)) return;
  const [learningResult, subscriptionsResult] = await Promise.all([
    learning.importLegacy(legacy),
    subscriptions.importLegacy(legacy),
  ]);
  if (!learningResult.ok) {
    logger.warn('legacy learning import failed', undefined, learningResult.error);
  }
  if (!subscriptionsResult.ok) {
    logger.warn('legacy subscriptions import failed', undefined, subscriptionsResult.error);
  }
  if (legacy.settingsStamps && typeof legacy.settingsStamps === 'object') {
    await kv.set(SYNC_STAMPS_KEY, legacy.settingsStamps);
  }
  if (typeof legacy.settingsUpdatedAt === 'number') {
    await kv.set(SYNC_UPDATED_KEY, legacy.settingsUpdatedAt);
  }
  if (typeof legacy.lastSyncAt === 'number' && legacy.lastSyncAt > 0) {
    await kv.set('appShell.syncStatus.v1', { lastSyncAt: legacy.lastSyncAt });
  }
  if (legacy.youtubeLoginStatus === 'loggedIn' || legacy.youtubeLoginStatus === 'loggedOut') {
    setYoutubeStatus({
      status: legacy.youtubeLoginStatus,
      checkedAt:
        typeof legacy.youtubeLoginCheckedAt === 'number' ? legacy.youtubeLoginCheckedAt : 0,
      avatar: typeof legacy.youtubeAvatar === 'string' ? legacy.youtubeAvatar : '',
    });
  }
  await kv.set(LEGACY_IMPORT_KEY, true);
}

export async function runStartupTasks(): Promise<void> {
  if (started) return;
  started = true;
  installNotificationHandler();
  try {
    await migrateLegacyState();
  } catch (error) {
    logger.warn('legacy migration failed', undefined, error);
  }
  await settingsStore.hydrate();
  const settings = settingsStore.getSnapshot().settings;
  setActiveLanguage(settings.interfaceLang);
  await Promise.all([hydrateSyncStatus(), hydrateYoutubeStatus()]);
  void syncDailyReminder(
    settings.dailyReminderEnabled,
    settings.dailyReminderTime,
    settings.interfaceLang,
  );
  void sync.maybeAutoSync();
}

export function installAppStateTasks(): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'background' || state === 'inactive') {
      void titleTranslation.flush();
      void sync.flushProgressNow();
    } else if (state === 'active') {
      void sync.maybeAutoSync();
    }
  });
  return () => subscription.remove();
}
