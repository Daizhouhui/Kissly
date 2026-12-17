import { Platform } from 'react-native';

import type { BackgroundStyle, ThemeAccent } from './core/types';
import { RADIUS } from './tokens';

export type ThemeMode = 'light' | 'dark';

export type Theme = {
  mode: ThemeMode;
  dark: boolean;
  accent: ThemeAccent;
  colors: {
    bg: string;
    bgElevated: string;
    surface: string;
    surfaceAlt: string;
    card: string;
    text: string;
    textSecondary: string;
    textTertiary: string;
    primary: string;
    primarySoft: string;
    primaryDeep: string;
    border: string;
    borderStrong: string;
    danger: string;
    success: string;
    warning: string;
    overlay: string;
    playerBg: string;
    playerSurface: string;
    tabBar: string;
    tabIconActive: string;
  };
  radius: typeof RADIUS;
  space: (n: number) => number;
  shadow: {
    card: object;
    floating: object;
  };
};

const lightBase: Theme['colors'] = {
  bg: '#F5F5F7',
  bgElevated: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceAlt: '#F1F1F4',
  card: '#FFFFFF',
  text: '#1A1B1F',
  textSecondary: '#646872',
  textTertiary: '#969AA3',
  primary: '#446B5B',
  primarySoft: '#E2ECE5',
  primaryDeep: '#315444',
  border: '#E4E4E9',
  borderStrong: '#D1D1D9',
  danger: '#D9534F',
  success: '#3E8B64',
  warning: '#C68435',
  overlay: 'rgba(16, 18, 22, 0.56)',
  playerBg: '#F2F2F5',
  playerSurface: '#FFFFFF',
  tabBar: '#E6E5EA',
  tabIconActive: '#261067',
};

const darkBase: Theme['colors'] = {
  bg: '#09090B',
  bgElevated: '#111113',
  surface: '#161618',
  surfaceAlt: '#202024',
  card: '#141416',
  text: '#F2F2F4',
  textSecondary: '#A9A9B2',
  textTertiary: '#707078',
  primary: '#8358E5',
  primarySoft: '#24193D',
  primaryDeep: '#5B22DD',
  border: '#29292E',
  borderStrong: '#3A3A42',
  danger: '#FF7B72',
  success: '#6FD3A0',
  warning: '#E8AD66',
  overlay: 'rgba(0, 0, 0, 0.70)',
  playerBg: '#050506',
  playerSurface: '#09090B',
  tabBar: '#050506',
  tabIconActive: '#8358E5',
};

type AccentColors = Pick<Theme['colors'], 'primary' | 'primarySoft' | 'primaryDeep'>;

const accents: Record<ThemeMode, Record<ThemeAccent, AccentColors>> = {
  light: {
    youtube: { primary: '#B33333', primarySoft: '#FBECEC', primaryDeep: '#8F2626' },
    sage: { primary: '#446B5B', primarySoft: '#E2ECE5', primaryDeep: '#315444' },
    violet: { primary: '#6339D8', primarySoft: '#ECE7FB', primaryDeep: '#4C2AB8' },
    blue: { primary: '#2F6FED', primarySoft: '#E8F0FE', primaryDeep: '#1D4ED8' },
    teal: { primary: '#0F9D8A', primarySoft: '#E3F7F4', primaryDeep: '#0B7C6D' },
    orange: { primary: '#E87817', primarySoft: '#FFF0E2', primaryDeep: '#C25A0C' },
    rose: { primary: '#E0447A', primarySoft: '#FDE8EF', primaryDeep: '#BE2F63' },
    green: { primary: '#2E9B63', primarySoft: '#E7F7EE', primaryDeep: '#237A4E' },
    plum: { primary: '#B54098', primarySoft: '#F6E8F3', primaryDeep: '#94347D' },
    sky: { primary: '#299FD6', primarySoft: '#E5F3FA', primaryDeep: '#2282AF' },
    gold: { primary: '#C2962E', primarySoft: '#F8F2E6', primaryDeep: '#9F7B26' },
    coral: { primary: '#DB6143', primarySoft: '#FBECE8', primaryDeep: '#B45037' },
    matcha: { primary: '#6B983E', primarySoft: '#EDF3E8', primaryDeep: '#587D33' },
    cocoa: { primary: '#9B6846', primarySoft: '#F3EDE9', primaryDeep: '#7F5539' },
    indigo: { primary: '#3749BE', primarySoft: '#E7E9F7', primaryDeep: '#2D3C9C' },
  },
  dark: {
    youtube: { primary: '#D24141', primarySoft: '#351418', primaryDeep: '#B93939' },
    sage: { primary: '#4F8D73', primarySoft: '#182423', primaryDeep: '#467C65' },
    violet: { primary: '#8358E5', primarySoft: '#24193D', primaryDeep: '#5B22DD' },
    blue: { primary: '#5289F6', primarySoft: '#192440', primaryDeep: '#4879D8' },
    teal: { primary: '#0CCCB2', primarySoft: '#0A3231', primaryDeep: '#0BB49D' },
    orange: { primary: '#F28F39', primarySoft: '#3C2517', primaryDeep: '#D57E32' },
    rose: { primary: '#EC6593', primarySoft: '#3B1C2A', primaryDeep: '#D05981' },
    green: { primary: '#31C579', primarySoft: '#123125', primaryDeep: '#2BAD6A' },
    plum: { primary: '#CC55AF', primarySoft: '#341831', primaryDeep: '#B44B9A' },
    sky: { primary: '#48B2E3', primarySoft: '#172D3C', primaryDeep: '#3F9DC8' },
    gold: { primary: '#DBAD42', primarySoft: '#372C19', primaryDeep: '#C1983A' },
    coral: { primary: '#E87D63', primarySoft: '#3A2120', primaryDeep: '#CC6E57' },
    matcha: { primary: '#81BE45', primarySoft: '#232F19', primaryDeep: '#72A73D' },
    cocoa: { primary: '#BB7C52', primarySoft: '#30211C', primaryDeep: '#A56D48' },
    indigo: { primary: '#4D5FD4', primarySoft: '#181C37', primaryDeep: '#4454BB' },
  },
};

