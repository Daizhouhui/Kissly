import { View } from 'react-native';

import { playerT, type PlayerMessageKey } from '../i18n';
import {
  SUBTITLE_APPEARANCE_RANGES,
  SUBTITLE_COLOR_VALUES,
  SUBTITLE_FONT_MATRIX,
  SUBTITLE_FONT_VALUES,
  SUBTITLE_WEIGHT_VALUES,
  clampSubtitleRange,
  type SubtitleColorId,
  type SubtitleFont,
  type SubtitleRangeField,
  type SubtitleWeight,
} from '../../core/settings';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, RowGroup, SectionTitle, StepperRow, ToggleRow } from './primitives';

const FONTS: readonly SubtitleFont[] = SUBTITLE_FONT_VALUES;
const WEIGHTS: readonly SubtitleWeight[] = SUBTITLE_WEIGHT_VALUES;
const COLORS: readonly SubtitleColorId[] = SUBTITLE_COLOR_VALUES;

/** 步进值按契约范围表步长计算，越界由契约 clamp 夹回区间端点。 */
function stepValue(field: SubtitleRangeField, current: number, direction: 1 | -1): number {
  const spec = SUBTITLE_APPEARANCE_RANGES[field];
  return clampSubtitleRange(field, current + direction * spec.step, current);
}

const FONT_KEYS: Record<
  SubtitleFont,
  | 'subtitle.fontDefault'
  | 'subtitle.fontRounded'
  | 'subtitle.fontSerif'
  | 'subtitle.fontGeometric'
  | 'subtitle.fontKai'
> = {
  default: 'subtitle.fontDefault',
  rounded: 'subtitle.fontRounded',
  serif: 'subtitle.fontSerif',
  geometric: 'subtitle.fontGeometric',
  kai: 'subtitle.fontKai',
};

const WEIGHT_KEYS: Record<
  SubtitleWeight,
  | 'subtitle.weightRegular'
  | 'subtitle.weightNormal'
  | 'subtitle.weightMedium'
  | 'subtitle.weightBold'
  | 'subtitle.weightHeavy'
> = {
  regular: 'subtitle.weightRegular',
  normal: 'subtitle.weightNormal',
  medium: 'subtitle.weightMedium',
  bold: 'subtitle.weightBold',
  heavy: 'subtitle.weightHeavy',
};

const COLOR_KEYS: Record<
  SubtitleColorId,
  | 'subtitle.colorAuto'
  | 'subtitle.colorWhite'
  | 'subtitle.colorYellow'
  | 'subtitle.colorMint'
  | 'subtitle.colorCyan'
  | 'subtitle.colorPink'
> = {
  auto: 'subtitle.colorAuto',
  white: 'subtitle.colorWhite',
  yellow: 'subtitle.colorYellow',
  mint: 'subtitle.colorMint',
  cyan: 'subtitle.colorCyan',
  pink: 'subtitle.colorPink',
};

/**
 * 字体回退说明 key：与设置页 subtitleChoices 同一口径——双端都有独立系统字体的项不披露；
 * 仅缺失端按契约矩阵 fallback 族给出无衬线 / 衬线回退说明，不伪装成真实生效字体。
 */
const FONT_FALLBACK_DESC_KEYS: Record<'sans' | 'serif', PlayerMessageKey> = {
  sans: 'subtitle.fontFallbackSans',
  serif: 'subtitle.fontFallbackSerif',
};

export function fontDescriptionKey(font: SubtitleFont): PlayerMessageKey | undefined {
  const entry = SUBTITLE_FONT_MATRIX[font];
  if (entry.available.ios && entry.available.android) return undefined;
  return FONT_FALLBACK_DESC_KEYS[entry.fallback];
}

