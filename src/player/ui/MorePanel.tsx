import { StyleSheet, View } from 'react-native';

import { playerT, type PlayerMessageKey } from '../i18n';
import type { PlayerController } from '../state/controller';
import type { MorePanel as MorePanelId } from '../state/types';
import { usePlayerSelector, usePlayerT } from './hooks';
import { MorePanelExport } from './MorePanelExport';
import { MorePanelListening } from './MorePanelListening';
import { MorePanelMain } from './MorePanelMain';
import { MorePanelRecord } from './MorePanelRecord';
import { MorePanelScroll } from './MorePanelScroll';
import { MorePanelSearch } from './MorePanelSearch';
import { MorePanelSleep } from './MorePanelSleep';
import { MorePanelStyle } from './MorePanelStyle';
import { Sheet, TextButton } from './primitives';
import { PLAYER_SPACING } from './theme';

const PANEL_TITLES: Record<Exclude<MorePanelId, null>, PlayerMessageKey> = {
  main: 'more.title',
  scroll: 'more.scroll',
  listening: 'more.listening',
  style: 'more.style',
  search: 'more.searchCaptions',
  export: 'more.exportCaptions',
  sleep: 'more.sleepTimer',
  record: 'more.record',
};

export function MorePanel(props: { controller: PlayerController }) {
  const { controller } = props;
  usePlayerT();
  const visible = usePlayerSelector(controller, (state) => state.sheets.main);
  const panel = usePlayerSelector(controller, (state) => state.sheets.more);
  const active: Exclude<MorePanelId, null> = panel ?? 'main';
  const close = () => controller.act({ kind: 'closeSheet', sheet: 'main' });
  const handleRequestClose = () => {
    if (active !== 'main') {
      controller.act({ kind: 'openMorePanel', panel: 'main' });
      return;
    }
    close();
  };

  return (
    <Sheet
      visible={visible}
      title={playerT(PANEL_TITLES[active])}
      onClose={close}
      onRequestClose={handleRequestClose}
      testID="more-panel"
    >
      {active !== 'main' ? (
        <View style={styles.backRow}>
          <TextButton
            label={playerT('more.backToMain')}
            onPress={() => controller.act({ kind: 'openMorePanel', panel: 'main' })}
            testID="more-back"
          />
        </View>
      ) : null}
      {active === 'main' ? <MorePanelMain controller={controller} /> : null}
      {active === 'scroll' ? <MorePanelScroll controller={controller} /> : null}
      {active === 'listening' ? <MorePanelListening controller={controller} /> : null}
      {active === 'style' ? <MorePanelStyle controller={controller} /> : null}
      {active === 'search' ? <MorePanelSearch controller={controller} onJump={close} /> : null}
      {active === 'export' ? <MorePanelExport controller={controller} /> : null}
      {active === 'sleep' ? <MorePanelSleep controller={controller} /> : null}
      {active === 'record' ? <MorePanelRecord controller={controller} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  backRow: {
    paddingVertical: PLAYER_SPACING.xs,
  },
});
