import { useEffect, useRef, type ElementRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, RADIUS, SPACING, TOUCH_TARGET, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useTheme, type AppTheme } from '@/src/ui/theme/useTheme';
import { appAlert, useAlertRequest, type AlertButton } from './alert';

type AlertButtonPressableProps = {
  background: string;
  borderColor: string;
  foreground: string;
  label: string;
  onPress: () => void;
  theme: AppTheme;
  buttonRef: (node: ElementRef<typeof Pressable> | null) => void;
};

function AlertButtonPressable({
  background,
  borderColor,
  foreground,
  label,
  onPress,
  theme,
  buttonRef,
}: AlertButtonPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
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
  return (
    <Animated.View style={[styles.buttonWrapper, { transform: [{ scale }] }]}>
      <Pressable
        ref={buttonRef}
        onPress={onPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        accessibilityRole={A11Y_ROLES.button}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: background,
            borderColor,
            opacity: pressed ? 0.9 : 1,
          },
        ]}
      >
        <Text style={[styles.buttonText, { color: foreground }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function AppAlertHost() {
  const request = useAlertRequest();
  const theme = useTheme();
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const buttonRefs = useRef<Array<ElementRef<typeof Pressable> | null>>([]);

  useEffect(() => {
    const node = buttonRefs.current[0];
    if (request && node) focusView({ current: node });
  }, [request]);

  if (!request) return null;

  const handle = async (button: AlertButton) => {
    appAlert.hide();
    if (button.onPress) await button.onPress();
  };

  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={() => appAlert.hide()}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <View
          accessibilityViewIsModal
          accessibilityLiveRegion="assertive"
          accessibilityRole={A11Y_ROLES.alert}
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.cardElevated,
              borderColor: theme.colors.border,
              boxShadow: theme.shadows.floating,
            },
          ]}
        >
          <Text
            accessibilityRole={A11Y_ROLES.header}
            style={[styles.title, { color: theme.colors.text }]}
          >
            {request.title}
          </Text>
          {request.message ? (
            <Text selectable style={[styles.message, { color: theme.colors.textSecondary }]}>
              {request.message}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {request.buttons.map((button, index) => {
              const destructive = button.style === 'destructive';
              const cancel = button.style === 'cancel';
              const background = destructive
                ? theme.colors.danger
                : cancel
                  ? theme.colors.surface
                  : theme.colors.primary;
              const foreground = destructive
                ? theme.colors.onDanger
                : cancel
                  ? theme.colors.text
                  : theme.colors.onPrimary;
              return (
                <AlertButtonPressable
                  key={`${button.text}-${index}`}
                  background={background}
                  borderColor={cancel ? theme.colors.border : 'transparent'}
                  foreground={foreground}
                  label={button.text}
                  onPress={() => void handle(button)}
                  theme={theme}
                  buttonRef={(node) => {
                    buttonRefs.current[index] = node;
                  }}
                />
              );
            })}
          </View>
          <Text style={styles.hiddenLabel}>{t('a11y.alertLiveRegion')}</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xxl },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADIUS.modal,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: SPACING.lg,
  },
  title: { ...TYPE_SCALE.alertTitle },
  message: { fontSize: FONT_SIZE.body, lineHeight: 20, marginTop: SPACING.xs },
  buttons: { marginTop: SPACING.lg, gap: SPACING.xs },
  buttonWrapper: { flex: 1 },
  button: {
    flex: 1,
    minHeight: TOUCH_TARGET.comfortable,
    borderRadius: RADIUS.control,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  buttonText: { ...TYPE_SCALE.alertButton },
  hiddenLabel: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
