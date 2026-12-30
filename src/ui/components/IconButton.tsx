import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import type { TriggerRef } from '@/src/app/a11y/triggerRefs';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

export type IconButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  triggerRef?: TriggerRef;
};

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  busy = false,
  size = 22,
  color,
  style,
  triggerRef,
}: IconButtonProps) {
  const theme = useTheme();
  const inactive = disabled || busy;
  return (
    <Pressable
      ref={(node) => {
        if (triggerRef) triggerRef.current = node;
      }}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole={A11Y_ROLES.button}
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? theme.colors.primarySoft : 'transparent',
          opacity: disabled ? 0.4 : 1,
        },
        inactive ? null : pressFeedback(pressed, 0.97),
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
