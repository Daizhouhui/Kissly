import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type HostInstance,
} from 'react-native';

import { tr } from '@/src/core/i18n';
import { useAppTheme } from '@/src/ui/theme';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

/** 字幕垂直位置滑杆：0 = 顶部，1 = 底部，松手时提交一次。 */
export function SubtitlePositionSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const theme = useAppTheme();
  const trackAreaRef = useRef<HostInstance | null>(null);
  const trackRectRef = useRef({ x: 0, width: 0 });
  const draggingRef = useRef(false);
  const [localValue, setLocalValue] = useState(() => clamp01(value));
  const localValueRef = useRef(localValue);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (draggingRef.current) return;
    const next = clamp01(value);
    localValueRef.current = next;
    setLocalValue(next);
  }, [value]);

  const measureTrack = useCallback(() => {
    trackAreaRef.current?.measureInWindow((x, _y, width) => {
      trackRectRef.current = { x, width };
    });
  }, []);

  const applyFromPageX = useCallback((pageX: number) => {
    const { x, width } = trackRectRef.current;
    if (!width) return;
    const ratio = Math.max(0, Math.min(1, (pageX - x) / width));
    const next = Math.round(ratio * 100) / 100;
    localValueRef.current = next;
    setLocalValue(next);
  }, []);

  // 与 FontSizeSlider 一致：触摸即抢占手势，拖动时用屏幕坐标换算，
  // 避免手指越过轨道或子视图切换时 locationX 跳变。
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          draggingRef.current = true;
          measureTrack();
          applyFromPageX(event.nativeEvent.pageX);
        },
        onPanResponderMove: (event, gestureState) => {
          if (!draggingRef.current) return;
          const pageX = gestureState.moveX || event.nativeEvent.pageX;
          applyFromPageX(pageX);
        },
        onPanResponderRelease: () => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          onChangeRef.current(localValueRef.current);
        },
        onPanResponderTerminate: () => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          onChangeRef.current(localValueRef.current);
        },
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [applyFromPageX, measureTrack]
  );

  const percent = localValue * 100;

  return (
    <View style={styles.wrap}>
      <View style={styles.labels}>
        <Text style={[styles.edge, { color: theme.colors.textSecondary }]}>
          {tr("顶部")}
        </Text>
        <Text style={[styles.percent, { color: theme.colors.primary }]}>
          {Math.round(percent)}%
        </Text>
        <Text style={[styles.edge, { color: theme.colors.textSecondary }]}>
          {tr("底部")}
        </Text>
      </View>
      <View
        style={styles.hit}
        {...panResponder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={tr("横屏字幕位置")}
        accessibilityValue={{
          min: 0,
          max: 100,
          now: Math.round(percent),
        }}
      >
        <View
          ref={trackAreaRef}
          collapsable={false}
          pointerEvents="none"
          onLayout={measureTrack}
          style={styles.trackArea}
        >
          <View
            style={[styles.rail, { backgroundColor: theme.colors.surfaceAlt }]}
          />
          <View
            style={[
              styles.fill,
              {
                width: `${percent}%`,
                backgroundColor: theme.colors.primary,
              },
            ]}
          />
          <View
            style={[
              styles.thumb,
              {
                left: `${percent}%`,
                backgroundColor: theme.colors.primary,
                borderColor: theme.colors.card,
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 2,
  },
  labels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  edge: {
    fontSize: 11,
    fontWeight: '500',
  },
  percent: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  hit: {
    height: 36,
    justifyContent: 'center',
  },
  trackArea: {
    height: 24,
    justifyContent: 'center',
  },
  rail: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 6,
    borderRadius: 3,
  },
  fill: {
    position: 'absolute',
    left: 0,
    height: 6,
    borderRadius: 3,
  },
  thumb: {
    position: 'absolute',
    top: 2,
    width: 20,
    height: 20,
    marginLeft: -10,
    borderRadius: 10,
    borderWidth: 2,
  },
});