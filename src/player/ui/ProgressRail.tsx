import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useReducedMotion } from '../../app/a11y/useReducedMotion';
import { selectionHaptic } from '../../app/platform/haptics';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { selectSeekDisplayTime } from '../state/selectors';
import { formatSleepRemaining } from '../state/sleep';
import { formatTime } from './format';
import { useBuffer, usePlaybackClock, usePlayerSelector, usePlayerT } from './hooks';
import {
  PLAYER_FONT_SIZE,
  PLAYER_SPACING,
  RAIL_HIT_HEIGHT,
  TIMERS,
  TYPE,
  type PlayerTheme,
} from './theme';
import { usePlayerStyles } from './themeContext';

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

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

  const reducedMotion = useReducedMotion();
  const [dragging, setDragging] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const widthRef = useRef(0);
  const durationRef = useRef(0);
  const dragTargetRef = useRef<number | null>(null);
  const previewLastSentRef = useRef<{ at: number; target: number } | null>(null);
  const committedRef = useRef(false);
  const duration = buffer.duration;
  durationRef.current = duration;

  // 拖动预览在 UI 线程的 shared value；RN 状态只在手势生命周期节点更新，不在移动帧 setState。
  const isDragging = useSharedValue(0);
  const dragRatio = useSharedValue(0);

  useEffect(() => {
    if (seek === 'idle' && pendingTarget === null) {
      dragTargetRef.current = null;
      setDragging(false);
      isDragging.set(0);
    }
  }, [seek, pendingTarget, isDragging]);

  useEffect(() => {
    if (sleepDeadline == null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TIMERS.sleepChip);
    return () => clearInterval(timer);
  }, [sleepDeadline]);

  const targetFromX = (x: number): number => {
    const width = widthRef.current;
    const total = durationRef.current;
    if (width <= 0 || total <= 0) return 0;
    const ratio = clamp01(x / width);
    return Math.round(ratio * total * 10) / 10;
  };

  const panGesture = Gesture.Pan()
    .enabled(duration > 0)
    // 手势回调内调 controller.act / setState / 选择触觉等 JS 函数，必须走 JS 线程，避免 Worklets 跨线程同步调用崩溃。
    .runOnJS(true)
    .onBegin((event) => {
      const target = targetFromX(event.x);
      dragTargetRef.current = target;
      previewLastSentRef.current = { at: Date.now() - 16, target };
      committedRef.current = false;
      isDragging.set(1);
      dragRatio.set(clamp01(target / duration));
      setDragging(true);
      controller.act({ kind: 'seekPreview', target });
    })
    .onUpdate((event) => {
      const target = targetFromX(event.x);
      dragTargetRef.current = target;
      dragRatio.set(clamp01(target / duration));
      const now = Date.now();
      const previous = previewLastSentRef.current;
      if (!previous || (now - previous.at >= 16 && Math.abs(previous.target - target) >= 0.1)) {
        previewLastSentRef.current = { at: now, target };
        controller.act({ kind: 'seekPreview', target });
      }
    })
    .onEnd(() => {
      const target = dragTargetRef.current;
      dragTargetRef.current = null;
      previewLastSentRef.current = null;
      committedRef.current = true;
      setDragging(false);
      isDragging.set(0);
      if (target != null) {
        selectionHaptic();
        controller.act({ kind: 'seekCommit', target });
      }
    })
    .onFinalize(() => {
      if (committedRef.current) return;
      dragTargetRef.current = null;
      previewLastSentRef.current = null;
      setDragging(false);
      isDragging.set(0);
      controller.act({ kind: 'seekCancel' });
    });

  const displayTime = selectSeekDisplayTime(seek, pendingTarget, timeSec);
  const idleRatio = duration > 0 ? clamp01(displayTime / duration) : 0;
  const bufferedRatio = duration > 0 ? clamp01(buffer.bufferedEnd / duration) : 0;
  const sleepRemaining = sleepDeadline != null ? formatSleepRemaining(sleepDeadline - now) : null;

  const playedStyle = useAnimatedStyle(() => ({
    width: `${(isDragging.value === 1 ? dragRatio.value : idleRatio) * 100}%`,
  }));
  const knobStyle = useAnimatedStyle(() => {
    const ratio = isDragging.value === 1 ? dragRatio.value : idleRatio;
    return { left: Math.max(0, Math.min(trackWidth - 14, ratio * trackWidth - 7)) };
  });

  return (
    <View style={[styles.container, compact && styles.containerCompact]} testID="progress-rail">
      <GestureDetector gesture={panGesture}>
        <View
          accessibilityRole="adjustable"
          accessibilityLabel={playerT('progress.seek')}
          accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(displayTime) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => {
            if (duration <= 0) return;
            const delta = event.nativeEvent.actionName === 'increment' ? 5 : -5;
            const target = Math.max(0, Math.min(duration, displayTime + delta));
            controller.act({ kind: 'seekCommit', target });
          }}
          style={styles.trackHit}
          onLayout={(event) => {
            widthRef.current = event.nativeEvent.layout.width;
            setTrackWidth(event.nativeEvent.layout.width);
          }}
        >
          <View style={styles.track}>
            <View style={[styles.buffered, { width: `${bufferedRatio * 100}%` }]} />
            <Animated.View style={[styles.played, playedStyle]} />
          </View>
          <Animated.View
            accessibilityElementsHidden
            pointerEvents="none"
            style={[
              styles.knob,
              dragging && styles.knobActive,
              !reducedMotion && dragging && styles.knobScale,
              knobStyle,
            ]}
          />
        </View>
      </GestureDetector>
      <View style={styles.timeRow}>
        <Text
          style={[styles.timeText, dragging && styles.timeTextActive]}
          maxFontSizeMultiplier={1.3}
        >
          {adPlaying ? playerT('video.ad') : formatTime(displayTime)}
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
      marginTop: PLAYER_SPACING.xxs,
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
      height: RAIL_HIT_HEIGHT,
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
      backgroundColor: theme.colors.primary,
    },
    knobScale: {
      transform: [{ scale: 1.25 }],
    },
  });
