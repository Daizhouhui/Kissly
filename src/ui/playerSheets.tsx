import { Ionicons } from '@expo/vector-icons';
import { forwardRef, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Text, View, type HostInstance } from 'react-native';

import { AppPressable, AppPressableProps } from '@/src/ui/app-pressable';
import { useSwitchKnob } from '@/src/ui/motion';
import { MOTION } from '@/src/ui/motionSystem';
import { styles } from '@/src/ui/playerStyles';
import { useAppTheme } from '@/src/ui/theme';
import { useAppStore } from '@/src/core/store';

const PlayerPressable = forwardRef<any, AppPressableProps>((props, ref) => (
  <AppPressable {...props} pressableRef={ref} tone={props.tone ?? 'surface'} />
));
PlayerPressable.displayName = 'PlayerPressable';
const Pressable = PlayerPressable;

export function FontSizeSlider({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const theme = useAppTheme();
  const [active, setActive] = useState(false);
  // 拖动过程只更新本地 draftValue（拇指/轨道即时跟手），不写 store、不落盘；
  // 松手/终止时一次性提交 onChange，彻底避免防抖定时器晚到覆盖外部预设按钮点击的竞态。
  const [draftValue, setDraftValue] = useState(value);
  const draftValueRef = useRef(value);
  const draggingRef = useRef(false);
  const commitPendingRef = useRef<(() => void) | null>(null);
  const trackAreaRef = useRef<HostInstance | null>(null);
  const trackRectRef = useRef({ x: 0, width: 0 });
  const grow = useRef(new Animated.Value(0)).current;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!draggingRef.current) {
      draftValueRef.current = value;
      setDraftValue(value);
    }
  }, [value]);

  const commitDraft = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const next = draftValueRef.current;
    if (next !== valueRef.current) {
      onChangeRef.current(next);
    }
  }, []);
  commitPendingRef.current = commitDraft;

  // 若弹层在手指未松开时被外部卸载，兜底提交最后一次拖动值。
  useEffect(() => {
    return () => {
      commitPendingRef.current?.();
    };
  }, []);
  const measureTrack = useCallback(() => {
    trackAreaRef.current?.measureInWindow((x, _y, width) => {
      trackRectRef.current = { x, width };
    });
  }, []);

  useEffect(() => {
    const animation = Animated.timing(grow, {
      toValue: active ? 1 : 0,
      duration: active ? MOTION.duration.standard : MOTION.duration.exit,
      easing: MOTION.easing.entrance,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [active, grow]);

  const applyFromPageX = useCallback(
    (pageX: number) => {
      const { x, width } = trackRectRef.current;
      if (!width) return;
      const ratio = Math.max(0, Math.min(1, (pageX - x) / width));
      const next = Math.min(max, Math.max(min, Math.round(min + ratio * (max - min))));
      draftValueRef.current = next;
      setDraftValue(next);
    },
    [max, min]
  );

  // Claim the whole expanded hit box on touch-down. Once claimed, the parent
  // sheet's ScrollView is not allowed to steal the gesture, so dragging keeps
  // working even after the finger leaves the visual track.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          draggingRef.current = true;
          setActive(true);
          measureTrack();
          applyFromPageX(event.nativeEvent.pageX);
        },
        onPanResponderMove: (event, gestureState) => {
          // Use screen coordinates, not locationX. locationX is relative to the
          // child that receives the touch and can reset while the finger crosses
          // the track/thumb, which made the value jump to unrelated sizes.
          const pageX = gestureState.moveX || event.nativeEvent.pageX;
          applyFromPageX(pageX);
        },
        onPanResponderRelease: () => {
          commitDraft();
          setActive(false);
        },
        onPanResponderTerminate: () => {
          commitDraft();
          setActive(false);
        },
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [applyFromPageX, commitDraft, measureTrack]
  );

  const ratio =
    max > min ? Math.max(0, Math.min(1, (draftValue - min) / (max - min))) : 0;
  const percent = ratio * 100;
  const trackScaleY = grow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 14 / 10],
  });
  const thumbScale = grow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.25],
  });

  return (
    <View style={styles.fontSizeSliderHit} {...panResponder.panHandlers}>
      <View
        ref={trackAreaRef}
        collapsable={false}
        pointerEvents="none"
        style={styles.fontSizeSliderTrackArea}
        onLayout={() => measureTrack()}
      >
        <Animated.View
          style={[
            styles.fontSizeSliderTrack,
            {
              height: 10,
              backgroundColor: theme.colors.surfaceAlt,
              transform: [{ scaleY: trackScaleY }],
            },
          ]}
        >
          <Animated.View
            style={[
              styles.fontSizeSliderFill,
              {
                height: '100%',
                width: `${percent}%` as any,
                backgroundColor: theme.colors.primary,
              },
            ]}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.fontSizeSliderThumb,
            {
              width: 24,
              height: 24,
              borderRadius: 12,
              left: `${percent}%` as any,
              marginLeft: -12,
              top: 4,
              backgroundColor: theme.colors.primary,
              borderColor: theme.colors.surface,
              transform: [{ scale: thumbScale }],
            },
          ]}
        />
      </View>
    </View>
  );
}
export function SheetRow({
  icon,
  title,
  subtitle,
  value,
  right,
  onPress,
  disabled,
  hideChevron,
  keepSubtitle,
}: {
  icon: any;
  title: string;
  subtitle?: string;
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  hideChevron?: boolean;
  keepSubtitle?: boolean;
}) {
  const theme = useAppTheme();
  const showExplainerCopy = useAppStore(
    (state) => state.settings.showExplainerCopy === true
  );
  const content = (
    <View
      style={[
        styles.sheetRow,
        { borderBottomColor: theme.colors.border },
        disabled && { opacity: 0.38 },
      ]}
    >
      <View style={[styles.sheetIcon, { backgroundColor: theme.colors.primarySoft }]}>
        <Ionicons name={icon} size={18} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.sheetRowTitle, { color: theme.colors.text }]}>{title}</Text>
        {subtitle && (showExplainerCopy || keepSubtitle) ? (
          <Text style={[styles.sheetRowSubtitle, { color: theme.colors.textTertiary }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.sheetRowValue, { color: theme.colors.textSecondary }]}>{value}</Text>
      ) : null}
      {right}
      {onPress && !disabled && !hideChevron ? (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={theme.colors.textTertiary}
          style={{ marginLeft: 6 }}
        />
      ) : null}
    </View>
  );
  if (!onPress || disabled) return content;
  return <Pressable onPress={onPress}>{content}</Pressable>;
}

export function SheetCheck({ size, color }: { size: number; color: string }) {
  const progress = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    Animated.spring(progress, {
      toValue: 1,
      damping: 12,
      stiffness: 300,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  }, [progress]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        opacity: progress.interpolate({ inputRange: [0.45, 1], outputRange: [0, 1] }),
        transform: [
          { scale: progress.interpolate({ inputRange: [0.45, 1], outputRange: [0.6, 1] }) },
        ],
      }}
    >
      <Ionicons name="checkmark" size={size} color={color} />
    </Animated.View>
  );
}

export function SwitchPill({ value, onPress }: { value: boolean; onPress: () => void }) {
  const theme = useAppTheme();
  const knob = useSwitchKnob(value);
  return (
    <Pressable
      onPress={onPress}
      feedback="ripple"
      tone={value ? 'onColor' : 'surface'}
      style={[
        styles.switchPill,
        { backgroundColor: value ? theme.colors.primary : theme.colors.surfaceAlt },
      ]}
    >
      <Animated.View
        style={[
          styles.switchKnob,
          {
            transform: [
              {
                translateX: knob.interpolate({ inputRange: [0, 1], outputRange: [0, 19] }),
              },
            ],
          },
        ]}
      />
    </Pressable>
  );
}
