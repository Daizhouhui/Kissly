import { Platform, type TextStyle } from 'react-native';

import type { BackgroundStyle, ThemeAccent } from '../../core/types';
import { FONT_SIZE, RADIUS, SPACING, TOUCH_TARGET, Z_INDEX } from '../../core/foundation/tokens';
import type {
  SubtitleColorId,
  SubtitleEdgeStyle,
  SubtitleFont,
  SubtitleWeight,
} from '../../core/settings';
import {
  SUBTITLE_FONT_VALUES,
  SUBTITLE_WEIGHT_TO_FONT_WEIGHT,
  subtitleFontFamily,
  type SubtitleFontPlatform,
} from '../../core/settings';
import {
  THEME_ACCENTS,
  getThemeColors,
  type ThemeColors as AppThemeColors,
  type ThemeMode,
} from '../../themePalette';

export type PlayerColors = AppThemeColors & {
  background: string;
  textMuted: string;
  elevated: string;
  hairline: string;
  glass: string;
  glassStrong: string;
  accentSoft: string;
  amberSoft: string;
  dangerSoft: string;
  successSoft: string;
  scrim: string;
  scrimStrong: string;
  controlBg: string;
  chipBg: string;
  /** 弹层 sheet 底（Trancy 实测：浅 #EEF4FB / 深同 playerSurface #151D21） */
  sheetBg: string;
  /** sheet 内分组圆角卡底（浅白卡 / 深偏蓝灰 #242B30，比 sheet 底亮一档） */
  groupBg: string;
  transparent: string;
};

export type PlayerOnVideoColors = {
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  danger: string;
  success: string;
  warning: string;
  accentSoft: string;
  glass: string;
  glassStrong: string;
  controlBg: string;
  chipBg: string;
  hairline: string;
  scrim: string;
  scrimStrong: string;
};

export type PlayerShadow = {
  knob: string;
  play: string;
  sheet: string;
  toast: string;
  card: string;
};

export type PlayerTheme = {
  mode: ThemeMode;
  dark: boolean;
  accent: ThemeAccent;
  colors: PlayerColors;
  onVideo: PlayerOnVideoColors;
  shadow: PlayerShadow;
};

function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return hex;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

const themeCache = new Map<string, PlayerTheme>();

/**
 * Player design tokens built on the app's own palette (cyan-blue primary,
 * light/dark neutrals, 8 accent presets). The player adds semantic tokens for
 * glass chrome, surfaces, shadows and the always-dark on-video layer.
 * Documented in docs/architecture/player.md.
 */
export function createPlayerTheme(
  mode: ThemeMode,
  accent: ThemeAccent = 'blue',
  bgStyle: BackgroundStyle = 'soft',
): PlayerTheme {
  const key = `${mode}:${accent}:${bgStyle}`;
  const cached = themeCache.get(key);
  if (cached) return cached;
  const base = getThemeColors(mode, accent, bgStyle);
  const dark = mode === 'dark';
  const preset = THEME_ACCENTS.find((item) => item.id === accent) ?? THEME_ACCENTS[0];
  const onVideoPrimary = preset.dark;
  const colors: PlayerColors = {
    ...base,
    background: base.playerBg,
    surface: base.playerSurface,
    card: base.card,
    border: base.border,
    text: base.text,
    textSecondary: base.textSecondary,
    textMuted: base.textTertiary,
    primary: base.primary,
    primaryDeep: base.primaryDeep,
    onPrimary: base.onPrimary,
    danger: base.danger,
    success: base.success,
    warning: base.warning,
    overlay: base.overlay,
    elevated: base.bgElevated,
    hairline: base.glassBorder,
    glass: base.glassTint,
    glassStrong: dark ? 'rgba(12,11,17,0.90)' : 'rgba(255,255,255,0.92)',
    accentSoft: base.primarySoft,
    amberSoft: base.warningSoft,
    dangerSoft: base.dangerSoft,
    successSoft: base.successSoft,
    scrim: base.scrim,
    scrimStrong: dark ? 'rgba(0,0,0,0.78)' : 'rgba(0,0,0,0.62)',
    controlBg: dark ? 'rgba(20,19,24,0.72)' : 'rgba(255,255,255,0.78)',
    chipBg: dark ? 'rgba(20,19,24,0.86)' : 'rgba(255,255,255,0.90)',
    sheetBg: dark ? base.playerSurface : '#EEF4FB',
    groupBg: base.card,
    transparent: 'transparent',
  };
  const onVideo: PlayerOnVideoColors = {
    text: '#FFFFFF',
    textSecondary: 'rgba(255,255,255,0.84)',
    textMuted: 'rgba(255,255,255,0.64)',
    primary: onVideoPrimary,
    onPrimary: '#0B0F14',
    danger: '#F97066',
    success: '#32D583',
    warning: '#FDB022',
    accentSoft: withAlpha(onVideoPrimary, 0.22),
    glass: 'rgba(11,15,20,0.72)',
    glassStrong: 'rgba(11,15,20,0.88)',
    controlBg: 'rgba(17,22,29,0.72)',
    chipBg: 'rgba(17,22,29,0.86)',
    hairline: 'rgba(255,255,255,0.16)',
    scrim: 'rgba(0,0,0,0.55)',
    scrimStrong: 'rgba(0,0,0,0.78)',
  };
  const shadow: PlayerShadow = {
    knob: dark ? '0 1px 4px rgba(0,0,0,0.45)' : '0 1px 3px rgba(15,23,42,0.18)',
    play: `0 6px 18px ${withAlpha(colors.primary, dark ? 0.28 : 0.22)}`,
    sheet: dark ? '0 -12px 32px rgba(0,0,0,0.45)' : '0 -10px 28px rgba(15,23,42,0.14)',
    toast: dark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 8px 24px rgba(15,23,42,0.16)',
    card: dark ? '0 8px 24px rgba(0,0,0,0.35)' : '0 8px 24px rgba(15,23,42,0.12)',
  };
  const theme: PlayerTheme = { mode, dark, accent, colors, onVideo, shadow };
  themeCache.set(key, theme);
  return theme;
}