export function MorePanelStyle(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const subtitle = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const learningLang = usePlayerSelector(controller, (state) => state.settings.learningLang);
  const patchSubtitle = (patch: Partial<typeof subtitle>) =>
    controller.act({ kind: 'patchSettings', patch: { subtitle: patch } });
  const decreaseLabel = playerT('common.decrease');
  const increaseLabel = playerT('common.increase');

  return (
    <View testID="more-panel-style">
      <SectionTitle title={playerT('more.fontSize')} />
      <RowGroup>
        <StepperRow
          label={playerT('more.fontSizeTargetPortrait')}
          valueLabel={playerT('more.fontSizeValue', { size: subtitle.fontSize })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({ fontSize: stepValue('fontSize', subtitle.fontSize, -1) })
          }
          onIncrease={() =>
            patchSubtitle({ fontSize: stepValue('fontSize', subtitle.fontSize, 1) })
          }
          testID="style-font-size"
        />
        <StepperRow
          label={playerT('more.fontSizeTargetLandscape')}
          valueLabel={playerT('more.fontSizeValue', { size: subtitle.landscapeFontSize })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({
              landscapeFontSize: stepValue('landscapeFontSize', subtitle.landscapeFontSize, -1),
            })
          }
          onIncrease={() =>
            patchSubtitle({
              landscapeFontSize: stepValue('landscapeFontSize', subtitle.landscapeFontSize, 1),
            })
          }
          testID="style-landscape-font-size"
        />
        <StepperRow
          label={playerT('landscape.subtitlePosition')}
          valueLabel={playerT('more.positionValue', {
            value: Math.round(subtitle.landscapePosition * 100),
          })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({
              landscapePosition: stepValue('landscapePosition', subtitle.landscapePosition, -1),
            })
          }
          onIncrease={() =>
            patchSubtitle({
              landscapePosition: stepValue('landscapePosition', subtitle.landscapePosition, 1),
            })
          }
          testID="style-landscape-position"
        />
        <StepperRow
          label={playerT('more.backgroundOpacity')}
          valueLabel={playerT('common.percent', {
            value: Math.round(subtitle.backgroundOpacity * 100),
          })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({
              backgroundOpacity: stepValue('backgroundOpacity', subtitle.backgroundOpacity, -1),
            })
          }
          onIncrease={() =>
            patchSubtitle({
              backgroundOpacity: stepValue('backgroundOpacity', subtitle.backgroundOpacity, 1),
            })
          }
          testID="style-background-opacity"
        />
        <ToggleRow
          label={playerT('more.showOnVideo')}
          value={subtitle.showOnVideo}
          onToggle={(value) => patchSubtitle({ showOnVideo: value })}
          testID="style-show-on-video"
        />
      </RowGroup>
      <SectionTitle title={playerT('more.fontOriginal', { lang: learningLang })} />
      <RowGroup>
        {FONTS.map((font) => {
          const descKey = fontDescriptionKey(font);
          return (
            <OptionRow
              key={font}
              label={playerT(FONT_KEYS[font])}
              description={descKey ? playerT(descKey) : undefined}
              selected={subtitle.originalFont === font}
              onPress={() => patchSubtitle({ originalFont: font })}
              testID={`style-original-font-${font}`}
            />
          );
        })}
      </RowGroup>
      <SectionTitle title={playerT('more.fontTranslation')} />
      <RowGroup>
        {FONTS.map((font) => {
          const descKey = fontDescriptionKey(font);
          return (
            <OptionRow
              key={font}
              label={playerT(FONT_KEYS[font])}
              description={descKey ? playerT(descKey) : undefined}
              selected={subtitle.translationFont === font}
              onPress={() => patchSubtitle({ translationFont: font })}
              testID={`style-translation-font-${font}`}
            />
          );
        })}
      </RowGroup>
      <SectionTitle title={playerT('more.weight')} />
      <RowGroup>
        {WEIGHTS.map((weight) => (
          <OptionRow
            key={weight}
            label={playerT(WEIGHT_KEYS[weight])}
            selected={subtitle.originalWeight === weight}
            onPress={() => patchSubtitle({ originalWeight: weight })}
            testID={`style-original-weight-${weight}`}
          />
        ))}
      </RowGroup>
      <SectionTitle title={playerT('precision.original')} />
      <RowGroup>
        {COLORS.map((color) => (
          <OptionRow
            key={color}
            label={playerT(COLOR_KEYS[color])}
            selected={subtitle.originalColor === color}
            onPress={() => patchSubtitle({ originalColor: color })}
            testID={`style-original-color-${color}`}
          />
        ))}
      </RowGroup>
      <SectionTitle title={playerT('precision.translation')} />
      <RowGroup>
        {COLORS.map((color) => (
          <OptionRow
            key={color}
            label={playerT(COLOR_KEYS[color])}
            selected={subtitle.translationColor === color}
            onPress={() => patchSubtitle({ translationColor: color })}
            testID={`style-translation-color-${color}`}
          />
        ))}
      </RowGroup>
    </View>
  );
}
