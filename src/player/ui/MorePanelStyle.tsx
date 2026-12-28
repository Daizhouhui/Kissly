import { View } from 'react-native';

import { playerT } from '../i18n';
import type { SubtitleColorId, SubtitleFont, SubtitleWeight } from '../../core/settings';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, RowGroup, SectionTitle, StepperRow, ToggleRow } from './primitives';

const FONTS: SubtitleFont[] = ['default', 'rounded', 'serif', 'geometric', 'kai'];
const WEIGHTS: SubtitleWeight[] = ['regular', 'normal', 'medium', 'bold', 'heavy'];
const COLORS: SubtitleColorId[] = ['auto', 'white', 'yellow', 'mint', 'cyan', 'pink'];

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

export function MorePanelStyle(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const subtitle = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const learningLang = usePlayerSelector(controller, (state) => state.settings.learningLang);
  const patchSubtitle = (patch: Partial<typeof subtitle>) =>
    controller.act({ kind: 'patchSettings', patch: { subtitle: patch } });
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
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
          onDecrease={() => patchSubtitle({ fontSize: clamp(subtitle.fontSize - 2, 12, 40) })}
          onIncrease={() => patchSubtitle({ fontSize: clamp(subtitle.fontSize + 2, 12, 40) })}
          testID="style-font-size"
        />
        <StepperRow
          label={playerT('more.fontSizeTargetLandscape')}
          valueLabel={playerT('more.fontSizeValue', { size: subtitle.landscapeFontSize })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({ landscapeFontSize: clamp(subtitle.landscapeFontSize - 2, 14, 48) })
          }
          onIncrease={() =>
            patchSubtitle({ landscapeFontSize: clamp(subtitle.landscapeFontSize + 2, 14, 48) })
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
            patchSubtitle({ landscapePosition: clamp(subtitle.landscapePosition - 0.05, 0, 0.9) })
          }
          onIncrease={() =>
            patchSubtitle({ landscapePosition: clamp(subtitle.landscapePosition + 0.05, 0, 0.9) })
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
            patchSubtitle({ backgroundOpacity: clamp(subtitle.backgroundOpacity - 0.1, 0, 1) })
          }
          onIncrease={() =>
            patchSubtitle({ backgroundOpacity: clamp(subtitle.backgroundOpacity + 0.1, 0, 1) })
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
        {FONTS.map((font) => (
          <OptionRow
            key={font}
            label={playerT(FONT_KEYS[font])}
            selected={subtitle.originalFont === font}
            onPress={() => patchSubtitle({ originalFont: font })}
            testID={`style-original-font-${font}`}
          />
        ))}
      </RowGroup>
      <SectionTitle title={playerT('more.fontTranslation')} />
      <RowGroup>
        {FONTS.map((font) => (
          <OptionRow
            key={font}
            label={playerT(FONT_KEYS[font])}
            selected={subtitle.translationFont === font}
            onPress={() => patchSubtitle({ translationFont: font })}
            testID={`style-translation-font-${font}`}
          />
        ))}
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
