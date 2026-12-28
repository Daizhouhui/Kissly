import { playerT } from '../i18n';
import type { SubtitleMode } from '../../core/settings';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, RowGroup, Sheet } from './primitives';

const MODES: {
  mode: SubtitleMode;
  labelKey: 'subtitle.modeOriginal' | 'subtitle.modeTranslation' | 'subtitle.modeBilingual';
  descKey:
    'subtitle.modeOriginalDesc' | 'subtitle.modeTranslationDesc' | 'subtitle.modeBilingualDesc';
}[] = [
  { mode: 'original', labelKey: 'subtitle.modeOriginal', descKey: 'subtitle.modeOriginalDesc' },
  {
    mode: 'translation',
    labelKey: 'subtitle.modeTranslation',
    descKey: 'subtitle.modeTranslationDesc',
  },
  { mode: 'bilingual', labelKey: 'subtitle.modeBilingual', descKey: 'subtitle.modeBilingualDesc' },
];

export function ModeMenu(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const visible = usePlayerSelector(controller, (state) => state.sheets.modeMenu);
  const mode = usePlayerSelector(controller, (state) => state.settings.subtitle.mode);
  return (
    <Sheet
      visible={visible}
      title={playerT('subtitle.modeLabel')}
      onClose={() => controller.act({ kind: 'closeSheet', sheet: 'modeMenu' })}
      testID="mode-menu"
    >
      <RowGroup>
        {MODES.map((item) => (
          <OptionRow
            key={item.mode}
            label={playerT(item.labelKey)}
            description={playerT(item.descKey)}
            selected={mode === item.mode}
            onPress={() => controller.act({ kind: 'setSubtitleMode', mode: item.mode })}
            testID={`mode-option-${item.mode}`}
          />
        ))}
      </RowGroup>
    </Sheet>
  );
}
