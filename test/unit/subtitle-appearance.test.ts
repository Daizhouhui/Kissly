import { DEFAULT_SETTINGS, normalizeSettings } from '../../src/core/settings';
import {
  LISTENING_ORIGINAL_MODE_VALUES,
  LISTENING_TRANSLATION_MODE_VALUES,
  SUBTITLE_APPEARANCE_RANGES,
  SUBTITLE_COLOR_VALUES,
  SUBTITLE_EDGE_STYLE_VALUES,
  SUBTITLE_FONT_MATRIX,
  SUBTITLE_FONT_SIZE_QUICK_PRESETS,
  SUBTITLE_FONT_VALUES,
  SUBTITLE_MODE_VALUES,
  SUBTITLE_METRICS_RULES,
  SUBTITLE_OVERLAY_MAX_LINES,
  SUBTITLE_PRESETS,
  SUBTITLE_REPEAT_COUNT_QUICK,
  SUBTITLE_SCROLL_MODE_VALUES,
  SUBTITLE_SENTENCE_MODE_VALUES,
  SUBTITLE_WEIGHT_TO_FONT_WEIGHT,
  SUBTITLE_WEIGHT_VALUES,
  subtitleFontFamily,
  subtitleFontWeight,
} from '../../src/core/settings/subtitleAppearance';
import type { SubtitleStylePatch } from '../../src/core/settings';

const STYLE_PATCH_KEYS: ReadonlyArray<keyof SubtitleStylePatch> = [
  'fontSize',
  'landscapeFontSize',
  'mode',
  'backgroundOpacity',
  'originalFont',
  'translationFont',
  'originalWeight',
  'translationWeight',
  'landscapePosition',
  'originalColor',
  'translationColor',
  'edgeStyle',
];

