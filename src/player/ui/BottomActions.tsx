import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { precisionRangeForCue } from '../state/precision';
import {
  selectActiveCueIndex,
  selectQualityLabel,
  selectShowTranslation,
} from '../state/selectors';
import { formatRate } from './format';
import { usePlayerSelector, usePlayerT } from './hooks';
import { IconButton } from './primitives';
import { PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function BottomActions(props: { controller: PlayerController; compact?: boolean }) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  const compact = props.compact === true;
  const { width } = useWindowDimensions();
  const narrow = width < 360;
  const dockSize = compact || narrow ? 36 : 40;
  const playSize = compact ? 44 : narrow ? 48 : 56;
  usePlayerT();
  const playing = usePlayerSelector(controller, (state) => state.playing);
  const ended = usePlayerSelector(controller, (state) => state.ended);
  const rate = usePlayerSelector(controller, (state) => state.rate);
  const qualityLabel = usePlayerSelector(controller, selectQualityLabel);
  const precisionActive = usePlayerSelector(controller, (state) => state.precision !== null);
  const loopSentence = usePlayerSelector(controller, (state) => state.loopSentence);
  const cueFavorite = usePlayerSelector(controller, (state) => state.cueFavorite);
  const showTranslation = usePlayerSelector(controller, selectShowTranslation);
  const activeIndex = usePlayerSelector(controller, selectActiveCueIndex);
  const hasCue = usePlayerSelector(controller, (state) => state.cueCount > 0);
  const fullscreen = usePlayerSelector(controller, (state) => state.fullscreen);

  const activeCue = () => controller.getCaptions().cueAt(activeIndex);

  const jumpCue = (offset: number) => {
    const target = activeIndex + offset;
    const cue = controller.getCaptions().cueAt(target);
    if (!cue) return;
    controller.act({ kind: 'tapCue', index: target, startSec: cue.start });
  };

  const togglePrecision = () => {
    if (precisionActive) {
      controller.act({ kind: 'precisionExit' });
      return;
    }
    const cue = activeCue();
    if (!cue) return;
    const next = controller.getCaptions().cueAt(activeIndex + 1);
    controller.act({
      kind: 'precisionEnter',
      cueIndex: activeIndex,
      range: precisionRangeForCue(cue, next),
    });
  };

  const toggleLoop = () => {
    const cue = activeCue();
    controller.act({
      kind: 'toggleLoopSentence',
      range: cue ? { start: cue.start, end: cue.end } : null,
    });
  };

  const transport = (
    <>
      <IconButton
        size={compact ? 36 : 44}
        icon="play-skip-back"
        label={playerT('actions.previous')}
        onPress={() => jumpCue(-1)}
        disabled={!hasCue || activeIndex <= 0}
        testID="action-prev"
      />
      <View style={[styles.playWrap, { borderRadius: playSize / 2 }]}>
        <IconButton
          icon={playing && !ended ? 'pause' : 'play'}
          label={playerT(playing && !ended ? 'actions.pause' : 'actions.play')}
          onPress={() => controller.act({ kind: playing && !ended ? 'pause' : 'play' })}
          size={playSize}
          color={theme.colors.onPrimary}
          style={styles.playButton}
          testID="action-play"
        />
      </View>
      <IconButton
        size={compact ? 36 : 44}
        icon="play-skip-forward"
        label={playerT('actions.next')}
        onPress={() => jumpCue(1)}
        disabled={!hasCue}
        testID="action-next"
      />
    </>
  );

  const dock = (
    <>
      <IconButton
        size={dockSize}
        icon="headset-outline"
        label={playerT(precisionActive ? 'actions.exitPrecision' : 'actions.enterPrecision')}
        onPress={togglePrecision}
        active={precisionActive}
        disabled={!hasCue}
        testID="action-precision"
      />
      <IconButton
        size={dockSize}
        icon="repeat"
        label={playerT('more.sentenceMode')}
        onPress={toggleLoop}
        active={loopSentence}
        disabled={!hasCue}
        testID="action-loop"
      />
      <IconButton
        size={dockSize}
        icon={cueFavorite ? 'bookmark' : 'bookmark-outline'}
        label={playerT('actions.favoriteCue')}
        onPress={() => controller.act({ kind: 'toggleCueFavorite' })}
        active={cueFavorite}
        disabled={!hasCue}
        testID="action-cue-favorite"
      />
      <IconButton
        size={dockSize}
        icon="language-outline"
        label={playerT('actions.toggleTranslation')}
        onPress={() => controller.act({ kind: 'toggleTranslation' })}
        active={showTranslation}
        testID="action-translation"
      />
      <IconButton
        size={dockSize}
        icon="speedometer-outline"
        label={playerT('actions.rate', { rate: formatRate(rate) })}
        onPress={() => controller.act({ kind: 'openSheet', sheet: 'rate' })}
        testID="action-rate"
      />
      <IconButton
        size={dockSize}
        icon="options-outline"
        label={playerT('actions.quality', { quality: qualityLabel })}
        onPress={() => controller.act({ kind: 'openSheet', sheet: 'quality' })}
        testID="action-quality"
      />
      <IconButton
        size={dockSize}
        icon="text-outline"
        label={playerT('actions.captions')}
        onPress={() => controller.act({ kind: 'openSheet', sheet: 'modeMenu' })}
        testID="action-mode"
      />
      <IconButton
        size={dockSize}
        icon={fullscreen === 'portrait' ? 'expand-outline' : 'contract-outline'}
        label={playerT(fullscreen === 'portrait' ? 'actions.fullscreen' : 'actions.exitFullscreen')}
        onPress={() => controller.act({ kind: 'toggleFullscreen' })}
        testID="action-fullscreen"
      />
    </>
  );

  if (compact) {
    return (
      <View style={styles.compactRow} testID="bottom-actions">
        <View style={styles.compactTransport}>{transport}</View>
        <View style={styles.compactDock}>{dock}</View>
      </View>
    );
  }

  return (
    <View style={styles.container} testID="bottom-actions">
      <View style={[styles.transport, narrow && styles.transportNarrow]}>{transport}</View>
      <View style={[styles.dock, width >= 600 && styles.dockWide]}>{dock}</View>
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
      gap: PLAYER_SPACING.sm,
    },
    transport: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: PLAYER_SPACING.xl,
    },
    transportNarrow: {
      gap: PLAYER_SPACING.lg,
    },
    playWrap: {
      boxShadow: theme.shadow.play,
    },
    playButton: {
      backgroundColor: theme.colors.primary,
    },
    dock: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: PLAYER_SPACING.xxs,
      borderRadius: PLAYER_RADIUS.card,
      backgroundColor: theme.colors.controlBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
    },
    dockWide: {
      alignSelf: 'center',
      width: '100%',
      maxWidth: 560,
    },
    compactRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.sm,
      gap: PLAYER_SPACING.xs,
    },
    compactTransport: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    compactDock: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      gap: 2,
    },
  });
