import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';

import { tr } from '@/src/core/i18n';
import { CONTINUOUS_CORNER, RADIUS } from '@/src/tokens';
import { AppPressable } from '@/src/ui/app-pressable';
import { useAppTheme } from '@/src/ui/theme';

const TRACK_HEIGHT = 150;
const TRACK_PADDING = 9;
const TRACK_INNER = TRACK_HEIGHT - TRACK_PADDING * 2;
const THUMB_SIZE = 18;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

type Props = {
  /** 0 = 顶部，1 = 底部 */
  value: number;
  topInset: number;
  rightInset: number;
  screenHeight: number;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  onClose: () => void;
};

/**
 * 横屏字幕位置浮层：右侧垂直滑杆，拖动时通过 onChange 实时驱动字幕位置，
 * 松手后通过 onCommit 持久化，并支持一键恢复默认（底部）。
 */
export function LandscapeSubtitlePositionControl({
  value,
  topInset,
  rightInset,
  screenHeight,
  onChange,
  onCommit,
  onClose,
}: Props) {
  const theme = useAppTheme();
  const [localValue, setLocalValue] = useState(() => clamp01(value));
  const localValueRef = useRef(clamp01(value));
  const draggingRef = useRef(false);
  const startRef = useRef({ pageY: 0, value: clamp01(value) });
  const intro = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(intro, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [intro]);

  useEffect(() => {
    if (draggingRef.current) return;
    const next = clamp01(value);
    localValueRef.current = next;
    setLocalValue(next);
  }, [value]);

  const applyValue = (nextRaw: number) => {
    const next = clamp01(nextRaw);
    localValueRef.current = next;
    setLocalValue(next);
    onChange(next);
  };

  const handleGrant = (event: GestureResponderEvent) => {
    draggingRef.current = true;
    const locationY = Number(event.nativeEvent.locationY);
    const next = clamp01((locationY - TRACK_PADDING) / TRACK_INNER);
    startRef.current = {
      pageY: Number(event.nativeEvent.pageY),
      value: next,
    };
    applyValue(next);
  };

  const handleMove = (event: GestureResponderEvent) => {
    if (!draggingRef.current) return;
    const delta =
      (Number(event.nativeEvent.pageY) - startRef.current.pageY) / TRACK_INNER;
    applyValue(startRef.current.value + delta);
  };

  const handleRelease = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    onCommit(localValueRef.current);
  };

  const handleReset = () => {
    applyValue(1);
    onCommit(1);
  };

  const panelTop = Math.max(topInset + 54, Math.round((screenHeight - 252) / 2));

  return (
    <Animated.View
      style={[
        styles.panel,
        {
          top: panelTop,
          right: Math.max(10, rightInset + 10),
          opacity: intro,
          transform: [
            {
              translateY: intro.interpolate({
                inputRange: [0, 1],
                outputRange: [12, 0],
              }),
            },
          ],
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.percent}>{Math.round(localValue * 100)}%</Text>
        <AppPressable
          onPress={onClose}
          hitSlop={10}
          feedback="ripple"
          tone="onColor"
          radius={RADIUS.pill}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={tr("关闭")}
        >
          <Ionicons name="close" size={15} color="#FFFFFF" />
        </AppPressable>
      </View>

      <Text style={styles.edgeLabel}>{tr("顶部")}</Text>
      <View
        style={styles.trackTouch}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        onResponderRelease={handleRelease}
        onResponderTerminate={handleRelease}
        onResponderTerminationRequest={() => false}
      >
        <View style={styles.rail} />
        <View
          style={[
            styles.fill,
            {
              height: localValue * TRACK_INNER,
              backgroundColor: theme.colors.primary,
            },
          ]}
        />
        <View
          style={[
            styles.thumb,
            {
              top: localValue * TRACK_INNER,
              backgroundColor: theme.colors.primary,
            },
          ]}
        />
      </View>
      <Text style={styles.edgeLabel}>{tr("底部")}</Text>

      <AppPressable
        onPress={handleReset}
        hitSlop={8}
        feedback="ripple"
        tone="onColor"
        radius={RADIUS.pill}
        style={styles.resetButton}
        accessibilityRole="button"
        accessibilityLabel={tr("恢复默认")}
      >
        <Ionicons name="refresh-outline" size={14} color="#FFFFFF" />
        <Text style={styles.resetText}>{tr("默认")}</Text>
      </AppPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    width: 70,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 10,
    borderRadius: RADIUS.control,
    backgroundColor: 'rgba(16,13,24,0.84)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    zIndex: 30,
    elevation: 24,
    ...CONTINUOUS_CORNER,
  },
  header: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  percent: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
    marginLeft: 2,
  },
  iconButton: {
    width: 22,
    height: 22,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  edgeLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 9.5,
    fontWeight: '700',
    marginVertical: 3,
  },
  trackTouch: {
    width: 40,
    height: TRACK_HEIGHT,
    alignItems: 'center',
    position: 'relative',
  },
  rail: {
    position: 'absolute',
    top: TRACK_PADDING,
    bottom: TRACK_PADDING,
    width: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  fill: {
    position: 'absolute',
    top: TRACK_PADDING,
    width: 4,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    left: (40 - THUMB_SIZE) / 2,
  },
  resetButton: {
    marginTop: 6,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  resetText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
});