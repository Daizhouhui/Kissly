import {
  buildAmbientGradient,
  type AmbientGradient,
  type AmbientStrength,
  type AmbientTint,
} from './ambient-color';
import { DURATION, FONT_SIZE, RADIUS, SPACING } from './tokens';

export type { AmbientGradient, AmbientStrength, AmbientTint } from './ambient-color';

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

/** 8 个强调色在浅/深两端的主色值（与播放器 themePalette 同源口径）。 */
export const THEME_ACCENT_PRESETS: Record<ThemeAccent, { light: string; dark: string }> = {
  blue: { light: '#006689', dark: '#84D0F8' },
  violet: { light: '#6246D9', dark: '#A48BFF' },
  red: { light: '#B83232', dark: '#F27C74' },
  amber: { light: '#A6510D', dark: '#DD883C' },
  teal: { light: '#0B786C', dark: '#2FB3A2' },
  rose: { light: '#C92A6B', dark: '#F27BA6' },
  olive: { light: '#5B741C', dark: '#91AD4F' },
  cocoa: { light: '#8D5B3A', dark: '#C88F66' },
};

/** 旧版本保存的主题色 id 映射到新 8 色板；未知值回退默认青蓝。 */
const LEGACY_ACCENT_MAP: Record<string, ThemeAccent> = {
  youtube: 'red',
  sage: 'olive',
  green: 'olive',
  matcha: 'olive',
  orange: 'amber',
  gold: 'amber',
  coral: 'red',
  plum: 'rose',
  sky: 'blue',
  indigo: 'violet',
};

export function normalizeThemeAccent(value: unknown): ThemeAccent {
  if (typeof value !== 'string') return DEFAULT_THEME_ACCENT;
  if (THEME_ACCENT_IDS.includes(value as ThemeAccent)) return value as ThemeAccent;
  return LEGACY_ACCENT_MAP[value] ?? DEFAULT_THEME_ACCENT;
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
  /** 学习/字幕/AI 元素的次强调紫（不随主题色 accent 翻转） */
  accentLearning: string;
  /** 淡紫软底：tag pill、AI 徽章底 */
  accentLearningSoft: string;
  /** 紫色实心底上的前景色 */
  onAccentLearning: string;
  /** 非激活 filter chip 的描边（透明底 chip 专用） */
  chipBorder: string;
  /** 底部 Tab 激活 pill 的底色 */
  tabActivePill: string;
  /** 底部 Tab 栏底色 */
  tabBar: string;
  /** 闪卡三色计数：新卡/学习中/待复习 */
  countBlue: string;
  countOrange: string;
  countGreen: string;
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

/**
 * Neutral palette aligned to the Trancy reference (wave 4 design spec §1.1/§6):
 * light canvas #F5F5FA, dark canvas #110F10 with blue-grey surfaces #242B30.
 * Primary follows Trancy's measured accent; contrast ≥4.5:1 verified.
 */
export const LIGHT_COLORS: ThemeColors = {
  background: '#F5F5FA',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  border: '#E2E5EA',
  text: '#111418',
  textSecondary: '#5A5F68',
  textMuted: '#6C717B', // 规格弱文字 #9AA0A8 对白底仅 2.9:1，按 AA 硬指标加深一档
  primary: '#006689',
  primaryDeep: '#004C66',
  onPrimary: '#FFFFFF',
  danger: '#B42318',
  success: '#067647',
  warning: '#B54708',
  overlay: 'rgba(0,0,0,0.5)',
  accentLearning: '#7230D2',
  accentLearningSoft: '#E5DCFA',
  onAccentLearning: '#FFFFFF',
  chipBorder: 'rgba(17,16,28,0.16)',
  tabActivePill: '#D1E5F3',
  tabBar: '#E8EFF6',
  countBlue: '#3B7CF0',
  countOrange: '#E08A00',
  countGreen: '#2FA26B',
};

export const DARK_COLORS: ThemeColors = {
  background: '#110F10',
  surface: '#242B30',
  card: '#242B30',
  border: '#3A4248',
  text: '#E8EAED',
  textSecondary: '#9BA1A9',
  textMuted: '#8F97A0', // 规格深色弱文字 #6E747C 对卡面 #242B30 过暗，提亮保 AA
  primary: '#84D0F8',
  primaryDeep: '#4FB6E8',
  onPrimary: '#0B0B0D',
  danger: '#F97066',
  success: '#32D583',
  warning: '#FDB022',
  overlay: 'rgba(0,0,0,0.65)',
  accentLearning: '#A78BFA',
  accentLearningSoft: '#2A2340',
  onAccentLearning: '#0B0B0D',
  chipBorder: 'rgba(255,255,255,0.22)',
  tabActivePill: '#2F363B',
  tabBar: '#1A2026',
  countBlue: '#7FA9FF',
  countOrange: '#F2AC5C',
  countGreen: '#66D19A',
};

export function resolveThemeMode(preference: ThemePreference, systemScheme: ThemeMode): ThemeMode {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemScheme;
}

/**
 * 顶部氛围光（设计规格 §7）：静态玫瑰色兜底 + 动态封面取色。
 * 颜色计算集中在 ambient-color.ts；这里保留原签名并新增可选 tint，
 * 调用方不传 tint 时输出与静态采样值完全一致。
 */
export function getAmbientGradient(
  mode: ThemeMode,
  strength: AmbientStrength = 'soft',
  tint?: AmbientTint | null,
): AmbientGradient {
  return buildAmbientGradient(mode, strength, tint);
}

function parseAccentHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function colorLuminance(hex: string): number {
  const [r, g, b] = parseAccentHex(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

function contrastRatio(a: string, b: string): number {
  const aL = colorLuminance(a);
  const bL = colorLuminance(b);
  return (Math.max(aL, bL) + 0.05) / (Math.min(aL, bL) + 0.05);
}

/** 实心主色上的前景色：对白底与墨底分别比对比度，取更优一侧。 */
function pickOnPrimary(background: string): string {
  return contrastRatio(background, '#FFFFFF') >= contrastRatio(background, '#0B0B0D')
    ? '#FFFFFF'
    : '#0B0B0D';
}

/** 把主色按比例压向黑色，得到按压态深色（primaryDeep）。 */
function shadePrimary(hex: string, factor: number): string {
  const [r, g, b] = parseAccentHex(hex).map((channel) =>
    Math.round(Math.max(0, Math.min(255, channel * factor))),
  );
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/**
 * 构造主题基座。强调色（accent）参与主色派生：primary / primaryDeep / onPrimary
 * 跟随所选强调色，其余中性色（文字、边框、状态色、学习紫）保持静态中性阶。
 */
export function createThemeBase(
  mode: ThemeMode,
  accent: ThemeAccent = DEFAULT_THEME_ACCENT,
): ThemeBase {
  const resolved = normalizeThemeAccent(accent);
  const palette = mode === 'dark' ? { ...DARK_COLORS } : { ...LIGHT_COLORS };
  const primary = THEME_ACCENT_PRESETS[resolved][mode];
  const onPrimary = pickOnPrimary(primary);
  const primaryDeep = shadePrimary(primary, mode === 'light' ? 0.82 : 0.85);
  return {
    mode,
    dark: mode === 'dark',
    accent: resolved,
    colors: { ...palette, primary, onPrimary, primaryDeep },
    radius: RADIUS,
    spacing: SPACING,
    fontSize: FONT_SIZE,
    duration: DURATION,
  };
}
