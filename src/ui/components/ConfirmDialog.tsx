import { useEffect, useRef, type ElementRef, type RefObject } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, FONT_WEIGHT, RADIUS, space } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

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
  /** 关闭后焦点回落的触发元素 ref（可选，无障碍用）。 */
  returnFocusRef?: RefObject<unknown>;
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
  returnFocusRef,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const confirmRef = useRef<ElementRef<typeof Pressable> | null>(null);
  const wasVisible = useRef(false);

  useEffect(() => {
    if (visible) {
      wasVisible.current = true;
      if (confirmRef.current) focusView(confirmRef);
    } else if (wasVisible.current) {
      wasVisible.current = false;
      if (returnFocusRef) focusView(returnFocusRef);
    }
  }, [visible, returnFocusRef]);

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
                  opacity: busy ? 0.5 : 1,
                },
                busy ? null : pressFeedback(pressed, 0.97),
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
                  opacity: busy ? 0.6 : 1,
                },
                busy ? null : pressFeedback(pressed, 0.97),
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
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space(6) },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: space(5),
  },
  title: { fontSize: 18, fontWeight: FONT_WEIGHT.heavy, lineHeight: 25, letterSpacing: -0.2 },
  message: { fontSize: FONT_SIZE.body, lineHeight: 21, marginTop: 8 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 20 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADIUS.control,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonText: { fontSize: 14.5, fontWeight: FONT_WEIGHT.heavy },
});
