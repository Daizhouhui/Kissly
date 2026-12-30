import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import type { TriggerRef } from '@/src/app/a11y/triggerRefs';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';

export type AppButtonTone = 'primary' | 'secondary' | 'danger' | 'ghost';

export type AppButtonProps = {
  label: string;
  onPress: () => void;
  tone?: AppButtonTone;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  triggerRef?: TriggerRef;
};

export function AppButton({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  busy = false,
  accessibilityLabel,
  style,
  compact = false,
  triggerRef,
}: AppButtonProps) {
  const theme = useTheme();
  const background =
    tone === 'primary'
      ? theme.colors.primary
      : tone === 'danger'
        ? theme.colors.danger
        : tone === 'secondary'
          ? theme.colors.surface
          : 'transparent';
  const foreground =
    tone === 'primary'
      ? theme.colors.onPrimary
      : tone === 'danger'
        ? theme.colors.onDanger
        : tone === 'secondary'
          ? theme.colors.text
          : theme.colors.primary;
  const border = tone === 'secondary' ? theme.colors.border : 'transparent';
  const inactive = disabled || busy;
  return (
    <Pressable
      ref={(node) => {
        if (triggerRef) triggerRef.current = node;
      }}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole={A11Y_ROLES.button}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        {
          backgroundColor: background,
          borderColor: border,
          opacity: disabled ? 0.45 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !inactive ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={foreground} /> : null}
      <Text style={[styles.label, compact && styles.compactLabel, { color: foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  compact: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999 },
  label: { fontSize: 14.5, fontWeight: FONT_WEIGHT.heavy },
  compactLabel: { fontSize: 13 },
});
