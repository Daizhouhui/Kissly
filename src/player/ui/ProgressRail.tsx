import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { selectSeekDisplayTime } from '../state/selectors';
import { formatSleepRemaining } from '../state/sleep';
import { formatTime } from './format';
import { useBuffer, usePlaybackClock, usePlayerSelector, usePlayerT } from './hooks';
import { PLAYER_FONT_SIZE, PLAYER_SPACING, RAIL_HEIGHT, TYPE, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function ProgressRail(props: { controller: PlayerController; compact?: boolean }) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  const compact = props.compact === true;
  usePlayerT();
  const timeSec = usePlaybackClock(controller);
  const buffer = useBuffer(controller);
  const seek = usePlayerSelector(controller, (state) => state.seek);
  const pendingTarget = usePlayerSelector(controller, (state) => state.pendingSeekTarget);
  const adPlaying = usePlayerSelector(controller, (state) => state.adPlaying);
  const sleepDeadline = usePlayerSelector(controller, (state) => state.sleepTimer.deadlineAt);
  const [dragTarget, setDragTarget] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const widthRef = useRef(0);
  const durationRef = useRef(0);
  const dragRef = useRef<number | null>(null);
  const duration = buffer.duration;
  durationRef.current = duration;

  useEffect(() => {
    if (seek === 'idle' && pendingTarget === null) {
      dragRef.current = null;
      setDragTarget(null);
    }
  }, [seek, pendingTarget]);

  useEffect(() => {
    if (sleepDeadline == null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sleepDeadline]);

  const targetFromX = (x: number): number => {
    const width = widthRef.current;
    const total = durationRef.current;
    if (width <= 0 || total <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, x / width));
    return Math.round(ratio * total * 10) / 10;
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => durationRef.current > 0,
        onMoveShouldSetPanResponder: () => durationRef.current > 0,
        onPanResponderGrant: (event) => {
          const target = targetFromX(event.nativeEvent.locationX);
          dragRef.current = target;
          setDragTarget(target);
          controller.act({ kind: 'seekPreview', target });
        },
        onPanResponderMove: (event) => {
          const target = targetFromX(event.nativeEvent.locationX);
          dragRef.current = target;
          setDragTarget(target);
        },
        onPanResponderRelease: () => {
          const target = dragRef.current;
          if (target != null) controller.act({ kind: 'seekCommit', target });
        },
        onPanResponderTerminate: () => {
          dragRef.current = null;
          setDragTarget(null);
          controller.act({ kind: 'seekCancel' });
        },
      }),
    [controller],
  );

  const displayTime = selectSeekDisplayTime(seek, pendingTarget, timeSec);
  const shownTime = dragTarget ?? displayTime;
  const ratio = duration > 0 ? Math.max(0, Math.min(1, shownTime / duration)) : 0;
  const bufferedRatio = duration > 0 ? Math.max(0, Math.min(1, buffer.bufferedEnd / duration)) : 0;
  const sleepRemaining = sleepDeadline != null ? formatSleepRemaining(sleepDeadline - now) : null;
  const dragging = dragTarget !== null;

  return (
    <View style={[styles.container, compact && styles.containerCompact]} testID="progress-rail">
      <View style={styles.timeRow}>
        <Text
          style={[styles.timeText, dragging && styles.timeTextActive]}
          maxFontSizeMultiplier={1.3}
        >
          {adPlaying ? playerT('video.ad') : formatTime(shownTime)}
        </Text>
        {sleepRemaining ? (
          <View style={styles.sleepChip} testID="sleep-remaining">
            <Ionicons
              accessibilityElementsHidden
              name="moon"
              size={11}
              color={theme.colors.primary}
            />
            <Text style={styles.sleepText} maxFontSizeMultiplier={1.3}>
              {playerT('more.sleepRemaining', { time: sleepRemaining })}
            </Text>
          </View>
        ) : null}
        <Text style={styles.timeText} maxFontSizeMultiplier={1.3}>
          {adPlaying ? '' : formatTime(duration)}
        </Text>
      </View>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={playerT('progress.seek')}
        accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(shownTime) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (duration <= 0) return;
          const delta = event.nativeEvent.actionName === 'increment' ? 5 : -5;
          const target = Math.max(0, Math.min(duration, shownTime + delta));
          controller.act({ kind: 'seekCommit', target });
        }}
        style={styles.trackHit}
        onLayout={(event) => {
          widthRef.current = event.nativeEvent.layout.width;
          setTrackWidth(event.nativeEvent.layout.width);
        }}
        {...responder.panHandlers}
      >
        <View style={styles.track}>
          <View style={[styles.buffered, { width: `${bufferedRatio * 100}%` }]} />
          <View style={[styles.played, { width: `${ratio * 100}%` }]} />
        </View>
        <View
          accessibilityElementsHidden
          pointerEvents="none"
          style={[
            styles.knob,
            dragging && styles.knobActive,
            { left: Math.max(0, Math.min(trackWidth - 14, ratio * trackWidth - 7)) },
          ]}
        />
      </View>
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: PLAYER_SPACING.lg,
      paddingTop: PLAYER_SPACING.xs,
      paddingBottom: PLAYER_SPACING.xxs,
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
    },
    containerCompact: {
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingTop: PLAYER_SPACING.xxs,
    },
    timeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: PLAYER_SPACING.xxs,
      minHeight: 18,
    },
    timeText: {
      ...TYPE.caption,
      color: theme.colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    timeTextActive: {
      color: theme.colors.primary,
    },
    sleepChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: theme.colors.accentSoft,
    },
    sleepText: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    trackHit: {
      height: RAIL_HEIGHT,
      justifyContent: 'center',
    },
    track: {
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.border,
      overflow: 'hidden',
    },
    buffered: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      backgroundColor: theme.colors.textMuted,
      opacity: 0.4,
    },
    played: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      backgroundColor: theme.colors.primary,
    },
    knob: {
      position: 'absolute',
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: theme.colors.text,
      boxShadow: theme.shadow.knob,
    },
    knobActive: {
      transform: [{ scale: 1.25 }],
      backgroundColor: theme.colors.primary,
    },
  });
