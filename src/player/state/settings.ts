import type { KeyValueStore, Logger, Result } from '../../core/foundation';
import {
  applySettingsPatch,
  createKvSettingsRepository,
  DEFAULT_SETTINGS,
  resolveSettings,
  type Settings,
  type SettingsPatch,
  type SettingsRepository,
} from '../../core/settings';

export type PlayerSettingsStore = {
  get(): Settings;
  load(): Promise<Settings>;
  patch(patch: SettingsPatch): Promise<Result<Settings>>;
  set(settings: Settings): void;
  subscribe(listener: (settings: Settings) => void): () => void;
};

/**
 * Small settings store for the player. It reads and writes the same
 * `settings` KV entry as the rest of the app (legacy `kissmobile:` namespace),
 * so the player works standalone before the app shell wires a global store.
 */
export function createPlayerSettingsStore(options: {
  kv: KeyValueStore;
  logger?: Logger;
  initial?: Settings;
  repository?: SettingsRepository;
  loadLegacy?: () => Promise<unknown>;
}): PlayerSettingsStore {
  const repository =
    options.repository ?? createKvSettingsRepository(options.kv, 'settings', options.logger);
  let current: Settings = options.initial ?? DEFAULT_SETTINGS;
  const listeners = new Set<(settings: Settings) => void>();

  const emit = (next: Settings) => {
    if (next === current) return;
    current = next;
    listeners.forEach((listener) => listener(current));
  };

  return {
    get: () => current,
    async load() {
      const loaded = await repository.load();
      const legacyRaw = options.loadLegacy ? await options.loadLegacy() : undefined;
      const kvRaw = await options.kv.get<unknown>('settings');
      if (legacyRaw !== undefined && legacyRaw !== null) {
        const legacy = resolveSettings(legacyRaw);
        if (kvRaw === undefined) {
          await repository.save(legacy);
          emit(legacy);
          return current;
        }
        const kvSettings = loaded.ok ? loaded.value : DEFAULT_SETTINGS;
        const merged = resolveSettings({
          ...legacy,
          ...kvSettings,
          subtitle: { ...legacy.subtitle, ...kvSettings.subtitle },
          webdav: { ...legacy.webdav, ...kvSettings.webdav },
          theme: legacy.theme,
          themeAccent: legacy.themeAccent,
          bgStyle: legacy.bgStyle,
        });
        emit(merged);
        return current;
      }
      if (loaded.ok) emit(loaded.value);
      return current;
    },
    async patch(patch) {
      const next = applySettingsPatch(current, patch);
      const saved = await repository.save(next);
      if (!saved.ok) return saved;
      emit(next);
      return { ok: true, value: next };
    },
    set(settings) {
      emit(settings);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
