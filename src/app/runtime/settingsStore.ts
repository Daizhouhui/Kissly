import { AppError, err, ok, toAppError, type Result } from '@/src/core/foundation';
import {
  DEFAULT_SETTINGS,
  applySettingsPatch,
  resetSettingsToDefaults,
  type Settings,
  type SettingsPatch,
  type SettingsRepository,
} from '@/src/core/settings';
import { setActiveLanguage } from '@/src/app/i18n/i18nFacade';

export type SettingsSnapshot = {
  settings: Settings;
  hydrated: boolean;
  error?: AppError;
};

export type SettingsStore = {
  getSnapshot(): SettingsSnapshot;
  subscribe(listener: () => void): () => void;
  hydrate(): Promise<void>;
  patch(patch: SettingsPatch): Promise<Result<Settings>>;
  reset(): Promise<Result<Settings>>;
  replace(settings: Settings): Promise<Result<Settings>>;
  setForTest(settings: Settings): void;
};

export function createSettingsStore(
  repository: SettingsRepository,
  initial: Settings = DEFAULT_SETTINGS,
): SettingsStore {
  let snapshot: SettingsSnapshot = { settings: initial, hydrated: false };
  const listeners = new Set<() => void>();
  let hydrating: Promise<void> | null = null;
  // Serializes hydrate/patch/reset/replace so each write reads the snapshot
  // produced by the previous one. A failed write only rolls back its own
  // mutation and never clobbers a later queued change.
  let writeTail: Promise<void> = Promise.resolve();

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = writeTail.then(task, task);
    writeTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };

  const emit = (next: SettingsSnapshot) => {
    snapshot = next;
    setActiveLanguage(next.settings.interfaceLang);
    for (const listener of listeners) listener();
  };

  const persist = async (previous: SettingsSnapshot, next: Settings): Promise<Result<Settings>> => {
    emit({ settings: next, hydrated: true });
    try {
      const saved = await repository.save(next);
      if (!saved.ok) {
        emit(previous);
        return saved;
      }
      return ok(next);
    } catch (error) {
      emit(previous);
      return err(toAppError(error, 'storage'));
    }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async hydrate() {
      if (snapshot.hydrated) return;
      if (hydrating) return hydrating;
      const pending = enqueue(async () => {
        try {
          const loaded = await repository.load();
          if (loaded.ok) {
            emit({ settings: loaded.value, hydrated: true });
          } else {
            emit({ settings: initial, hydrated: true, error: loaded.error });
          }
        } catch (error) {
          emit({ settings: initial, hydrated: true, error: toAppError(error, 'storage') });
        } finally {
          hydrating = null;
        }
      });
      hydrating = pending;
      return pending;
    },
    patch(patch) {
      return enqueue(async () => {
        const previous = snapshot;
        const next = applySettingsPatch(previous.settings, patch);
        return persist(previous, next);
      });
    },
    reset() {
      return enqueue(async () => {
        const previous = snapshot;
        const next = resetSettingsToDefaults(previous.settings);
        return persist(previous, next);
      });
    },
    replace(settings) {
      return enqueue(async () => {
        const previous = snapshot;
        return persist(previous, settings);
      });
    },
    setForTest(settings) {
      emit({ settings, hydrated: true });
    },
  };
}
