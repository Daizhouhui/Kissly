import { View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, RowGroup, SectionTitle, ToggleRow } from './primitives';

export function MorePanelScroll(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const subtitle = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const patchSubtitle = (patch: Partial<typeof subtitle>) =>
    controller.act({ kind: 'patchSettings', patch: { subtitle: patch } });

  return (
    <View testID="more-panel-scroll">
      <SectionTitle title={playerT('more.scroll')} />
      <RowGroup>
        <OptionRow
          label={playerT('more.scrollTop')}
          description={playerT('more.scrollTopDesc')}
          selected={subtitle.scrollMode === 'top'}
          onPress={() => patchSubtitle({ scrollMode: 'top' })}
          testID="scroll-mode-top"
        />
        <OptionRow
          label={playerT('more.scrollPage')}
          description={playerT('more.scrollPageDesc')}
          selected={subtitle.scrollMode === 'page'}
          onPress={() => patchSubtitle({ scrollMode: 'page' })}
          testID="scroll-mode-page"
        />
      </RowGroup>
      <SectionTitle title={playerT('more.sentenceMode')} />
      <RowGroup>
        <OptionRow
          label={playerT('more.sentenceSmart')}
          description={playerT('more.sentenceSmartDesc')}
          selected={subtitle.sentenceMode === 'smart'}
          onPress={() => patchSubtitle({ sentenceMode: 'smart' })}
          testID="sentence-mode-smart"
        />
        <OptionRow
          label={playerT('more.sentenceWhole')}
          description={playerT('more.sentenceWholeDesc')}
          selected={subtitle.sentenceMode === 'whole'}
          onPress={() => patchSubtitle({ sentenceMode: 'whole' })}
          testID="sentence-mode-whole"
        />
        <OptionRow
          label={playerT('more.sentenceAi')}
          description={playerT('more.sentenceAiDesc')}
          selected={subtitle.sentenceMode === 'ai'}
          onPress={() => patchSubtitle({ sentenceMode: 'ai' })}
          testID="sentence-mode-ai"
        />
      </RowGroup>
      <RowGroup>
        <ToggleRow
          label={playerT('more.subtitleScroll')}
          value={subtitle.transcript}
          onToggle={(value) => patchSubtitle({ transcript: value })}
          testID="scroll-toggle-transcript"
        />
      </RowGroup>
    </View>
  );
}
