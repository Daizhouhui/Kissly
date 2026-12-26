import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';
import { IconButton } from './IconButton';

function RowShell({
  children,
  last,
  onPress,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  disabled,
}: {
  children: ReactNode;
  last?: boolean;
  onPress?: () => void;
  accessibilityRole?: 'button' | 'switch';
  accessibilityLabel?: string;
  accessibilityState?: {
    checked?: boolean;
    disabled?: boolean;
    busy?: boolean;
    selected?: boolean;
  };
  disabled?: boolean;
}) {
  const theme = useTheme();
  const style = [
    styles.row,
    !last && {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
  ];
  if (!onPress) return <View style={style}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={({ pressed }) => [
        ...style,
        {
          backgroundColor: pressed ? theme.colors.pressed : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}

export function SettingSwitchRow({
  label,
  description,
  value,
  onValueChange,
  disabled,
  last,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  last?: boolean;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const state = value ? t('a11y.switchOn') : t('a11y.switchOff');
  return (
    <RowShell
      last={last}
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={t('a11y.switchRow', { label, state })}
      accessibilityState={{ checked: value, disabled }}
    >
      <View style={styles.texts}>
        <Text style={[styles.label, { color: theme.colors.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.desc, { color: theme.colors.textSecondary }]}>{description}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
        thumbColor={theme.colors.onPrimary}
      />
    </RowShell>
  );
}

export function SettingChoiceRow({
  label,
  description,
  valueLabel,
  onPress,
  disabled,
  last,
  leading,
}: {
  label: string;
  description?: string;
  valueLabel: string;
  onPress: () => void;
  disabled?: boolean;
  last?: boolean;
  leading?: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <RowShell
      last={last}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={t('a11y.choiceRow', { label, value: valueLabel })}
      accessibilityState={{ disabled }}
    >
      {leading}
      <View style={styles.texts}>
        <Text style={[styles.label, { color: theme.colors.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.desc, { color: theme.colors.textSecondary }]}>{description}</Text>
        ) : null}
      </View>
      <Text style={[styles.value, { color: theme.colors.textSecondary }]} numberOfLines={1}>
        {valueLabel}
      </Text>
      <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
    </RowShell>
  );
}

export function SettingValueRow({
  label,
  value,
  onPress,
  last,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  last?: boolean;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <RowShell
      last={last}
      onPress={onPress}
      accessibilityLabel={t('a11y.valueRow', { label, value })}
    >
      <Text style={[styles.label, styles.flex, { color: theme.colors.text }]}>{label}</Text>
      <Text style={[styles.value, { color: theme.colors.textSecondary }]} numberOfLines={2}>
        {value}
      </Text>
      {onPress ? (
        <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
      ) : null}
    </RowShell>
  );
}

export function SettingActionRow({
  label,
  description,
  onPress,
  destructive = false,
  busy = false,
  disabled = false,
  last,
  leading,
}: {
  label: string;
  description?: string;
  onPress: () => void;
  destructive?: boolean;
  busy?: boolean;
  disabled?: boolean;
  last?: boolean;
  leading?: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <RowShell
      last={last}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={t('a11y.actionRow', { label })}
      accessibilityState={{ disabled: disabled || busy, busy }}
    >
      {leading}
      <View style={styles.texts}>
        <Text
          style={[styles.label, { color: destructive ? theme.colors.danger : theme.colors.text }]}
        >
          {label}
        </Text>
        {description ? (
          <Text style={[styles.desc, { color: theme.colors.textSecondary }]}>{description}</Text>
        ) : null}
      </View>
      <Ionicons
        name={busy ? 'hourglass-outline' : 'chevron-forward'}
        size={17}
        color={destructive ? theme.colors.danger : theme.colors.textTertiary}
      />
    </RowShell>
  );
}

export function SettingCustomRow({
  label,
  description,
  children,
  last,
}: {
  label: string;
  description?: string;
  children: ReactNode;
  last?: boolean;
}) {
  const theme = useTheme();
  return (
    <RowShell last={last}>
      <View style={styles.texts}>
        <Text style={[styles.label, { color: theme.colors.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.desc, { color: theme.colors.textSecondary }]}>{description}</Text>
        ) : null}
      </View>
      {children}
    </RowShell>
  );
}

export function Stepper({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const rounded = (next: number) => Math.round(next * 100) / 100;
  const display = format ? format(value) : String(value);
  return (
    <View
      style={[
        styles.stepper,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <IconButton
        icon="remove"
        label={t('a11y.stepperDecrease', { label })}
        size={18}
        onPress={() => onChange(rounded(Math.max(min, value - step)))}
        disabled={value <= min}
      />
      <Text
        accessibilityLabel={t('a11y.stepValue', { label, value: display })}
        style={[styles.stepValue, { color: theme.colors.text }]}
      >
        {display}
      </Text>
      <IconButton
        icon="add"
        label={t('a11y.stepperIncrease', { label })}
        size={18}
        onPress={() => onChange(rounded(Math.min(max, value + step)))}
        disabled={value >= max}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  texts: { flex: 1 },
  flex: { flex: 1 },
  label: { fontSize: 14.5, fontWeight: '600', lineHeight: 20 },
  desc: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  value: { fontSize: 13, maxWidth: '46%', textAlign: 'right', fontVariant: ['tabular-nums'] },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  stepValue: {
    minWidth: 48,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
