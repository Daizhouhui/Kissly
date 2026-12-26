import { View } from 'react-native';

import type { PlayerController } from '../state/controller';
import { CaptionSearch } from './CaptionSearch';
import { usePlayerT } from './hooks';

export function MorePanelSearch(props: { controller: PlayerController; onJump?: () => void }) {
  usePlayerT();
  return (
    <View testID="more-panel-search">
      <CaptionSearch controller={props.controller} onJump={props.onJump} />
    </View>
  );
}
