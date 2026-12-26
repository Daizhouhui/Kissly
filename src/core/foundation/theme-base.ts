import { DURATION, FONT_SIZE, RADIUS, SPACING } from './tokens';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_ACCENT_IDS = [
  'blue',
  'violet',
  'red',
  'amber',
  'teal',
  'rose',
  'olive',
  'cocoa',
] as const;

export type ThemeAccent = (typeof THEME_ACCENT_IDS)[number];
export const DEFAULT_THEME_ACCENT: ThemeAccent = 'blue';

export function normalizeThemeAccent(value: unknown): ThemeAccent {
  return THEME_ACCENT_IDS.includes(value as ThemeAccent)
    ? (value as ThemeAccent)
    : DEFAULT_THEME_ACCENT;
}

export type ThemeColors = {
  background: string;
  surface: string;
  card: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryDeep: string;
  onPrimary: string;
  danger: string;
  success: string;
  warning: string;
  overlay: string;
};

export type ThemeBase = {
  mode: ThemeMode;
  dark: boolean;
  accent: ThemeAccent;
  colors: ThemeColors;
  radius: typeof RADIUS;
  spacing: typeof SPACING;
  fontSize: typeof FONT_SIZE;
  duration: typeof DURATION;
};

export const LIGHT_COLORS: ThemeColors = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  border: '#E2E5EA',
  text: '#111827',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  primary: '#0E7490',
  primaryDeep: '#0B5F78',
  onPrimary: '#FFFFFF',
  danger: '#B42318',
  success: '#067647',
  warning: '#B54708',
  overlay: 'rgba(0,0,0,0.5)',
};

export const DARK_COLORS: ThemeColors = {
  background: '#0B0F14',
  surface: '#11161D',
  card: '#151C25',
  border: '#243040',
  text: '#F3F4F6',
  textSecondary: '#D1D5DB',
  textMuted: '#9CA3AF',
  primary: '#38BDF8',
  primaryDeep: '#0EA5E9',
  onPrimary: '#06121A',
  danger: '#F97066',
  success: '#32D583',
  warning: '#FDB022',
  overlay: 'rgba(0,0,0,0.65)',
};

export function resolveThemeMode(preference: ThemePreference, systemScheme: ThemeMode): ThemeMode {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemScheme;
}

export function createThemeBase(
  mode: ThemeMode,
  accent: ThemeAccent = DEFAULT_THEME_ACCENT,
): ThemeBase {
  const resolved = normalizeThemeAccent(accent);
  return {
    mode,
    dark: mode === 'dark',
    accent: resolved,
    colors: mode === 'dark' ? { ...DARK_COLORS } : { ...LIGHT_COLORS },
    radius: RADIUS,
    spacing: SPACING,
    fontSize: FONT_SIZE,
    duration: DURATION,
  };
}
