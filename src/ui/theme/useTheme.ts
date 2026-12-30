import { useMemo } from 'react';
import { Easing, useColorScheme } from 'react-native';
import {
  createThemeBase,
  resolveThemeMode,
  EASING,
  type EasingCurve,
  type ThemeAccent,
  type ThemeBase,
  type ThemeColors,
  type ThemeMode,
} from '@/src/core/foundation';
import type { BackgroundStyle } from '@/src/core/settings';
import { useSetting } from '@/src/app/runtime/services';

type EasingFn = ReturnType<typeof Easing.bezier>;

function easingFromToken(curve: EasingCurve): EasingFn {
  return Easing.bezier(...curve);
}

export type AppThemeColors = ThemeColors & {
  bgElevated: string;
  cardElevated: string;
  divider: string;
  textTertiary: string;
  textInverse: string;
  onOverlay: string;
  primaryPressed: string;
  primarySoft: string;
  dangerSoft: string;
  successSoft: string;
  warningSoft: string;
  pressed: string;
  accent: string;
  onDanger: string;
  skeleton: string;
  focusRing: string;
};

export type AppThemeShadows = {
  card: string;
  floating: string;
};

export type AppThemeMotion = {
  press: number;
  enter: number;
  sheet: number;
  easingPress: EasingFn;
  easingEnter: EasingFn;
  easingSheet: EasingFn;
};

export type AppTheme = Omit<ThemeBase, 'colors'> & {
  colors: AppThemeColors;
  shadows: AppThemeShadows;
  motion: AppThemeMotion;
  bgStyle: BackgroundStyle;
};

export function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const value = parseInt(hex[1], 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return `rgba(${r},${g},${b},${clamped})`;
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
  if (rgba) {
    const parts = rgba[1].split(',').map((part) => part.trim());
    if (parts.length >= 3) return `rgba(${parts[0]},${parts[1]},${parts[2]},${clamped})`;
  }
  return color;
}

export function buildAppTheme(
  mode: ThemeMode,
  accent: ThemeAccent,
  bgStyle: BackgroundStyle,
): AppTheme {
  const base = createThemeBase(mode, accent);
  const colors: AppThemeColors = {
    ...base.colors,
    bgElevated: base.colors.surface,
    cardElevated: base.colors.card,
    divider: withAlpha(base.colors.border, 0.7),
    textTertiary: base.colors.textMuted,
    textInverse: base.colors.onPrimary,
    onOverlay: base.colors.onOverlay,
    primaryPressed: base.colors.primaryDeep,
    primarySoft: withAlpha(base.colors.primary, 0.14),
    dangerSoft: withAlpha(base.colors.danger, 0.12),
    successSoft: withAlpha(base.colors.success, 0.12),
    warningSoft: withAlpha(base.colors.warning, 0.14),
    pressed: withAlpha(base.colors.text, 0.06),
    accent: base.colors.primary,
    onDanger: base.colors.onPrimary,
    skeleton: withAlpha(base.colors.textMuted, 0.18),
    focusRing: base.colors.primary,
  };
  const shadows: AppThemeShadows = base.dark
    ? {
        card: '0 1px 2px rgba(0,0,0,0.35)',
        floating: '0 4px 12px rgba(0,0,0,0.4), 0 16px 40px rgba(0,0,0,0.45)',
      }
    : {
        card: '0 1px 2px rgba(16,24,40,0.05)',
        floating: '0 4px 12px rgba(16,24,40,0.1), 0 16px 40px rgba(16,24,40,0.12)',
      };
  const motion: AppThemeMotion = {
    press: base.duration.fast,
    enter: base.duration.normal,
    sheet: base.duration.sheet,
    easingPress: easingFromToken(EASING.enter),
    easingEnter: easingFromToken(EASING.enter),
    easingSheet: easingFromToken(EASING.sheet),
  };
  return { ...base, colors, shadows, motion, bgStyle };
}

export function useTheme(): AppTheme {
  const scheme = useColorScheme();
  const preference = useSetting('theme');
  const accent = useSetting('themeAccent');
  const bgStyle = useSetting('bgStyle');
  const systemMode: ThemeMode = scheme === 'dark' ? 'dark' : 'light';
  const mode = resolveThemeMode(preference, systemMode);
  return useMemo(() => buildAppTheme(mode, accent, bgStyle), [mode, accent, bgStyle]);
}
