import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import { DEFAULT_SETTINGS } from './defaults';
import {
  applyLegacyPlayerQualityPref,
  isPlayerQualityPref,
  readLegacyPlayerQualityPref,
} from './legacyKeys';
import { resolveSettings } from './migrate';
import { normalizeSettings } from './normalize';
import {
  getSettingDescriptor,
  resettableSettingKeys,
  searchSettings,
  SETTINGS_REGISTRY,
  type SettingDescriptor,
  type SettingsSearchResult,
} from './registry';
import { stabilizeSettings } from './stabilize';
import type { Settings, SettingsKey } from './types';

export type SettingsPatch = Partial<Omit<Settings, 'subtitle' | 'webdav'>> & {
  subtitle?: Partial<Settings['subtitle']>;
  webdav?: Partial<Settings['webdav']>;
};

function mergePatch(current: Settings, patch: SettingsPatch): Settings {
  const next: Settings = { ...current, ...patch } as Settings;
  if (patch.subtitle) {
    next.subtitle = { ...current.subtitle, ...patch.subtitle };
  }
  if (patch.webdav) {
    next.webdav = { ...current.webdav, ...patch.webdav };
  }
  return next;
}

export function applySettingsPatch(current: Settings, patch: SettingsPatch): Settings {
  const merged = mergePatch(current, patch);
  return stabilizeSettings(current, normalizeSettings(merged));
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function resetSettingsToDefaults(current: Settings): Settings {
  const next = { ...current } as Record<string, unknown>;
  for (const key of resettableSettingKeys()) {
    next[key] = cloneValue(DEFAULT_SETTINGS[key]);
  }
  return stabilizeSettings(current, normalizeSettings(next));
}

export function redactSettingsForExport(settings: Settings): Settings {
  return {
    ...settings,
    webdav: {
      ...settings.webdav,
      password: '',
    },
  };
}

export function pickSyncedSettings(settings: Settings): Partial<Settings> {
  const payload: Record<string, unknown> = {};
  for (const descriptor of SETTINGS_REGISTRY) {
    if (descriptor.sync) {
      payload[descriptor.key] = settings[descriptor.key];
    }
  }
  return payload as Partial<Settings>;
}

export type SettingsPageState =
  | { status: 'loading' }
  | { status: 'error'; error: AppError }
  | { status: 'data'; settings: Settings; query: string };

export type SettingsPageAction =
  | { type: 'load-start' }
  | { type: 'load-success'; settings: Settings }
  | { type: 'load-error'; error: AppError }
  | { type: 'query'; query: string }
  | { type: 'patch'; patch: SettingsPatch }
  | { type: 'reset' };

export const INITIAL_SETTINGS_PAGE_STATE: SettingsPageState = {
  status: 'loading',
};

export function settingsPageReducer(
  state: SettingsPageState,
  action: SettingsPageAction,
): SettingsPageState {
  switch (action.type) {
    case 'load-start':
      return { status: 'loading' };
    case 'load-success':
      return { status: 'data', settings: action.settings, query: '' };
    case 'load-error':
      return { status: 'error', error: action.error };
    case 'query':
      return state.status === 'data' ? { ...state, query: action.query } : state;
    case 'patch':
      return state.status === 'data'
        ? {
            ...state,
            settings: applySettingsPatch(state.settings, action.patch),
          }
        : state;
    case 'reset':
      return state.status === 'data'
        ? { ...state, settings: resetSettingsToDefaults(state.settings) }
        : state;
  }
}

export type SettingsSectionView = {
  section: SettingDescriptor['section'];
  labelKey: SettingDescriptor['labelKey'];
  items: Array<{
    descriptor: SettingDescriptor;
    labelKey: SettingDescriptor['labelKey'];
    value: unknown;
  }>;
};

const SECTION_LABELS: Record<SettingDescriptor['section'], SettingDescriptor['labelKey']> = {
  general: 'settings.section.general',
  languages: 'settings.section.languages',
  translation: 'settings.section.translation',
  subtitle: 'settings.section.subtitle',
  appearance: 'settings.section.appearance',
  playback: 'settings.section.playback',
  voice: 'settings.section.voice',
  learning: 'settings.section.learning',
  sync: 'settings.section.sync',
  advanced: 'settings.section.advanced',
  internal: 'settings.section.internal',
};

export function selectSettingsSections(settings: Settings, query = ''): SettingsSectionView[] {
  const matches = query.trim() ? new Set(searchSettings(query).map((item) => item.key)) : null;
  const sections: SettingsSectionView[] = [];
  for (const descriptor of SETTINGS_REGISTRY) {
    if (!descriptor.searchable) continue;
    if (matches && !matches.has(descriptor.key)) continue;
    let section = sections.find((item) => item.section === descriptor.section);
    if (!section) {
      section = {
        section: descriptor.section,
        labelKey: SECTION_LABELS[descriptor.section],
        items: [],
      };
      sections.push(section);
    }
    section.items.push({
      descriptor,
      labelKey: descriptor.labelKey,
      value: settings[descriptor.key],
    });
  }
  return sections;
}

export function selectSearchResults(
  query: string,
  translateLabel?: (key: string) => string,
): SettingsSearchResult[] {
  const labels = translateLabel
    ? Object.fromEntries(
        SETTINGS_REGISTRY.map((item) => [item.labelKey, translateLabel(item.labelKey)]),
      )
    : {};
  return searchSettings(query, labels);
}

export type SettingsRepository = {
  load(): Promise<Result<Settings>>;
  save(settings: Settings): Promise<Result<void>>;
};

export function createKvSettingsRepository(
  kv: KeyValueStore,
  storageKey = 'settings',
  logger?: Logger,
): SettingsRepository {
  return {
    async load() {
      try {
        const raw = await kv.get<unknown>(storageKey);
        const hasExplicitQualityPref =
          raw !== null &&
          typeof raw === 'object' &&
          !Array.isArray(raw) &&
          isPlayerQualityPref((raw as Record<string, unknown>).playerQualityPref);
        const legacyQualityPref = hasExplicitQualityPref
          ? null
          : await readLegacyPlayerQualityPref(kv, logger);
        const merged = applyLegacyPlayerQualityPref(raw, legacyQualityPref);
        if (merged === undefined) return ok(normalizeSettings(DEFAULT_SETTINGS));
        return ok(resolveSettings(merged));
      } catch (error) {
        const appError = toAppError(error, 'storage');
        logger?.warn('settings load failed', { storageKey }, appError);
        return err(appError);
      }
    },
    async save(settings) {
      try {
        await kv.set(storageKey, settings);
        return ok(undefined);
      } catch (error) {
        const appError = toAppError(error, 'storage');
        logger?.warn('settings save failed', { storageKey }, appError);
        return err(appError);
      }
    },
  };
}

export type SettingsPageController = {
  getState(): SettingsPageState;
  load(): Promise<SettingsPageState>;
  patch(patch: SettingsPatch): Promise<Result<Settings>>;
  reset(): Promise<Result<Settings>>;
  dispatch(action: SettingsPageAction): SettingsPageState;
};

export function createSettingsPageController(
  repository: SettingsRepository,
  initial: SettingsPageState = INITIAL_SETTINGS_PAGE_STATE,
  onChange?: (state: SettingsPageState) => void,
): SettingsPageController {
  let state = initial;
  // Serializes read-modify-write saves so concurrent patch/reset calls apply on
  // top of the previous result instead of overwriting each other.
  let writeTail: Promise<void> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = writeTail.then(task, task);
    writeTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  const setState = (next: SettingsPageState) => {
    state = next;
    onChange?.(state);
    return state;
  };
  const dispatch = (action: SettingsPageAction) => setState(settingsPageReducer(state, action));

  return {
    getState: () => state,
    dispatch,
    async load() {
      dispatch({ type: 'load-start' });
      const result = await repository.load();
      if (!result.ok) return setState({ status: 'error', error: result.error });
      return dispatch({ type: 'load-success', settings: result.value });
    },
    patch(patch) {
      return enqueue(async () => {
        if (state.status !== 'data') {
          return err(AppError.unknown('Settings are not loaded'));
        }
        const next = applySettingsPatch(state.settings, patch);
        const saved = await repository.save(next);
        if (!saved.ok) {
          setState({ status: 'error', error: saved.error });
          return saved;
        }
        dispatch({ type: 'patch', patch });
        return ok(next);
      });
    },
    reset() {
      return enqueue(async () => {
        if (state.status !== 'data') {
          return err(AppError.unknown('Settings are not loaded'));
        }
        const next = resetSettingsToDefaults(state.settings);
        const saved = await repository.save(next);
        if (!saved.ok) {
          setState({ status: 'error', error: saved.error });
          return saved;
        }
        dispatch({ type: 'reset' });
        return ok(next);
      });
    },
  };
}

export function describeSettingKey(key: SettingsKey): SettingDescriptor {
  return getSettingDescriptor(key);
}
