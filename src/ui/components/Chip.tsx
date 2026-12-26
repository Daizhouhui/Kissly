import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from './pressFeedback';

export type ChipProps = {
  label: string;
  onPress: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
};

export function Chip({
  label,
  onPress,
  selected = false,
  accessibilityLabel,
  icon,
  style,
}: ChipProps) {
  const theme = useTheme();
  const foreground = selected ? theme.colors.onPrimary : theme.colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.primary : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
        },
        pressFeedback(pressed),
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={foreground} /> : null}
      <Text numberOfLines={1} style={[styles.label, { color: foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 220,
  },
  label: { fontSize: 13, fontWeight: '700' },
});
