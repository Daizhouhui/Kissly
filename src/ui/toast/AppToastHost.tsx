import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { announce } from '@/src/app/a11y/liveRegion';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { toast, useToastMessage } from './toast';

export function AppToastHost() {
  const message = useToastMessage();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const messageId = message?.id ?? null;

  useEffect(() => {
    if (messageId === null) return;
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
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: theme.motion.enter,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [messageId, reducedMotion, opacity, translateY, theme.motion.enter]);

  useEffect(() => {
    if (message) announce(message.message);
  }, [messageId, message]);

  if (!message) return null;
  const tone =
    message.kind === 'error'
      ? theme.colors.danger
      : message.kind === 'success'
        ? theme.colors.success
        : theme.colors.primary;
  const icon =
    message.kind === 'error'
      ? 'alert-circle'
      : message.kind === 'success'
        ? 'checkmark-circle'
        : 'information-circle';
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: 84 + insets.bottom }]}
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
            transform: [{ translateY }],
          },
        ]}
      >
        <Pressable
          onPress={() => toast.dismiss()}
          accessibilityRole={A11Y_ROLES.button}
          accessibilityLabel={`${message.message}，${t('a11y.dismiss')}`}
          style={({ pressed }) => [styles.inner, { opacity: pressed ? 0.75 : 1 }]}
        >
          <Ionicons name={icon} size={20} color={tone} />
          <Text style={[styles.text, { color: theme.colors.text }]} numberOfLines={3}>
            {message.message}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 30,
  },
  toast: {
    maxWidth: 520,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  text: { flexShrink: 1, fontSize: 13.5, fontWeight: FONT_WEIGHT.semibold, lineHeight: 19 },
});
