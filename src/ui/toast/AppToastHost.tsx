import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { useI18n } from '@/src/app/i18n/useI18n';
import {
  FONT_WEIGHT,
  RADIUS,
  SPACING,
  TOUCH_TARGET,
  TYPE_SCALE,
  Z_INDEX,
} from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { toast as toastStore, useToastMessage, type ToastMessage } from './toast';

/** Toast 距底部偏移：底部 Tab 栏高度 + 间距。 */
const TOAST_BOTTOM_OFFSET = 84;

export function AppToastHost() {
  const message = useToastMessage();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const leavingAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const [toastMessage, setToastMessage] = useState<ToastMessage | null>(message);
  const messageId = message?.id ?? null;

  // 入场：新消息到达时淡入 + 轻微上移；退场进行中被新消息中断。
  useEffect(() => {
    if (messageId === null) return;
    leavingAnimation.current?.stop();
    setToastMessage(message);
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    opacity.setValue(0);
    translateY.setValue(8);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: theme.motion.enter,
        easing: theme.motion.easingEnter,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: theme.motion.enter,
        easing: theme.motion.easingEnter,
        useNativeDriver: true,
      }),
    ]).start();
  }, [
    messageId,
    reducedMotion,
    opacity,
    translateY,
    message,
    theme.motion.enter,
    theme.motion.easingEnter,
  ]);

  // 退场：dismiss / 超时前，先跑一段短于入场的离场动画再卸载。
  useEffect(() => {
    if (message || !toastMessage) return;
    if (reducedMotion) {
      setToastMessage(null);
      return;
    }
    const exitDuration = Math.round(theme.motion.enter * 0.7);
    const exit = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: exitDuration,
        easing: theme.motion.easingEnter,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 8,
        duration: exitDuration,
        easing: theme.motion.easingEnter,
        useNativeDriver: true,
      }),
    ]);
    leavingAnimation.current = exit;
    exit.start(({ finished }) => {
      if (finished) setToastMessage(null);
    });
    return () => exit.stop();
  }, [
    message,
    messageId,
    toastMessage,
    reducedMotion,
    opacity,
    translateY,
    theme.motion.enter,
    theme.motion.easingEnter,
  ]);

  const pressIn = () => {
    Animated.timing(scale, {
      toValue: 0.97,
      duration: theme.motion.press,
      easing: theme.motion.easingPress,
      useNativeDriver: true,
    }).start();
  };
  const pressOut = () => {
    Animated.timing(scale, {
      toValue: 1,
      duration: theme.motion.press,
      easing: theme.motion.easingPress,
      useNativeDriver: true,
    }).start();
  };

  if (!toastMessage) return null;
  const tone =
    toastMessage.kind === 'error'
      ? theme.colors.danger
      : toastMessage.kind === 'success'
        ? theme.colors.success
        : theme.colors.primary;
  const icon =
    toastMessage.kind === 'error'
      ? 'alert-circle'
      : toastMessage.kind === 'success'
        ? 'checkmark-circle'
        : 'information-circle';
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: TOAST_BOTTOM_OFFSET + insets.bottom }]}
      accessibilityLiveRegion="polite"
      accessibilityRole={A11Y_ROLES.alert}
    >
      <Animated.View
        style={[
          styles.toast,
          {
            backgroundColor: theme.colors.cardElevated,
            borderColor: theme.colors.border,
            boxShadow: theme.shadows.floating,
            opacity,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        <Pressable
          onPress={() => toastStore.dismiss()}
          onPressIn={pressIn}
          onPressOut={pressOut}
          accessibilityRole={A11Y_ROLES.button}
          accessibilityLabel={`${toastMessage.message}，${t('a11y.dismiss')}`}
          style={({ pressed }) => [styles.inner, { opacity: pressed ? 0.9 : 1 }]}
        >
          <Ionicons name={icon} size={20} color={tone} />
          <Text style={[styles.text, { color: theme.colors.text }]} numberOfLines={3}>
            {toastMessage.message}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    alignItems: 'center',
    zIndex: Z_INDEX.toast,
  },
  toast: {
    maxWidth: 520,
    borderRadius: RADIUS.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    minHeight: TOUCH_TARGET.comfortable,
  },
  text: { flexShrink: 1, ...TYPE_SCALE.rowDescription, fontWeight: FONT_WEIGHT.semibold },
});
