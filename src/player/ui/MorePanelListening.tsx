import { View } from 'react-native';

import { playerT } from '../i18n';
import type { ListeningOriginalMode, ListeningTranslationMode } from '../../core/settings';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, RowGroup, SectionTitle, StepperRow, ToggleRow } from './primitives';

const ORIGINAL_MODES: ListeningOriginalMode[] = ['after', 'always', 'tap'];
const TRANSLATION_MODES: ListeningTranslationMode[] = ['always', 'together', 'tap'];

export function MorePanelListening(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const subtitle = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const patchSubtitle = (patch: Partial<typeof subtitle>) =>
    controller.act({ kind: 'patchSettings', patch: { subtitle: patch } });
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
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
            patchSubtitle({ listeningFontSize: clamp(subtitle.listeningFontSize - 2, 14, 48) })
          }
          onIncrease={() =>
            patchSubtitle({ listeningFontSize: clamp(subtitle.listeningFontSize + 2, 14, 48) })
          }
          testID="listening-font-size"
        />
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
          onDecrease={() => patchSubtitle({ repeatCount: clamp(subtitle.repeatCount - 1, 1, 9) })}
          onIncrease={() => patchSubtitle({ repeatCount: clamp(subtitle.repeatCount + 1, 1, 9) })}
          testID="listening-repeat-count"
        />
        <StepperRow
          label={playerT('precision.repeatInterval')}
          valueLabel={playerT('precision.repeatIntervalValue', {
            count: subtitle.repeatInterval,
          })}
          decreaseLabel={decreaseLabel}
          increaseLabel={increaseLabel}
          onDecrease={() =>
            patchSubtitle({ repeatInterval: clamp(subtitle.repeatInterval - 1, 0, 10) })
          }
          onIncrease={() =>
            patchSubtitle({ repeatInterval: clamp(subtitle.repeatInterval + 1, 0, 10) })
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
