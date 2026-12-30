import { StyleSheet, View } from 'react-native';

import { playerT, type PlayerMessageKey } from '../i18n';
import {
  LISTENING_ORIGINAL_MODE_VALUES,
  LISTENING_TRANSLATION_MODE_VALUES,
  SUBTITLE_APPEARANCE_RANGES,
  SUBTITLE_FONT_SIZE_QUICK_PRESETS,
  SUBTITLE_REPEAT_COUNT_QUICK,
  clampSubtitleRange,
  type ListeningOriginalMode,
  type ListeningTranslationMode,
  type SubtitleFontSizeQuickId,
  type SubtitleRangeField,
} from '../../core/settings';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { Chip, OptionRow, RowGroup, SectionTitle, StepperRow, ToggleRow } from './primitives';
import { PLAYER_SPACING } from './theme';

const ORIGINAL_MODES: readonly ListeningOriginalMode[] = LISTENING_ORIGINAL_MODE_VALUES;
const TRANSLATION_MODES: readonly ListeningTranslationMode[] = LISTENING_TRANSLATION_MODE_VALUES;

const QUICK_SIZE_KEYS: Record<SubtitleFontSizeQuickId, PlayerMessageKey> = {
  small: 'more.fontSizeQuickSmall',
  standard: 'more.fontSizeQuickStandard',
  large: 'more.fontSizeQuickLarge',
  xlarge: 'more.fontSizeQuickXlarge',
};

/** 步进值按契约范围表步长计算，越界由契约 clamp 夹回区间端点。 */
function stepValue(field: SubtitleRangeField, current: number, direction: 1 | -1): number {
  const spec = SUBTITLE_APPEARANCE_RANGES[field];
  return clampSubtitleRange(field, current + direction * spec.step, current);
}

const styles = StyleSheet.create({
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: PLAYER_SPACING.xs,
    paddingVertical: PLAYER_SPACING.xs,
  },
});

export function MorePanelListening(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const subtitle = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const patchSubtitle = (patch: Partial<typeof subtitle>) =>
    controller.act({ kind: 'patchSettings', patch: { subtitle: patch } });
  const decreaseLabel = playerT('common.decrease');
  const increaseLabel = playerT('common.increase');

  return (
    <View testID="more-panel-listening">
      <SectionTitle title={playerT('more.listening')} />
      <RowGroup>
        <StepperRow
          label={playerT('more.fontSizeTargetListening')}
          valueLabel={playerT('more.fontSizeValue', { size: subtitle.listeningFontSize })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({
              listeningFontSize: stepValue('listeningFontSize', subtitle.listeningFontSize, -1),
            })
          }
          onIncrease={() =>
            patchSubtitle({
              listeningFontSize: stepValue('listeningFontSize', subtitle.listeningFontSize, 1),
            })
          }
          testID="listening-font-size"
        />
        <View style={styles.quickRow}>
          {SUBTITLE_FONT_SIZE_QUICK_PRESETS.listening.map((preset) => (
            <Chip
              key={preset.id}
              label={playerT(QUICK_SIZE_KEYS[preset.id])}
              active={subtitle.listeningFontSize === preset.value}
              onPress={() => patchSubtitle({ listeningFontSize: preset.value })}
              testID={`listening-font-size-quick-${preset.id}`}
            />
          ))}
        </View>
      </RowGroup>
      <SectionTitle title={playerT('precision.originalMode')} />
      <RowGroup>
        {ORIGINAL_MODES.map((mode) => (
          <OptionRow
            key={mode}
            label={playerT(
              mode === 'after'
                ? 'precision.modeAfter'
                : mode === 'always'
                  ? 'precision.modeAlways'
                  : 'precision.modeTap',
            )}
            selected={subtitle.listeningOriginalMode === mode}
            onPress={() => patchSubtitle({ listeningOriginalMode: mode })}
            testID={`listening-original-${mode}`}
          />
        ))}
      </RowGroup>
      <SectionTitle title={playerT('precision.translationMode')} />
      <RowGroup>
        {TRANSLATION_MODES.map((mode) => (
          <OptionRow
            key={mode}
            label={playerT(
              mode === 'always'
                ? 'precision.modeAlways'
                : mode === 'together'
                  ? 'precision.modeTogether'
                  : 'precision.modeTap',
            )}
            selected={subtitle.listeningTranslationMode === mode}
            onPress={() => patchSubtitle({ listeningTranslationMode: mode })}
            testID={`listening-translation-${mode}`}
          />
        ))}
      </RowGroup>
      <SectionTitle title={playerT('more.listeningRepeat')} />
      <RowGroup>
        <StepperRow
          label={playerT('precision.repeatCount')}
          valueLabel={playerT('precision.repeatCountValue', { count: subtitle.repeatCount })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({ repeatCount: stepValue('repeatCount', subtitle.repeatCount, -1) })
          }
          onIncrease={() =>
            patchSubtitle({ repeatCount: stepValue('repeatCount', subtitle.repeatCount, 1) })
          }
          testID="listening-repeat-count"
        />
        <View style={styles.quickRow}>
          {SUBTITLE_REPEAT_COUNT_QUICK.map((count) => (
            <Chip
              key={count}
              label={playerT('common.times', { count })}
              active={subtitle.repeatCount === count}
              onPress={() => patchSubtitle({ repeatCount: count })}
              testID={`listening-repeat-quick-${count}`}
            />
          ))}
        </View>
        <StepperRow
          label={playerT('precision.repeatInterval')}
          valueLabel={playerT('precision.repeatIntervalValue', {
            count: subtitle.repeatInterval,
          })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({
              repeatInterval: stepValue('repeatInterval', subtitle.repeatInterval, -1),
            })
          }
          onIncrease={() =>
            patchSubtitle({
              repeatInterval: stepValue('repeatInterval', subtitle.repeatInterval, 1),
            })
          }
          testID="listening-repeat-interval"
        />
        <ToggleRow
          label={playerT('precision.autoNext')}
          value={subtitle.autoNext}
          onToggle={(value) => patchSubtitle({ autoNext: value })}
          testID="listening-auto-next"
        />
      </RowGroup>
    </View>
  );
}
