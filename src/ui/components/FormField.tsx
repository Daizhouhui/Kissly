import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { RADIUS, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';

export type FormFieldProps = Omit<TextInputProps, 'style'> & {
  /** 字段标签：12.5/700 次文字色；错误态转 danger */
  label?: string;
  /** 错误文案：替换 hint 展示，danger 色 + 边框描红 */
  error?: string;
  /** 辅助说明文案 */
  hint?: string;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

/**
 * 共享表单输入（Trancy 设置子页）：label 12.5/700 + 输入框 minHeight 48 / r13 /
 * surface 底 + 聚焦 primary 边 / 错误 danger 边 + error / hint token。
 * 直接透传 TextInputProps，不引入新依赖。
 */
export function FormField({
  label,
  error,
  hint,
  containerStyle,
  inputStyle,
  editable = true,
  multiline = false,
  onFocus,
  onBlur,
  accessibilityLabel,
  ...rest
}: FormFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const invalid = Boolean(error);
  const helper = error ?? hint;
  const borderColor = invalid
    ? theme.colors.danger
    : focused
      ? theme.colors.primary
      : theme.colors.border;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? (
        <Text
          style={[
            styles.label,
            { color: invalid ? theme.colors.danger : theme.colors.textSecondary },
          ]}
        >
          {label}
        </Text>
      ) : null}
      <TextInput
        {...rest}
        editable={editable}
        multiline={multiline}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={helper}
        accessibilityState={{ disabled: !editable }}
        placeholderTextColor={theme.colors.textTertiary}
        keyboardAppearance={theme.dark ? 'dark' : 'light'}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          {
            backgroundColor: theme.colors.surface,
            borderColor,
            color: editable ? theme.colors.text : theme.colors.textTertiary,
            opacity: editable ? 1 : 0.6,
          },
          inputStyle,
        ]}
      />
      {helper ? (
        <Text
          style={[
            styles.helper,
            { color: error ? theme.colors.danger : theme.colors.textSecondary },
          ]}
          accessibilityLiveRegion={error ? 'polite' : 'none'}
        >
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: TYPE_SCALE.fieldLabel,
  input: {
    ...TYPE_SCALE.fieldInput,
    minHeight: 48,
    borderRadius: RADIUS.control,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlignVertical: 'center',
  },
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  helper: TYPE_SCALE.fieldHelper,
});
