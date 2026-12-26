import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { LEGACY_PERSIST_KEY, migrateLegacyState } from './legacyMigration';

let started = false;

async function runLegacyMigration(): Promise<void> {
  const result = await migrateLegacyState({
    readLegacyRaw: () => AsyncStorage.getItem(LEGACY_PERSIST_KEY),
    kv,
    resolveSettings: (raw) => resolveSettings(raw),
    importLearning: (raw) => learning.importLegacy(raw),
    importSubscriptions: (raw) => subscriptions.importLegacy(raw),
    setYoutubeStatus,
    warn: (message, error) => logger.warn(message, undefined, error),
  });
  if (result.migrated) {
    logger.info('legacy state migrated', {
      learning: result.learning === true,
      subscriptions: result.subscriptions === true,
    });
  } else if (result.reason === 'import-failed') {
    logger.warn('legacy state migration incomplete; will retry next launch');
  }
}

export async function runStartupTasks(): Promise<void> {
  if (started) return;
  started = true;
  installNotificationHandler();
  try {
    await runLegacyMigration();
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
