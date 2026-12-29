import { useEffect, useRef, type ElementRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { appAlert, useAlertRequest, type AlertButton } from './alert';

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
                <Pressable
                  key={`${button.text}-${index}`}
                  ref={(node) => {
                    buttonRefs.current[index] = node;
                  }}
                  onPress={() => void handle(button)}
                  accessibilityRole={A11Y_ROLES.button}
                  accessibilityLabel={button.text}
                  style={({ pressed }) => [
                    styles.button,
                    {
                      backgroundColor: background,
                      borderColor: cancel ? theme.colors.border : 'transparent',
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: foreground }]}>{button.text}</Text>
                </Pressable>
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
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 20,
  },
  title: { fontSize: 18, fontWeight: FONT_WEIGHT.heavy, lineHeight: 25, letterSpacing: -0.2 },
  message: { fontSize: FONT_SIZE.body, lineHeight: 21, marginTop: 8 },
  buttons: { marginTop: 20, gap: 8 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  buttonText: { fontSize: 14.5, fontWeight: FONT_WEIGHT.bold },
  hiddenLabel: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