export const THEME_ACCENTS: Array<{
  id: ThemeAccent;
  label: string;
  light: string;
  dark: string;
}> = [
  // 按常见主流 App 的主题色使用频率排序，默认紫罗兰置顶。
  { id: 'violet', label: '紫罗兰', light: '#6339D8', dark: '#8358E5' },
  { id: 'blue', label: '青蓝', light: '#2F6FED', dark: '#5289F6' },
  { id: 'green', label: '森绿', light: '#2E9B63', dark: '#31C579' },
  { id: 'youtube', label: '暗红', light: '#B33333', dark: '#D24141' },
  { id: 'rose', label: '玫瑰', light: '#E0447A', dark: '#EC6593' },
  { id: 'orange', label: '琥珀', light: '#E87817', dark: '#F28F39' },
  { id: 'teal', label: '青绿', light: '#0F9D8A', dark: '#0CCCB2' },
  { id: 'sky', label: '晴空', light: '#299FD6', dark: '#48B2E3' },
  { id: 'indigo', label: '靛蓝', light: '#3749BE', dark: '#4D5FD4' },
  { id: 'gold', label: '鎏金', light: '#C2962E', dark: '#DBAD42' },
  { id: 'plum', label: '莓紫', light: '#B54098', dark: '#CC55AF' },
  { id: 'coral', label: '珊瑚', light: '#DB6143', dark: '#E87D63' },
  { id: 'matcha', label: '抹茶', light: '#6B983E', dark: '#81BE45' },
  { id: 'sage', label: '鼠尾草', light: '#446B5B', dark: '#4F8D73' },
  { id: 'cocoa', label: '可可', light: '#9B6846', dark: '#BB7C52' },
];

function parseHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function mixHex(from: string, to: string, amount: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  const t = Math.max(0, Math.min(1, amount));
  const channel = (index: number) =>
    Math.round(a[index] + (b[index] - a[index]) * t)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/** 基于当前主题色相，生成指定饱和度和亮度的同色系底色。 */
function accentTint(accentPrimary: string, targetS: number, targetL: number): string {
  const [pr, pg, pb] = parseHex(accentPrimary);
  const r = pr / 255;
  const g = pg / 255;
  const b = pb / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  if (max !== min) {
    const d = max - min;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const q =
    targetL < 0.5
      ? targetL * (1 + targetS)
      : targetL + targetS - targetL * targetS;
  const p = 2 * targetL - q;
  const channel = (value: number) =>
    Math.round(Math.max(0, Math.min(1, value)) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${channel(hue2rgb(p, q, h + 1 / 3))}${channel(
    hue2rgb(p, q, h)
  )}${channel(hue2rgb(p, q, h - 1 / 3))}`;
}

/**
 * 浅色背景风格配方：统一以「紫罗兰 + 柔和」对齐 Trancy 的实测色为基准，
 * 只通过饱和度和亮度定义层级，再按当前主题色的色相自动生成。
 *
 * - subtle 更轻柔：底色更接近白、色偏更轻、层级对比更弱
 * - soft 柔和（默认）：完全复现 Trancy 参考组
 * - tinted 主题染：底色、搜索框、底栏与选中胶囊承载更明显的主题色
 */
type LightToneRecipe = {
  bg: [number, number];
  surface: [number, number];
  surfaceAlt: [number, number];
  tabBar: [number, number];
  primarySoft: [number, number];
  tabIconActive: [number, number];
  text: [number, number];
  textSecondary: [number, number];
  textTertiary: [number, number];
  border: [number, number];
  borderStrong: [number, number];
};

const LIGHT_TONE_RECIPES: Record<BackgroundStyle, LightToneRecipe> = {
  subtle: {
    bg: [0.18, 0.981],
    surface: [0.12, 0.995],
    surfaceAlt: [0.055, 0.938],
    tabBar: [0.14, 0.964],
    primarySoft: [0.58, 0.948],
    tabIconActive: [0.66, 0.25],
    text: [0.07, 0.11],
    textSecondary: [0.03, 0.355],
    textTertiary: [0.018, 0.435],
    border: [0.075, 0.925],
    borderStrong: [0.08, 0.875],
  },
  soft: {
    bg: [0.286, 0.973],
    surface: [0.2, 0.99],
    surfaceAlt: [0.08, 0.902],
    tabBar: [0.2, 0.951],
    primarySoft: [0.692, 0.924],
    tabIconActive: [0.731, 0.233],
    text: [0.111, 0.106],
    textSecondary: [0.046, 0.341],
    textTertiary: [0.028, 0.42],
    border: [0.118, 0.912],
    borderStrong: [0.102, 0.865],
  },
  tinted: {
    bg: [0.52, 0.953],
    surface: [0.35, 0.977],
    surfaceAlt: [0.24, 0.885],
    tabBar: [0.42, 0.93],
    primarySoft: [0.72, 0.88],
    tabIconActive: [0.76, 0.215],
    text: [0.18, 0.102],
    textSecondary: [0.085, 0.3],
    textTertiary: [0.05, 0.385],
    border: [0.2, 0.855],
    borderStrong: [0.26, 0.79],
  },
};

function applyLightBgStyle(
  colors: Theme['colors'],
  style: BackgroundStyle
): Theme['colors'] {
  const recipe = LIGHT_TONE_RECIPES[style] ?? LIGHT_TONE_RECIPES.soft;
  const tone = (key: keyof LightToneRecipe) =>
    accentTint(colors.primary, recipe[key][0], recipe[key][1]);
  const bg = tone('bg');
  const surface = tone('surface');
  return {
    ...colors,
    bg,
    bgElevated: surface,
    surface,
    surfaceAlt: tone('surfaceAlt'),
    card: surface,
    text: tone('text'),
    textSecondary: tone('textSecondary'),
    textTertiary: tone('textTertiary'),
    primarySoft: tone('primarySoft'),
    border: tone('border'),
    borderStrong: tone('borderStrong'),
    playerBg: bg,
    playerSurface: surface,
    tabBar: tone('tabBar'),
    tabIconActive: tone('tabIconActive'),
  };
}

/** 三档背景风格共用：浅色走统一配方，深色沿用深色层级推导。 */
function applyBgStyle(
  colors: Theme['colors'],
  dark: boolean,
  style: BackgroundStyle
): Theme['colors'] {
  const resolved: BackgroundStyle =
    style === 'subtle' || style === 'tinted' ? style : 'soft';
  if (!dark) return applyLightBgStyle(colors, resolved);
  const tinted = resolved === 'tinted';
  const subtle = resolved === 'subtle';
  const target = accentTint(
    colors.primary,
    tinted ? 0.26 : subtle ? 0.2 : 0.22,
    tinted ? 0.115 : subtle ? 0.08 : 0.09
  );
  const bgMix = tinted ? 0.6 : subtle ? 0.2 : 0.45;
  const surfaceMix = tinted ? 0.46 : subtle ? 0.18 : 0.5;
  const borderMix = tinted ? 0.32 : subtle ? 0.15 : 0.32;
  return {
    ...colors,
    bg: mixHex(colors.bg, target, bgMix),
    bgElevated: mixHex(colors.bgElevated, target, surfaceMix),
    surface: mixHex(colors.surface, target, surfaceMix),
    surfaceAlt: mixHex(colors.surfaceAlt, target, surfaceMix * 0.9),
    card: mixHex(colors.card, target, surfaceMix),
    playerBg: mixHex(colors.playerBg, target, bgMix),
    playerSurface: mixHex(colors.playerSurface, target, surfaceMix),
    border: mixHex(colors.border, target, borderMix),
    borderStrong: mixHex(colors.borderStrong, target, borderMix),
  };
}

export function getTheme(
  mode: ThemeMode,
  accent: ThemeAccent = 'violet',
  bgStyle: BackgroundStyle = 'soft'
): Theme {
  const dark = mode === 'dark';
  const base = dark ? darkBase : lightBase;
  const accentColors = accents[mode][accent] ?? accents[mode].violet;
  const merged = { ...base, ...accentColors };
  const resolvedBgStyle: BackgroundStyle =
    bgStyle === 'subtle' || bgStyle === 'tinted' ? bgStyle : 'soft';
  const styled = applyBgStyle(merged, dark, resolvedBgStyle);
  const colors: Theme['colors'] = {
    ...styled,
    // 浅色由风格配方统一生成；深色选中图标沿用主题主色。
    tabIconActive: dark ? styled.primary : styled.tabIconActive,
    // 深色底栏比内容区略浅、稍微发白；浅色底栏已由风格配方生成。
    tabBar: dark ? mixHex(styled.bg, '#FFFFFF', 0.06) : styled.tabBar,
  };
  return {
    mode,
    dark,
    accent,
    colors,
    radius: RADIUS,
    space: (n: number) => n * 4,
    shadow: {
      card: Platform.select({
        ios: {
          shadowColor: '#0B1220',
          shadowOpacity: dark ? 0.35 : 0.08,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
        },
        android: { elevation: 2 },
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

export const brandGradient = ['#446B5B', '#315444', '#446B5B'] as const;
