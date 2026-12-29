import { useEffect, useRef, type ElementRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';

export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const confirmRef = useRef<ElementRef<typeof Pressable> | null>(null);

  useEffect(() => {
    if (visible && confirmRef.current) focusView(confirmRef);
  }, [visible]);

  if (!visible) return null;
  const cancel = cancelLabel ?? t('common.cancel');
  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onCancel}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={busy ? undefined : onCancel}
          accessible={false}
        />
        <View
          accessibilityViewIsModal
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
            {title}
          </Text>
          {message ? (
            <Text selectable style={[styles.message, { color: theme.colors.textSecondary }]}>
              {message}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            <Pressable
              onPress={onCancel}
              disabled={busy}
              accessibilityRole={A11Y_ROLES.button}
              accessibilityLabel={cancel}
              accessibilityState={{ disabled: busy }}
              style={({ pressed }) => [
                styles.button,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  opacity: busy ? 0.5 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.buttonText, { color: theme.colors.text }]}>{cancel}</Text>
            </Pressable>
            <Pressable
              ref={confirmRef}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole={A11Y_ROLES.button}
              accessibilityLabel={confirmLabel}
              accessibilityState={{ disabled: busy, busy }}
              style={({ pressed }) => [
                styles.button,
                {
                  backgroundColor: destructive ? theme.colors.danger : theme.colors.primary,
                  borderColor: 'transparent',
                  opacity: busy ? 0.6 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.buttonText,
                  { color: destructive ? theme.colors.onDanger : theme.colors.onPrimary },
                ]}
              >
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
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
  buttons: { flexDirection: 'row', gap: 10, marginTop: 20 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonText: { fontSize: 14.5, fontWeight: FONT_WEIGHT.heavy },
});
