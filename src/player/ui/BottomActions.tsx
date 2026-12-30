import { Ionicons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { selectionHaptic } from '../../app/platform/haptics';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { precisionRangeForCue } from '../state/precision';
import {
  selectActiveCueIndex,
  selectQualityLabel,
  selectShowTranslation,
} from '../state/selectors';
import { usePlayerSelector, usePlayerT } from './hooks';
import { IconButton } from './primitives';
import { usePressFeedback } from './pressFeedback';
import { PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function BottomActions(props: { controller: PlayerController; compact?: boolean }) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const press = usePressFeedback();
  const { controller } = props;
  const compact = props.compact === true;
  const { width } = useWindowDimensions();
  // 横屏 compact 三档：<360 极窄收图标到 32/40；360–400 保持 36/44；>=400 常规。
  const narrow = width < 360;
  const dockSize = compact ? (narrow ? 32 : 36) : narrow ? 44 : 46;
  const playSize = compact ? (narrow ? 40 : 44) : narrow ? 56 : 64;
  usePlayerT();
  const playing = usePlayerSelector(controller, (state) => state.playing);
  const ended = usePlayerSelector(controller, (state) => state.ended);
  const precisionActive = usePlayerSelector(controller, (state) => state.precision !== null);
  const loopSentence = usePlayerSelector(controller, (state) => state.loopSentence);
  const showTranslation = usePlayerSelector(controller, selectShowTranslation);
  const qualityLabel = usePlayerSelector(controller, selectQualityLabel);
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
      selectionHaptic();
      controller.act({ kind: 'precisionExit' });
      return;
    }
    const cue = activeCue();
    if (!cue) return;
    const next = controller.getCaptions().cueAt(activeIndex + 1);
    selectionHaptic();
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${playerT('actions.loopSentence')} · ${
          loopSentence ? playerT('common.on') : playerT('common.off')
        }`}
        accessibilityState={{ selected: loopSentence, disabled: !hasCue }}
        onPress={toggleLoop}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={!hasCue}
        testID="action-loop"
        hitSlop={4}
        style={[styles.loopPill, loopSentence && styles.loopPillActive, !hasCue && styles.disabled]}
      >
        <Animated.View style={press.animatedStyle}>
          <Ionicons
            name={loopSentence ? 'checkmark' : 'play'}
            size={16}
            color={loopSentence ? theme.colors.onPrimary : theme.colors.text}
          />
        </Animated.View>
      </Pressable>
      <IconButton
        size={compact ? (narrow ? 32 : 36) : 44}
        iconSize={compact ? undefined : 22}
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
        size={compact ? (narrow ? 32 : 36) : 44}
        iconSize={compact ? undefined : 22}
        icon="play-skip-forward"
        label={playerT('actions.next')}
        onPress={() => jumpCue(1)}
        disabled={!hasCue}
        testID="action-next"
      />
      <IconButton
        size={compact ? (narrow ? 32 : 36) : 44}
        iconSize={compact ? undefined : 22}
        icon={fullscreen === 'portrait' ? 'expand-outline' : 'contract-outline'}
        label={playerT(fullscreen === 'portrait' ? 'actions.fullscreen' : 'actions.exitFullscreen')}
        onPress={() => controller.act({ kind: 'toggleFullscreen' })}
        testID="action-fullscreen"
      />
    </>
  );

  const dock = (
    <>
      <IconButton
        size={dockSize}
        icon="language-outline"
        label={playerT('actions.toggleTranslation')}
        onPress={() => controller.act({ kind: 'toggleTranslation' })}
        active={showTranslation}
        style={styles.dockButton}
        testID="action-translation"
      />
      <IconButton
        size={dockSize}
        icon="text-outline"
        label={playerT('actions.captions')}
        onPress={() => controller.act({ kind: 'openSheet', sheet: 'modeMenu' })}
        style={styles.dockButton}
        testID="action-mode"
      />
      <IconButton
        size={dockSize}
        icon="headset-outline"
        label={playerT(precisionActive ? 'actions.exitPrecision' : 'actions.enterPrecision')}
        onPress={togglePrecision}
        active={precisionActive}
        disabled={!hasCue}
        style={styles.dockButton}
        testID="action-precision"
      />
      <IconButton
        size={dockSize}
        icon="options-outline"
        label={playerT('actions.quality', { quality: qualityLabel })}
        onPress={() => controller.act({ kind: 'openSheet', sheet: 'quality' })}
        style={styles.dockButton}
        testID="action-quality"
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
      justifyContent: 'space-between',
      alignSelf: 'center',
      width: '100%',
      maxWidth: 480,
      gap: PLAYER_SPACING.sm,
    },
    transportNarrow: {
      gap: PLAYER_SPACING.xs,
    },
    disabled: {
      opacity: 0.38,
    },
    loopPill: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: PLAYER_RADIUS.pill,
      borderWidth: 1.5,
      borderColor: theme.colors.textMuted,
      borderStyle: 'dashed',
      backgroundColor: 'transparent',
    },
    loopPillActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
      borderStyle: 'solid',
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
      justifyContent: 'space-evenly',
      minHeight: 56,
      paddingVertical: PLAYER_SPACING.xxs,
    },
    dockButton: {
      backgroundColor: theme.colors.controlBg,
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
