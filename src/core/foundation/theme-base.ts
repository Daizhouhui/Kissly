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

export type AmbientGradient = {
  /** 顶部氛围色（不透明） */
  top: string;
  /** 中段过渡色，与 base 平滑衔接 */
  mid: string;
  /** 页面基础底色，渐变末端回到它 */
  base: string;
  /** 氛围渐变覆盖的高度占屏幕比例 */
  heightRatio: number;
};

/**
 * 顶部氛围光：Trancy 式玫瑰色调（视频/播客页共用，学习/我的不启用）。
 * 静态采样值来自设计规格 §1.1；动态封面取色落地前作为兜底，
 * 色值保持集中在这一处，后续取色机制只需产出同结构的颜色。
 */
export function getAmbientGradient(
  mode: ThemeMode,
  strength: 'soft' | 'strong' = 'soft',
): AmbientGradient {
  if (mode === 'dark') {
    return {
      top: strength === 'strong' ? '#221A1C' : '#1C1618',
      mid: strength === 'strong' ? '#171315' : '#141113',
      base: '#110F10',
      heightRatio: strength === 'strong' ? 0.64 : 0.58,
    };
  }
  return {
    top: strength === 'strong' ? '#F2D0D9' : '#F4D8DC',
    mid: strength === 'strong' ? '#F5E7EC' : '#F5EDEF',
    base: '#F5F5FA',
    heightRatio: strength === 'strong' ? 0.68 : 0.6,
  };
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
