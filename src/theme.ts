import { Platform } from 'react-native';

import type { BackgroundStyle, ThemeAccent } from './core/types';
import { RADIUS } from './tokens';
import {
  DEFAULT_THEME_ACCENT,
  THEME_ACCENTS,
  getThemeColors,
  normalizeThemeAccent,
  type ThemeColors,
  type ThemeMode,
} from './themePalette';

export type { ThemeAccent, ThemeColors, ThemeMode };
export { THEME_ACCENTS, normalizeThemeAccent };

export type Theme = {
  mode: ThemeMode;
  dark: boolean;
  accent: ThemeAccent;
  colors: ThemeColors;
  radius: typeof RADIUS;
  space: (n: number) => number;
  shadow: {
    card: object;
    floating: object;
  };
};

export function getTheme(
  mode: ThemeMode,
  accent: ThemeAccent = DEFAULT_THEME_ACCENT,
  bgStyle: BackgroundStyle = 'soft'
): Theme {
  const dark = mode === 'dark';
  const resolvedAccent = normalizeThemeAccent(accent);
  return {
    mode,
    dark,
    accent: resolvedAccent,
    colors: getThemeColors(mode, resolvedAccent, bgStyle),
    radius: RADIUS,
    space: (n: number) => n * 4,
    shadow: {
      card: Platform.select({
        ios: {
          shadowColor: '#0B1220',
          shadowOpacity: dark ? 0.35 : 0.07,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
        },
        android: { elevation: dark ? 2 : 1 },
        default: {},
      }) as object,
      floating: Platform.select({
        ios: {
          shadowColor: '#0B1220',
          shadowOpacity: 0.28,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: 10 },
        },
        android: { elevation: 8 },
        default: {},
      }) as object,
    },
  };
}

export function getBrandGradient(theme: Theme): [string, string, string] {
  return [theme.colors.primary, theme.colors.primaryDeep, theme.colors.primary];
}

/** 默认品牌渐变（青蓝）：用于主题尚未就绪时的静态占位。 */
export const brandGradient = ['#2563EB', '#1D4ED8', '#2563EB'] as const;