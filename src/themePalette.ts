import type { BackgroundStyle, ThemeAccent } from './core/types';

export type ThemeMode = 'light' | 'dark';

export type ThemeColors = {
  /** 页面画布底色 */
  bg: string;
  /** 抬高层底色（浮层 / 二级卡片） */
  bgElevated: string;
  /** 卡片与输入框之外的通用表面 */
  surface: string;
  /** 内嵌槽位、芯片、搜索框等弱化表面 */
  surfaceAlt: string;
  /** 卡片底色 */
  card: string;
  raised: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  primary: string;
  primarySoft: string;
  primaryDeep: string;
  primaryPressed: string;
  primaryDisabled: string;
  /** 主题色实心背景上的前景色（自动按对比度取白或深墨） */
  onPrimary: string;
  border: string;
  borderStrong: string;
  separator: string;
  inputBg: string;
  danger: string;
  onDanger: string;
  dangerSoft: string;
  onDangerSoft: string;
  success: string;
  successSoft: string;
  onSuccessSoft: string;
  warning: string;
  warningSoft: string;
  onWarningSoft: string;
  overlay: string;
  scrim: string;
  playerBg: string;
  playerSurface: string;
  tabBar: string;
  tabIconActive: string;
  glassTint: string;
  glassBorder: string;
  glassHighlight: string;
};

export const DEFAULT_THEME_ACCENT: ThemeAccent = 'blue';

type AccentPreset = {
  id: ThemeAccent;
  label: string;
  light: string;
  dark: string;
};

/**
 * 青蓝为默认与品牌色。色相间距拉开，浅色主色对白底/画布均 ≥ 4.5:1，
 * 深色主色对卡片 #141416 统一落在 6.6–7.3:1，避免某一主题过亮或过暗。
 */
export const THEME_ACCENTS: AccentPreset[] = [
  { id: 'blue', label: '青蓝', light: '#2563EB', dark: '#6F9BFF' },
  { id: 'violet', label: '紫罗兰', light: '#6246D9', dark: '#A48BFF' },
  { id: 'red', label: '绯红', light: '#B83232', dark: '#F27C74' },
  { id: 'amber', label: '琥珀', light: '#A6510D', dark: '#DD883C' },
  { id: 'teal', label: '松石', light: '#0B786C', dark: '#2FB3A2' },
  { id: 'rose', label: '莓果', light: '#C92A6B', dark: '#F27BA6' },
  { id: 'olive', label: '橄榄', light: '#5B741C', dark: '#91AD4F' },
  { id: 'cocoa', label: '可可', light: '#8D5B3A', dark: '#C88F66' },
];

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

/** 旧版本保存的主题色 id 映射到新的 8 色板；未知值回退到默认青蓝。 */
export function normalizeThemeAccent(value: unknown): ThemeAccent {
  if (typeof value !== 'string') return DEFAULT_THEME_ACCENT;
  if (THEME_ACCENTS.some((item) => item.id === value)) return value as ThemeAccent;
  return LEGACY_ACCENT_MAP[value] ?? DEFAULT_THEME_ACCENT;
}

// ---------------------------------------------------------------------------
// 感知色彩空间（OKLCH）：用于统一不同色相的表面染色与深浅派生。
// ---------------------------------------------------------------------------

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16) / 255,
    parseInt(value.slice(2, 4), 16) / 255,
    parseInt(value.slice(4, 6), 16) / 255,
  ];
}