export const DEFAULT_PLAYER_THEME = createPlayerTheme('dark', 'blue');

/** Theme used for chrome rendered on top of the video stage (always dark). */
export function createOnVideoTheme(theme: PlayerTheme): PlayerTheme {
  const v = theme.onVideo;
  return {
    ...theme,
    dark: true,
    colors: {
      ...theme.colors,
      background: '#000000',
      surface: v.glassStrong,
      card: v.glassStrong,
      border: v.hairline,
      text: v.text,
      textSecondary: v.textSecondary,
      textMuted: v.textMuted,
      primary: v.primary,
      primaryDeep: v.primary,
      onPrimary: v.onPrimary,
      danger: v.danger,
      success: v.success,
      warning: v.warning,
      elevated: v.controlBg,
      hairline: v.hairline,
      glass: v.glass,
      glassStrong: v.glassStrong,
      accentSoft: v.accentSoft,
      amberSoft: 'rgba(253,176,34,0.18)',
      dangerSoft: 'rgba(249,112,102,0.18)',
      successSoft: 'rgba(50,213,131,0.18)',
      scrim: v.scrim,
      scrimStrong: v.scrimStrong,
      controlBg: v.controlBg,
      chipBg: v.chipBg,
      sheetBg: v.glassStrong,
      groupBg: 'rgba(255,255,255,0.10)',
      transparent: 'transparent',
    },
    shadow: {
      ...theme.shadow,
      play: `0 6px 18px ${withAlpha(v.primary, 0.32)}`,
    },
  };
}

export const MOTION = {
  press: 140,
  fade: 180,
  sheet: 280,
  ambient: 320,
} as const;

/** 低频定时器间隔（ms）：只驱动倒计时/高亮补间文案，不在手势帧路径上。 */
export const TIMERS = {
  /** 卡拉 OK 逐词高亮补间，仅播放且启用时运行。 */
  karaokeHighlight: 100,
  /** 睡眠倒计时面板剩余文案刷新。 */
  sleepCountdown: 500,
  /** 进度轨睡眠 chip 剩余文案刷新。 */
  sleepChip: 1000,
} as const;

export const TYPE = {
  title: { fontSize: FONT_SIZE.title, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: FONT_SIZE.callout, fontWeight: '500' as const },
  label: { fontSize: FONT_SIZE.small, fontWeight: '600' as const },
  caption: { fontSize: FONT_SIZE.caption, fontWeight: '500' as const },
  section: {
    fontSize: FONT_SIZE.caption,
    fontWeight: '700' as const,
    letterSpacing: 0.6,
  },
} as const;

export const PLAYER_RADIUS = RADIUS;
export const PLAYER_SPACING = SPACING;
export const PLAYER_FONT_SIZE = FONT_SIZE;
export const PLAYER_TOUCH_TARGET = TOUCH_TARGET;
export const PLAYER_Z_INDEX = Z_INDEX;

/** Subtitle colors rendered over the video: always bright on the dark stage. */
export const SUBTITLE_COLORS: Record<SubtitleColorId, string> = {
  auto: '#FFFFFF',
  white: '#FFFFFF',
  yellow: '#FDB022',
  mint: '#32D583',
  cyan: '#38BDF8',
  pink: '#F97066',
};

/** Subtitle colors rendered in the transcript: mapped to theme-aware tokens. */
export function subtitleColorInTranscript(id: SubtitleColorId, colors: PlayerColors): string {
  switch (id) {
    case 'yellow':
      return colors.warning;
    case 'mint':
      return colors.success;
    case 'cyan':
      return colors.primary;
    case 'pink':
      return colors.danger;
    case 'white':
    case 'auto':
    default:
      return colors.text;
  }
}

