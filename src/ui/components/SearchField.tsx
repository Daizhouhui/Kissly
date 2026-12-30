import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_SIZE, RADIUS, TOUCH_TARGET, space } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

export type SearchFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  onSubmit?: () => void;
  autoFocus?: boolean;
  clearLabel?: string;
};

export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  onSubmit,
  autoFocus = false,
  clearLabel,
}: SearchFieldProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: theme.colors.surface,
          borderColor: focused ? theme.colors.primary : theme.colors.border,
        },
      ]}
    >
      <Ionicons
        name="search"
        size={18}
        color={theme.colors.textTertiary}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textTertiary}
        keyboardAppearance={theme.dark ? 'dark' : 'light'}
        accessibilityRole={A11Y_ROLES.search}
        accessibilityLabel={accessibilityLabel}
        onSubmitEditing={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        style={[styles.input, { color: theme.colors.text }]}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole={A11Y_ROLES.button}
          accessibilityLabel={clearLabel ?? t('a11y.clearSearch')}
          style={({ pressed }) => [styles.clear, pressFeedback(pressed, 0.97)]}
        >
          <Ionicons name="close-circle" size={20} color={theme.colors.textTertiary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 52,
    borderRadius: RADIUS.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space(4),
  },
  input: { flex: 1, fontSize: FONT_SIZE.callout, paddingVertical: 8 },
  clear: {
    width: TOUCH_TARGET.minimum,
    height: TOUCH_TARGET.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
