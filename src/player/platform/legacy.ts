import AsyncStorage from '@react-native-async-storage/async-storage';

/** Zustand persist key used by the legacy app store (`kissmobile.app`). */
export const LEGACY_APP_STORE_KEY = 'kissmobile.app';

/**
 * Reads the legacy persisted app state so the player can import existing
 * settings, history, favorites and vocabulary on first run. Returns null when
 * the store is missing or malformed.
 */
export async function readLegacyAppState(): Promise<Record<string, unknown> | null> {
  try {
    const raw = await AsyncStorage.getItem(LEGACY_APP_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const state = (parsed as Record<string, unknown>).state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    return state as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function readLegacySettings(): Promise<unknown> {
  const state = await readLegacyAppState();
  return state?.settings;
}