/** 从 rgba() 主题 token 读取通道，按给定 alpha 重写；通道不写死 hex。 */
function rgbaWithAlpha(rgba: string, alpha: number): string {
  const match = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return rgba;
  return `rgba(${match[1]},${match[2]},${match[3]},${alpha})`;
}

/**
 * 给 6 位 hex 主题色叠加 alpha；非 6 位（rgba() / 缩写 hex）回退 rgbaWithAlpha，
 * 不再用后缀拼 `00/66` 这类依赖 6 位 hex 的写法。
 */
export function hexWithAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  if (value.length === 6) return withAlpha(hex, alpha);
  return rgbaWithAlpha(hex, alpha);
}

/**
 * 视频上字幕文字底块背景。透明度 <= 0 时返回 undefined（不渲染底块空壳）；
 * 底块底色取自 onVideo 玻璃 token，alpha 由 backgroundOpacity 设置决定。
 */
export function subtitleBlockBackground(
  backgroundOpacity: number,
  glass: string,
): string | undefined {
  if (!Number.isFinite(backgroundOpacity) || backgroundOpacity <= 0) return undefined;
  return rgbaWithAlpha(glass, backgroundOpacity);
}

/**
 * 边样式 → RN 文本投影。`none` 不挂投影；`shadow` 走主题深色 scrimStrong，
 * 不写死颜色/偏移。逐句稿列表不调用此投影。
 */
export function subtitleEdgeShadow(edgeStyle: SubtitleEdgeStyle, scrimStrong: string): TextStyle {
  if (edgeStyle !== 'shadow') return {};
  return {
    textShadowColor: scrimStrong,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  };
}

const subtitlePlatform: SubtitleFontPlatform = Platform.OS === 'ios' ? 'ios' : 'android';

/**
 * 兼容导出：当前平台字幕字体族投影，唯一数据源为契约字体矩阵
 * （core/settings/subtitleAppearance.SUBTITLE_FONT_MATRIX / subtitleFontFamily）。
 * 新代码优先直接调用契约 `subtitleFontFamily(font, platform)`。
 */
export const SUBTITLE_FONT_FAMILY: Record<SubtitleFont, string | undefined> = Object.fromEntries(
  SUBTITLE_FONT_VALUES.map((font) => [font, subtitleFontFamily(font, subtitlePlatform)]),
) as Record<SubtitleFont, string | undefined>;

/**
 * 兼容导出：字重枚举 → RN 字重刻度，唯一数据源为契约权重映射。
 * 新代码优先直接调用契约 `subtitleFontWeight(weight)`。
 */
export const SUBTITLE_FONT_WEIGHT: Record<SubtitleWeight, TextStyle['fontWeight']> = {
  ...SUBTITLE_WEIGHT_TO_FONT_WEIGHT,
};

/**
 * 渲染面入口：按当前平台解析契约字体矩阵（不可用族回退 undefined，由 RN 用系统字体兜底）。
 */
export function subtitleFamily(font: SubtitleFont): string | undefined {
  return subtitleFontFamily(font, subtitlePlatform);
}

export const CONTROL_SIZE = 44;
/** 进度轨命中区高度（视觉轨道保持 4px，命中区按 44pt 触控目标）。 */
export const RAIL_HIT_HEIGHT = PLAYER_TOUCH_TARGET.minimum;
export const SHEET_MAX_HEIGHT_RATIO = 0.86;
/** 弹层横向最大宽度（宽屏设备居中限宽）。 */
export const SHEET_MAX_WIDTH = 560;
export const MAX_FONT_SCALE = 1.5;

/** 单选/复选圆点尺寸与描边。 */
export const CHECKBOX_SIZE = 24;
export const CHECKBOX_BORDER = 1.5;

/** 开关轨道/旋钮尺寸刻度（track 圆角为高度一半，knob 圆角为尺寸一半）。 */
export const SWITCH_TRACK = {
  width: 48,
  height: 28,
  padding: 3,
} as const;
export const SWITCH_KNOB_SIZE = 22;

/** 横屏字幕纵向定位补偿：底部控制条出现时避让条高，清洁态留边距。 */
export const SUBTITLE_BAR_OFFSET_CONTROLS = 184;
export const SUBTITLE_BAR_OFFSET_CLEAN = 16;
export const SUBTITLE_BOTTOM_SAFE = 60;
export const SUBTITLE_BOTTOM_CLAMP = 80;

/** 状态/错误卡片图标与徽标定位刻度。 */
export const STATUS_CARD_MAX_WIDTH = 320;
export const STATUS_ICON_SIZE = 48;
export const AD_BADGE_FULLSCREEN_TOP = 56;
