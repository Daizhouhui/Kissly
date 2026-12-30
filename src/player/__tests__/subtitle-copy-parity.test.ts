import {
  SUBTITLE_FONT_MATRIX,
  SUBTITLE_FONT_VALUES,
  SUBTITLE_WEIGHT_VALUES,
} from '../../core/settings';
import type { SubtitleFont, SubtitleWeight } from '../../core/settings';
import zhCN from '../../app/i18n/dictionaries/zh-CN.dictionary';
import zhTW from '../../app/i18n/dictionaries/zh-TW.dictionary';
import enUS from '../../app/i18n/dictionaries/en-US.dictionary';
import { ZH_CN } from '../i18n/i18n.zh-CN';
import { ZH_TW } from '../i18n/i18n.zh-TW';
import { EN_US } from '../i18n/i18n.en-US';
import { fontDescriptionKey } from '../ui/MorePanelStyle';

/**
 * 防漂移锁：设置页词典（settings.weight* / settings.font* / settings.fontFallback*）
 * 与播放器 MorePanelStyle 面板词典（subtitle.weight* / subtitle.font*）对同一存储值
 * 必须给出一致的展示名称与回退说明口径。两端词典保持独立（player 模块不反向依赖 app
 * i18n 层），一致性由本测试按契约矩阵锁定，避免 W7-QA-2 P2-1/P2-2 再次分叉。
 */

const LANGS = [
  { lang: 'zh-CN', app: zhCN, player: ZH_CN },
  { lang: 'zh-TW', app: zhTW, player: ZH_TW },
  { lang: 'en-US', app: enUS, player: EN_US },
] as const;

type AppDictKey = keyof typeof zhCN;

const WEIGHT_APP_KEY: Record<SubtitleWeight, AppDictKey> = {
  regular: 'settings.weightRegular',
  normal: 'settings.weightNormal',
  medium: 'settings.weightMedium',
  bold: 'settings.weightBold',
  heavy: 'settings.weightHeavy',
};

const WEIGHT_PLAYER_KEY: Record<SubtitleWeight, keyof typeof ZH_CN> = {
  regular: 'subtitle.weightRegular',
  normal: 'subtitle.weightNormal',
  medium: 'subtitle.weightMedium',
  bold: 'subtitle.weightBold',
  heavy: 'subtitle.weightHeavy',
};

const FONT_APP_KEY: Record<SubtitleFont, AppDictKey> = {
  default: 'settings.fontDefault',
  rounded: 'settings.fontRounded',
  serif: 'settings.fontSerif',
  geometric: 'settings.fontGeometric',
  kai: 'settings.fontKai',
};

const FONT_PLAYER_KEY: Record<SubtitleFont, keyof typeof ZH_CN> = {
  default: 'subtitle.fontDefault',
  rounded: 'subtitle.fontRounded',
  serif: 'subtitle.fontSerif',
  geometric: 'subtitle.fontGeometric',
  kai: 'subtitle.fontKai',
};

/** 旧的每字体风格/场景描述 key 已废弃：说明统一改为契约矩阵回退披露，残留即视为分叉。 */
const STALE_PLAYER_FONT_DESC_KEYS = [
  'subtitle.fontDefaultDesc',
  'subtitle.fontRoundedDesc',
  'subtitle.fontSerifDesc',
  'subtitle.fontGeometricDesc',
  'subtitle.fontKaiDesc',
] as const;

describe('字幕样式文案：设置页词典与播放器面板词典一致性', () => {
  it('同一 weight 存储值在三语下两端展示名称一致', () => {
    for (const { lang, app, player } of LANGS) {
      for (const weight of SUBTITLE_WEIGHT_VALUES) {
        expect({ lang, weight, player: player[WEIGHT_PLAYER_KEY[weight]] }).toEqual({
          lang,
          weight,
          player: app[WEIGHT_APP_KEY[weight]],
        });
      }
    }
  });

  it('同一 font 存储值在三语下两端展示名称一致', () => {
    for (const { lang, app, player } of LANGS) {
      for (const font of SUBTITLE_FONT_VALUES) {
        expect({ lang, font, player: player[FONT_PLAYER_KEY[font]] }).toEqual({
          lang,
          font,
          player: app[FONT_APP_KEY[font]],
        });
      }
    }
  });

  it('字体说明两端都按契约矩阵回退口径披露，且三语文案一致', () => {
    for (const { lang, app, player } of LANGS) {
      for (const font of SUBTITLE_FONT_VALUES) {
        const entry = SUBTITLE_FONT_MATRIX[font];
        const playerDescKey = fontDescriptionKey(font);
        if (entry.available.ios && entry.available.android) {
          expect({ lang, font, descKey: playerDescKey }).toEqual({
            lang,
            font,
            descKey: undefined,
          });
        } else if (entry.fallback === 'serif') {
          expect(playerDescKey).toBe('subtitle.fontFallbackSerif');
          if (playerDescKey) {
            expect({ lang, player: player[playerDescKey] }).toEqual({
              lang,
              player: app['settings.fontFallbackSerif'],
            });
          }
        } else {
          expect(playerDescKey).toBe('subtitle.fontFallbackSans');
          if (playerDescKey) {
            expect({ lang, player: player[playerDescKey] }).toEqual({
              lang,
              player: app['settings.fontFallbackSans'],
            });
          }
        }
      }
    }
  });

  it('播放器词典不再残留旧的每字体风格描述 key', () => {
    const lookup = (catalog: object, key: string): unknown =>
      (catalog as Record<string, unknown>)[key];
    for (const key of STALE_PLAYER_FONT_DESC_KEYS) {
      expect(lookup(ZH_CN, key)).toBeUndefined();
      expect(lookup(ZH_TW, key)).toBeUndefined();
      expect(lookup(EN_US, key)).toBeUndefined();
    }
  });
});