describe('subtitleAppearance 契约：枚举白名单', () => {
  it('各枚举白名单非空且无重复字面量', () => {
    const lists = [
      SUBTITLE_MODE_VALUES,
      SUBTITLE_FONT_VALUES,
      SUBTITLE_WEIGHT_VALUES,
      SUBTITLE_COLOR_VALUES,
      SUBTITLE_SCROLL_MODE_VALUES,
      SUBTITLE_SENTENCE_MODE_VALUES,
      LISTENING_ORIGINAL_MODE_VALUES,
      LISTENING_TRANSLATION_MODE_VALUES,
    ];
    for (const list of lists) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('权重白名单保留全部旧枚举字面量', () => {
    expect([...SUBTITLE_WEIGHT_VALUES].sort()).toEqual([
      'bold',
      'heavy',
      'medium',
      'normal',
      'regular',
    ]);
  });

  it('字体白名单覆盖 default/rounded/serif/geometric/kai', () => {
    expect([...SUBTITLE_FONT_VALUES].sort()).toEqual([
      'default',
      'geometric',
      'kai',
      'rounded',
      'serif',
    ]);
  });
});

describe('subtitleAppearance 契约：范围 / 步进表', () => {
  it('数值字段区间与现有 normalize 夹取口径一致', () => {
    expect(SUBTITLE_APPEARANCE_RANGES.fontSize).toEqual({
      min: 14,
      max: 36,
      step: 1,
      integer: true,
    });
    expect(SUBTITLE_APPEARANCE_RANGES.listeningFontSize).toEqual({
      min: 16,
      max: 28,
      step: 1,
      integer: true,
    });
    expect(SUBTITLE_APPEARANCE_RANGES.landscapeFontSize).toEqual({
      min: 12,
      max: 40,
      step: 1,
      integer: true,
    });
    expect(SUBTITLE_APPEARANCE_RANGES.backgroundOpacity).toEqual({
      min: 0,
      max: 1,
      step: 0.05,
      integer: false,
    });
    expect(SUBTITLE_APPEARANCE_RANGES.landscapePosition).toEqual({
      min: 0,
      max: 1,
      step: 0.05,
      integer: false,
    });
    expect(SUBTITLE_APPEARANCE_RANGES.repeatCount).toEqual({
      min: 1,
      max: 20,
      step: 1,
      integer: true,
    });
    expect(SUBTITLE_APPEARANCE_RANGES.repeatInterval).toEqual({
      min: 0,
      max: 10,
      step: 0.5,
      integer: false,
    });
  });

  it('normalize 按契约表夹取边界值（越界回填到区间端点）', () => {
    const clamp = (patch: Partial<typeof DEFAULT_SETTINGS.subtitle>) =>
      normalizeSettings({
        ...DEFAULT_SETTINGS,
        subtitle: { ...DEFAULT_SETTINGS.subtitle, ...patch },
      }).subtitle;

    expect(clamp({ fontSize: 999 }).fontSize).toBe(36);
    expect(clamp({ fontSize: 13 }).fontSize).toBe(14);
    expect(clamp({ fontSize: 37 }).fontSize).toBe(36);
    expect(clamp({ listeningFontSize: 999 }).listeningFontSize).toBe(28);
    expect(clamp({ listeningFontSize: 0 }).listeningFontSize).toBe(16);
    expect(clamp({ landscapeFontSize: 999 }).landscapeFontSize).toBe(40);
    expect(clamp({ landscapeFontSize: 11 }).landscapeFontSize).toBe(12);
    expect(clamp({ landscapeFontSize: 41 }).landscapeFontSize).toBe(40);
    expect(clamp({ backgroundOpacity: 2 }).backgroundOpacity).toBe(1);
    expect(clamp({ backgroundOpacity: -1 }).backgroundOpacity).toBe(0);
    expect(clamp({ landscapePosition: 9 }).landscapePosition).toBe(1);
    expect(clamp({ landscapePosition: -1 }).landscapePosition).toBe(0);
    expect(clamp({ repeatCount: 0 }).repeatCount).toBe(1);
    expect(clamp({ repeatCount: 999 }).repeatCount).toBe(20);
    expect(clamp({ repeatInterval: 99 }).repeatInterval).toBe(10);
    expect(clamp({ repeatInterval: -1 }).repeatInterval).toBe(0);
  });

  it('白名单内的枚举值归一后原样保留', () => {
    const fixed = normalizeSettings({
      ...DEFAULT_SETTINGS,
      subtitle: {
        ...DEFAULT_SETTINGS.subtitle,
        mode: 'original',
        originalFont: 'serif',
        translationFont: 'kai',
        originalWeight: 'heavy',
        translationWeight: 'normal',
        originalColor: 'yellow',
        translationColor: 'cyan',
        scrollMode: 'page',
        sentenceMode: 'ai',
        listeningOriginalMode: 'always',
        listeningTranslationMode: 'together',
        edgeStyle: 'shadow',
      },
    }).subtitle;
    expect(fixed.mode).toBe('original');
    expect(fixed.originalFont).toBe('serif');
    expect(fixed.translationFont).toBe('kai');
    expect(fixed.originalWeight).toBe('heavy');
    expect(fixed.translationWeight).toBe('normal');
    expect(fixed.originalColor).toBe('yellow');
    expect(fixed.translationColor).toBe('cyan');
    expect(fixed.scrollMode).toBe('page');
    expect(fixed.sentenceMode).toBe('ai');
    expect(fixed.listeningOriginalMode).toBe('always');
    expect(fixed.listeningTranslationMode).toBe('together');
    expect(fixed.edgeStyle).toBe('shadow');
  });

  it('edgeStyle 白名单为 none / shadow，默认 none', () => {
    expect([...SUBTITLE_EDGE_STYLE_VALUES]).toEqual(['none', 'shadow']);
    expect(DEFAULT_SETTINGS.subtitle.edgeStyle).toBe('none');
  });

  it('edgeStyle 越界或缺字段时回填 none，合法值原样保留', () => {
    const clamp = (patch: { edgeStyle?: unknown }) =>
      normalizeSettings({
        ...DEFAULT_SETTINGS,
        subtitle: { ...DEFAULT_SETTINGS.subtitle, ...patch },
      }).subtitle;
    expect(clamp({ edgeStyle: 'outline' }).edgeStyle).toBe('none');
    expect(clamp({ edgeStyle: null }).edgeStyle).toBe('none');
    expect(clamp({ edgeStyle: undefined }).edgeStyle).toBe('none');
    expect(clamp({ edgeStyle: 'shadow' }).edgeStyle).toBe('shadow');
    expect(clamp({}).edgeStyle).toBe('none');
  });
});

describe('subtitleAppearance 契约：字号快捷档与重复次数快捷档', () => {
  const QUICK_IDS = ['small', 'standard', 'large', 'xlarge'] as const;

  it('字号快捷档覆盖 portrait / landscape / listening，档位 id 固定且严格递增落在区间内', () => {
    const rangeKeys = {
      portrait: 'fontSize',
      landscape: 'landscapeFontSize',
      listening: 'listeningFontSize',
    } as const;
    for (const surface of ['portrait', 'landscape', 'listening'] as const) {
      const presets = SUBTITLE_FONT_SIZE_QUICK_PRESETS[surface];
      expect(presets.map((item) => item.id)).toEqual([...QUICK_IDS]);
      const range = SUBTITLE_APPEARANCE_RANGES[rangeKeys[surface]];
      let previous = Number.NEGATIVE_INFINITY;
      for (const item of presets) {
        expect(item.value).toBeGreaterThanOrEqual(range.min);
        expect(item.value).toBeLessThanOrEqual(range.max);
        expect(item.value).toBeGreaterThan(previous);
        previous = item.value;
      }
    }
  });

  it('重复次数快捷档 3 / 5 / 10，全部落在 1–20 区间内', () => {
    expect([...SUBTITLE_REPEAT_COUNT_QUICK]).toEqual([3, 5, 10]);
    const range = SUBTITLE_APPEARANCE_RANGES.repeatCount;
    for (const count of SUBTITLE_REPEAT_COUNT_QUICK) {
      expect(count).toBeGreaterThanOrEqual(range.min);
      expect(count).toBeLessThanOrEqual(range.max);
    }
  });
});

describe('subtitleAppearance 契约：最多行数与预设 edgeStyle', () => {
  it('overlay 字幕最多两行防溢出', () => {
    expect(SUBTITLE_OVERLAY_MAX_LINES).toBe(2);
  });

  it('四个内置预设 patch 携带合法 edgeStyle：cinema 为 shadow，其余为 none', () => {
    for (const preset of SUBTITLE_PRESETS) {
      expect(SUBTITLE_EDGE_STYLE_VALUES).toContain(preset.patch.edgeStyle);
    }
    const byId = Object.fromEntries(SUBTITLE_PRESETS.map((preset) => [preset.id, preset.patch]));
    expect(byId.default.edgeStyle).toBe('none');
    expect(byId.compact.edgeStyle).toBe('none');
    expect(byId.cinema.edgeStyle).toBe('shadow');
    expect(byId.focus.edgeStyle).toBe('none');
  });
});

describe('subtitleAppearance 契约：权重映射', () => {
  it('五档权重映射到统一数字刻度（基准 = 现有 subtitleWeights）', () => {
    expect(SUBTITLE_WEIGHT_TO_FONT_WEIGHT).toEqual({
      regular: '400',
      normal: '500',
      medium: '600',
      bold: '700',
      heavy: '800',
    });
    for (const weight of SUBTITLE_WEIGHT_VALUES) {
      expect(subtitleFontWeight(weight)).toBe(SUBTITLE_WEIGHT_TO_FONT_WEIGHT[weight]);
    }
  });
});

describe('subtitleAppearance 契约：字体矩阵与双端回退', () => {
  it('标注每个字体在双端的可用性', () => {
    expect(SUBTITLE_FONT_MATRIX.default.available).toEqual({ ios: true, android: true });
    expect(SUBTITLE_FONT_MATRIX.rounded.available).toEqual({ ios: false, android: false });
    expect(SUBTITLE_FONT_MATRIX.serif.available).toEqual({ ios: true, android: true });
    expect(SUBTITLE_FONT_MATRIX.geometric.available).toEqual({ ios: false, android: false });
    expect(SUBTITLE_FONT_MATRIX.kai.available).toEqual({ ios: true, android: false });
  });

  it('解析器返回与现有 Platform.select 等价的双端族名', () => {
    expect(subtitleFontFamily('default', 'ios')).toBeUndefined();
    expect(subtitleFontFamily('default', 'android')).toBeUndefined();
    expect(subtitleFontFamily('rounded', 'ios')).toBeUndefined();
    expect(subtitleFontFamily('rounded', 'android')).toBeUndefined();
    expect(subtitleFontFamily('serif', 'ios')).toBe('Georgia');
    expect(subtitleFontFamily('serif', 'android')).toBe('serif');
    expect(subtitleFontFamily('geometric', 'ios')).toBeUndefined();
    expect(subtitleFontFamily('geometric', 'android')).toBeUndefined();
    expect(subtitleFontFamily('kai', 'ios')).toBe('Kaiti SC');
    // Android 无楷体资源，回退到 serif 族（与现有 theme 行为一致）。
    expect(subtitleFontFamily('kai', 'android')).toBe('serif');
  });
});

describe('subtitleAppearance 契约：字号公式常量', () => {
  it('原文 / 译文差值与行高系数保持既有数值', () => {
    expect(SUBTITLE_METRICS_RULES.lineHeight.originalFactor).toBe(1.4);
    expect(SUBTITLE_METRICS_RULES.lineHeight.translationFactor).toBe(1.48);
    expect(SUBTITLE_METRICS_RULES.lineHeight.originalMinSize).toBe(14);
    expect(SUBTITLE_METRICS_RULES.translation.portrait).toEqual({ delta: 3, minSize: 12 });
    expect(SUBTITLE_METRICS_RULES.translation.landscape).toEqual({ delta: 5, minSize: 13 });
  });
});

describe('subtitleAppearance 契约：内置预设', () => {
  it('保留 default / compact / cinema / focus 四个 id', () => {
    expect(SUBTITLE_PRESETS.map((preset) => preset.id)).toEqual([
      'default',
      'compact',
      'cinema',
      'focus',
    ]);
  });

  it('预设补丁只含样式字段，且 default 预设与现有默认一致', () => {
    for (const preset of SUBTITLE_PRESETS) {
      for (const key of Object.keys(preset.patch) as Array<keyof SubtitleStylePatch>) {
        expect(STYLE_PATCH_KEYS).toContain(key);
      }
    }
    const defaults = DEFAULT_SETTINGS.subtitle;
    const defaultPatch = SUBTITLE_PRESETS.find((preset) => preset.id === 'default')?.patch;
    expect(defaultPatch).toEqual({
      fontSize: defaults.fontSize,
      landscapeFontSize: defaults.landscapeFontSize,
      mode: defaults.mode,
      backgroundOpacity: defaults.backgroundOpacity,
      originalFont: defaults.originalFont,
      translationFont: defaults.translationFont,
      originalWeight: defaults.originalWeight,
      translationWeight: defaults.translationWeight,
      landscapePosition: defaults.landscapePosition,
      originalColor: defaults.originalColor,
      edgeStyle: defaults.edgeStyle,
      translationColor: defaults.translationColor,
    });
  });
});

describe('subtitleAppearance 契约：旧存档兼容', () => {
  it('缺字段时回填默认值，不抛错', () => {
    const fixed = normalizeSettings({}).subtitle;
    expect(fixed).toEqual(DEFAULT_SETTINGS.subtitle);
  });

  it('越界数值与未知枚举回填默认，多余字段被忽略', () => {
    const fixed = normalizeSettings({
      subtitle: {
        fontSize: 'oops',
        originalWeight: 'ultra-bold',
        originalFont: 'handwriting',
        originalColor: 'neon',
        mode: 'broken',
        unknownField: 42,
      },
    }).subtitle;
    expect(fixed.fontSize).toBe(DEFAULT_SETTINGS.subtitle.fontSize);
    expect(fixed.originalWeight).toBe(DEFAULT_SETTINGS.subtitle.originalWeight);
    expect(fixed.originalFont).toBe(DEFAULT_SETTINGS.subtitle.originalFont);
    expect(fixed.originalColor).toBe(DEFAULT_SETTINGS.subtitle.originalColor);
    expect(fixed.mode).toBe(DEFAULT_SETTINGS.subtitle.mode);
    expect('unknownField' in fixed).toBe(false);
  });

  it('旧存档缺 edgeStyle 且字号越界时不抛错并按新区间回填', () => {
    const fixed = normalizeSettings({
      subtitle: { fontSize: 0, landscapeFontSize: 99, listeningFontSize: 999 },
    }).subtitle;
    expect(fixed.edgeStyle).toBe('none');
    expect(fixed.fontSize).toBe(14);
    expect(fixed.landscapeFontSize).toBe(40);
    expect(fixed.listeningFontSize).toBe(28);
  });
});
