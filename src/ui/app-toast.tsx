import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RADIUS } from '../tokens';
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

  useEffect(() => {
    const show = (next: ToastPayload) => {
      if (timer.current) clearTimeout(timer.current);
      setPayload(next);
      timer.current = setTimeout(() => {
        setPayload(null);
        timer.current = null;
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
    };
  }, []);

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
      <View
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
      </View>
    </View>
  );
}