function toHex(rgb: Rgb): string {
  return (
    '#' +
    rgb
      .map((channel) =>
        Math.round(Math.max(0, Math.min(1, channel)) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
      .toUpperCase()
  );
}

function srgbToLinear(channel: number) {
  return channel <= 0.04045
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function linearToSrgb(channel: number) {
  const clamped = Math.max(0, Math.min(1, channel));
  return clamped <= 0.0031308
    ? clamped * 12.92
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

type Oklch = { l: number; c: number; h: number };

function hexToOklch(hex: string): Oklch {
  const [r, g, b] = parseHex(hex).map(srgbToLinear) as Rgb;
  const okL = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const okM = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const okS = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(okL);
  const m_ = Math.cbrt(okM);
  const s_ = Math.cbrt(okS);
  const l = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  return {
    l,
    c: Math.sqrt(a * a + bb * bb),
    h: Math.atan2(bb, a),
  };
}

function oklchToHex({ l, c, h }: Oklch): string {
  const a = c * Math.cos(h);
  const bb = c * Math.sin(h);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * bb;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * bb;
  const s_ = l - 0.0894841775 * a - 1.291485548 * bb;
  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;
  const r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const b = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;
  return toHex([linearToSrgb(r), linearToSrgb(g), linearToSrgb(b)]);
}

export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = parseHex(hex).map(srgbToLinear) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function pickOnColor(background: string): string {
  return contrastRatio(background, '#FFFFFF') >= contrastRatio(background, '#0B0B0D')
    ? '#FFFFFF'
    : '#0B0B0D';
}

/** 保留原底色的感知亮度，改用主题色相和指定色度。 */
function tintNeutral(baseHex: string, hue: number, chroma: number): string {
  const { l } = hexToOklch(baseHex);
  return oklchToHex({ l, c: chroma, h: hue });
}

// ---------------------------------------------------------------------------
// 中性色阶：文字、边框与状态色不随主题色相染色，保证干净、稳定的阅读对比。
// ---------------------------------------------------------------------------

type NeutralTokens = Pick<
  ThemeColors,
  | 'bg'
  | 'surface'
  | 'surfaceAlt'
  | 'card'
  | 'bgElevated'
  | 'text'
  | 'textSecondary'
  | 'textTertiary'
  | 'border'
  | 'borderStrong'
  | 'overlay'
  | 'playerBg'
  | 'playerSurface'
  | 'tabBar'
  | 'danger'
  | 'success'
  | 'warning'
>;

const LIGHT_NEUTRAL: NeutralTokens = {
  bg: '#F5F5F7',
  surface: '#FEFEFF',
  surfaceAlt: '#EFF0F3',
  card: '#FEFEFF',
  bgElevated: '#FEFEFF',
  text: '#17181C',
  textSecondary: '#5B6069',
  textTertiary: '#676C75',
  border: 'rgba(15,23,42,0.08)',
  borderStrong: 'rgba(15,23,42,0.16)',
  overlay: 'rgba(16,18,22,0.56)',
  playerBg: '#F5F5F7',
  playerSurface: '#FEFEFF',
  tabBar: '#F2F2F5',
  danger: '#B42318',
  success: '#1F7A4D',
  warning: '#8A5510',
};

const DARK_NEUTRAL: NeutralTokens = {
  bg: '#0A0A0C',
  surface: '#141416',
  surfaceAlt: '#1E1E22',
  card: '#141416',
  bgElevated: '#1C1C20',
  text: '#F4F4F5',
  textSecondary: '#A6A6AF',
  textTertiary: '#8B8B95',
  border: 'rgba(255,255,255,0.09)',
  borderStrong: 'rgba(255,255,255,0.16)',
  overlay: 'rgba(0,0,0,0.70)',
  playerBg: '#050506',
  playerSurface: '#0B0B0E',
  tabBar: '#111114',
  danger: '#FF8A80',
  success: '#5FD39A',
  warning: '#E8AD66',
};

/** 背景风格只改变画布/卡片的极弱同色系染色，文字与边框保持中性。 */
const TINT_LEVELS: Record<
  ThemeMode,
  Record<BackgroundStyle, { bg: number; card: number; alt: number; tab: number }>
> = {
  light: {
    subtle: { bg: 0.004, card: 0.0015, alt: 0.006, tab: 0.004 },
    soft: { bg: 0.009, card: 0.0025, alt: 0.012, tab: 0.008 },
    tinted: { bg: 0.022, card: 0.006, alt: 0.026, tab: 0.018 },
  },
  dark: {
    subtle: { bg: 0.004, card: 0.004, alt: 0.006, tab: 0.004 },
    soft: { bg: 0.008, card: 0.007, alt: 0.011, tab: 0.008 },
    tinted: { bg: 0.017, card: 0.013, alt: 0.02, tab: 0.015 },
  },
};

const STATUS_SOFT = {
  light: {
    dangerSoft: '#FDECEA',
    successSoft: '#E8F6EF',
    warningSoft: '#FBF3E6',
    glassTint: 'rgba(255,255,255,0.72)',
    glassBorder: 'rgba(15,23,42,0.08)',
    glassHighlight: 'rgba(255,255,255,0.60)',
  },
  dark: {
    dangerSoft: '#2B1514',
    successSoft: '#10261C',
    warningSoft: '#2A1F10',
    glassTint: 'rgba(28,28,32,0.70)',
    glassBorder: 'rgba(255,255,255,0.10)',
    glassHighlight: 'rgba(255,255,255,0.12)',
  },
} as const;

const accentCache = new Map<string, Pick<
  ThemeColors,
  'primary' | 'primarySoft' | 'primaryDeep' | 'primaryPressed' | 'primaryDisabled' | 'onPrimary'
>>();

function getAccentColors(mode: ThemeMode, accent: ThemeAccent) {
  const key = `${mode}:${accent}`;
  const cached = accentCache.get(key);
  if (cached) return cached;
  const preset =
    THEME_ACCENTS.find((item) => item.id === accent) ?? THEME_ACCENTS[0];
  const primary = mode === 'light' ? preset.light : preset.dark;
  const o = hexToOklch(primary);
  const primaryDeep = oklchToHex({
    l: Math.max(0.2, o.l - (mode === 'light' ? 0.1 : 0.1)),
    c: o.c,
    h: o.h,
  });
  const primaryPressed = oklchToHex({
    l: Math.max(0.18, o.l - 0.06),
    c: o.c,
    h: o.h,
  });
  const primarySoft =
    mode === 'light'
      ? oklchToHex({ l: 0.97, c: 0.018, h: o.h })
      : oklchToHex({ l: 0.3, c: 0.055, h: o.h });
  const primaryDisabled =
    mode === 'light'
      ? tintNeutral(primary, o.h, o.c * 0.35)
      : tintNeutral(primary, o.h, o.c * 0.35);
  const result = {
    primary,
    primaryDeep,
    primaryPressed,
    primarySoft,
    primaryDisabled,
    onPrimary: pickOnColor(primary),
  };
  accentCache.set(key, result);
  return result;
}

export function getThemeColors(
  mode: ThemeMode,
  accent: ThemeAccent = DEFAULT_THEME_ACCENT,
  bgStyle: BackgroundStyle = 'soft'
): ThemeColors {
  const resolvedAccent = normalizeThemeAccent(accent);
  const neutral = mode === 'light' ? LIGHT_NEUTRAL : DARK_NEUTRAL;
  const accentColors = getAccentColors(mode, resolvedAccent);
  const hue = hexToOklch(accentColors.primary).h;
  const style = bgStyle === 'subtle' || bgStyle === 'tinted' ? bgStyle : 'soft';
  const tint = TINT_LEVELS[mode][style];

  const bg = tintNeutral(neutral.bg, hue, tint.bg);
  const card = tintNeutral(neutral.card, hue, tint.card);
  const surfaceAlt = tintNeutral(neutral.surfaceAlt, hue, tint.alt);
  const tabBar = tintNeutral(neutral.tabBar, hue, tint.tab);
  const status = STATUS_SOFT[mode];

  const onDanger = pickOnColor(neutral.danger);

  return {
    bg,
    bgElevated: card,
    surface: card,
    surfaceAlt,
    card,
    raised: mode === 'light' ? tintNeutral('#FFFFFF', hue, tint.card) : tintNeutral(neutral.bgElevated, hue, tint.alt),
    text: neutral.text,
    textSecondary: neutral.textSecondary,
    textTertiary: neutral.textTertiary,
    ...accentColors,
    border: neutral.border,
    borderStrong: neutral.borderStrong,
    separator: neutral.border,
    inputBg: surfaceAlt,
    danger: neutral.danger,
    onDanger,
    dangerSoft: status.dangerSoft,
    onDangerSoft: neutral.danger,
    success: neutral.success,
    successSoft: status.successSoft,
    onSuccessSoft: neutral.success,
    warning: neutral.warning,
    warningSoft: status.warningSoft,
    onWarningSoft: neutral.warning,
    overlay: neutral.overlay,
    scrim: neutral.overlay,
    playerBg: mode === 'light' ? bg : tintNeutral(neutral.playerBg, hue, tint.bg * 0.5),
    playerSurface: mode === 'light' ? card : tintNeutral(neutral.playerSurface, hue, tint.card),
    tabBar,
    tabIconActive: accentColors.primary,
    glassTint: status.glassTint,
    glassBorder: status.glassBorder,
    glassHighlight: status.glassHighlight,
  };
}