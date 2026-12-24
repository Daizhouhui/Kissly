import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RADIUS } from '../tokens';
import { MOTION } from './motionSystem';
import { useAppTheme } from './theme';

export type ToastKind = 'success' | 'info' | 'error';

export type ToastOptions = {
  duration?: number;
  /** Extra distance from the bottom safe area, e.g. to clear player controls. */
  bottomOffset?: number;
};

type ToastPayload = {
  id: number;
  message: string;
  kind: ToastKind;
  duration: number;
  bottomOffset: number;
};

type Presenter = (payload: ToastPayload) => void;

let presenter: Presenter | null = null;
let pending: ToastPayload | null = null;
let nextId = 1;

const DEFAULT_DURATION: Record<ToastKind, number> = {
  success: 1000,
  info: 1500,
  error: 2500,
};

const DEFAULT_BOTTOM_OFFSET = 92;

function present(
  message: string,
  kind: ToastKind,
  options: ToastOptions = {}
) {
  const payload: ToastPayload = {
    id: nextId++,
    message,
    kind,
    duration: options.duration ?? DEFAULT_DURATION[kind],
    bottomOffset: options.bottomOffset ?? DEFAULT_BOTTOM_OFFSET,
  };
  if (presenter) presenter(payload);
  else pending = payload;
}

/**
 * Global, non-blocking feedback for success/info/error messages. Mount
 * `AppToastHost` once at the app root; call these helpers from any screen.
 */
export const toast = {
  success(message: string, options?: ToastOptions) {
    present(message, 'success', options);
  },
  info(message: string, options?: ToastOptions) {
    present(message, 'info', options);
  },
  error(message: string, options?: ToastOptions) {
    present(message, 'error', options);
  },
};

export function AppToastHost() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [payload, setPayload] = useState<ToastPayload | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 0 = 收起，1 = 完全展开；入场/退场都只动这一个值，避免多处状态打架。 */
  const reveal = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const show = (next: ToastPayload) => {
      if (timer.current) clearTimeout(timer.current);
      setPayload(next);
      reveal.setValue(0);
      Animated.timing(reveal, {
        toValue: 1,
        duration: MOTION.duration.standard,
        easing: MOTION.easing.entrance,
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(() => {
        timer.current = null;
        // 退场比入场短：用户只需要确认它消失了，不需要看清怎么消失的。
        Animated.timing(reveal, {
          toValue: 0,
          duration: MOTION.duration.exit,
          easing: MOTION.easing.exit,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setPayload(null);
        });
      }, next.duration);
    };
    presenter = show;
    // A startup effect may fire before this host mounts; don't drop it.
    if (pending) {
      const next = pending;
      pending = null;
      show(next);
    }
    return () => {
      presenter = null;
      if (timer.current) clearTimeout(timer.current);
      reveal.stopAnimation();
    };
  }, [reveal]);

  useEffect(() => {
    if (payload) AccessibilityInfo.announceForAccessibility(payload.message);
  }, [payload]);

  if (!payload) return null;

  // 三种提示统一使用同一套中性样式，不再按 success/error 使用不同背景色。
  const palette = {
    bg: theme.dark ? 'rgba(30,22,46,0.94)' : '#FFFFFF',
    border: theme.dark ? 'rgba(148,163,184,0.35)' : '#E2E8F0',
    text: theme.dark ? '#F5F2FF' : '#334155',
    accent: theme.dark ? '#C4B5FD' : '#7C5CFF',
  };
  // info 提示只显示文字，success/error 保留左侧图标。
  const icon =
    payload.kind === 'success'
      ? ('checkmark-circle' as const)
      : payload.kind === 'error'
        ? ('alert-circle' as const)
        : null;

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: insets.bottom + payload.bottomOffset,
        paddingHorizontal: 24,
        alignItems: 'center',
        zIndex: 1000,
        elevation: 12,
      }}
    >
      <Animated.View
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            maxWidth: '100%',
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: RADIUS.pill,
            backgroundColor: palette.bg,
            borderWidth: 1,
            borderColor: palette.border,
            opacity: reveal,
            transform: [
              {
                translateY: reveal.interpolate({
                  inputRange: [0, 1],
                  outputRange: [MOTION.distance.rise, 0],
                }),
              },
            ],
          },
          theme.shadow.floating,
        ]}
      >
        {icon ? <Ionicons name={icon} size={17} color={palette.accent} /> : null}
        <Text
          numberOfLines={4}
          style={{
            flexShrink: 1,
            color: palette.text,
            fontSize: 12.5,
            lineHeight: 18,
          }}
        >
          {payload.message}
        </Text>
      </Animated.View>
    </View>
  );
}
