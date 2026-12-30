import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import type { TriggerRef } from '@/src/app/a11y/triggerRefs';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_WEIGHT, TYPE_SCALE, space } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';
import { IconButton } from './IconButton';
import { IconTile, type IconTileTone } from './IconTile';

const CHEVRON_SIZE = 20;

type RowIconProps = {
  /** 行内 36dp 淡色圆角方块图标（Trancy 行卡语言） */
  icon?: keyof typeof Ionicons.glyphMap;
  /** 图标方块语义色系，默认 neutral（淡色中性底 + textSecondary） */
  iconTone?: IconTileTone;
};

function RowLeading({ leading, icon, iconTone }: { leading?: ReactNode } & RowIconProps) {
  if (leading) return <>{leading}</>;
  if (icon) return <IconTile icon={icon} size={36} tone={iconTone ?? 'neutral'} />;
  return null;
}

function RowShell({
  children,
  last,
  onPress,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  disabled,
  triggerRef,
}: {
  children: ReactNode;
  last?: boolean;
  onPress?: () => void;
  accessibilityRole?: (typeof A11Y_ROLES)['button'] | (typeof A11Y_ROLES)['switch'];
  accessibilityLabel?: string;
  accessibilityState?: {
    checked?: boolean;
    disabled?: boolean;
    busy?: boolean;
    selected?: boolean;
  };
  disabled?: boolean;
  triggerRef?: TriggerRef;
}) {
  const theme = useTheme();
  const style = [
    styles.row,
    !last && {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
  ];
  if (!onPress)
    return (
      <View
        ref={(node) => {
          if (triggerRef) triggerRef.current = node;
        }}
        style={style}
      >
        {children}
      </View>
    );
  return (
    <Pressable
      ref={(node) => {
        if (triggerRef) triggerRef.current = node;
      }}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole ?? A11Y_ROLES.button}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={({ pressed }) => [
        ...style,
        {
          backgroundColor: pressed ? theme.colors.pressed : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
        disabled ? null : pressFeedback(pressed, 0.97),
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
  icon,
  iconTone,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  last?: boolean;
} & RowIconProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const state = value ? t('a11y.switchOn') : t('a11y.switchOff');
  const desc = description?.trim();
  const accessibilityLabel = desc
    ? t('a11y.switchRowWithDesc', { label, state, desc })
    : t('a11y.switchRow', { label, state });
  return (
    <RowShell
      last={last}
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole={A11Y_ROLES.switch}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
    >
      <RowLeading icon={icon} iconTone={iconTone} />
      <View style={styles.texts}>
        <Text numberOfLines={1} style={[styles.label, { color: theme.colors.text }]}>
          {label}
        </Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.desc, { color: theme.colors.textSecondary }]}>
            {description}
          </Text>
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
  icon,
  iconTone,
  triggerRef,
}: {
  label: string;
  description?: string;
  valueLabel: string;
  onPress: () => void;
  disabled?: boolean;
  last?: boolean;
  leading?: ReactNode;
  triggerRef?: TriggerRef;
} & RowIconProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const desc = description?.trim();
  const accessibilityLabel = desc
    ? t('a11y.choiceRowWithDesc', { label, desc, value: valueLabel })
    : t('a11y.choiceRow', { label, value: valueLabel });
  return (
    <RowShell
      last={last}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      triggerRef={triggerRef}
    >
      <RowLeading leading={leading} icon={icon} iconTone={iconTone} />
      <View style={styles.texts}>
        <Text numberOfLines={1} style={[styles.label, { color: theme.colors.text }]}>
          {label}
        </Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.desc, { color: theme.colors.textSecondary }]}>
            {description}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.value, { color: theme.colors.textSecondary }]} numberOfLines={1}>
        {valueLabel}
      </Text>
      <Ionicons name="chevron-forward" size={CHEVRON_SIZE} color={theme.colors.textTertiary} />
    </RowShell>
  );
}

export function SettingValueRow({
  label,
  value,
  onPress,
  last,
  icon,
  iconTone,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  last?: boolean;
} & RowIconProps) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <RowShell
      last={last}
      onPress={onPress}
      accessibilityLabel={t('a11y.valueRow', { label, value })}
    >
      <RowLeading icon={icon} iconTone={iconTone} />
      <Text numberOfLines={1} style={[styles.label, styles.flex, { color: theme.colors.text }]}>
        {label}
      </Text>
      <Text style={[styles.value, { color: theme.colors.textSecondary }]} numberOfLines={2}>
        {value}
      </Text>
      {onPress ? (
        <Ionicons name="chevron-forward" size={CHEVRON_SIZE} color={theme.colors.textTertiary} />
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
  icon,
  iconTone,
  descNumberOfLines = 2,
  accessibilityLabel,
  triggerRef,
}: {
  label: string;
  description?: string;
  onPress: () => void;
  destructive?: boolean;
  busy?: boolean;
  disabled?: boolean;
  last?: boolean;
  leading?: ReactNode;
  /** 描述文案折行行数，默认沿用现有 2 行行为。 */
  descNumberOfLines?: number;
  /** 整行播报标签；传入后覆盖默认 label+desc 拼接（用于把完整 URL 纳入无障碍播报）。 */
  accessibilityLabel?: string;
  triggerRef?: TriggerRef;
} & RowIconProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const desc = description?.trim();
  const rowLabel =
    accessibilityLabel ??
    (desc ? t('a11y.actionRowWithDesc', { label, desc }) : t('a11y.actionRow', { label }));
  return (
    <RowShell
      last={last}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={rowLabel}
      accessibilityState={{ disabled: disabled || busy, busy }}
      triggerRef={triggerRef}
    >
      <RowLeading leading={leading} icon={icon} iconTone={iconTone} />
      <View style={styles.texts}>
        <Text
          numberOfLines={1}
          style={[styles.label, { color: destructive ? theme.colors.danger : theme.colors.text }]}
        >
          {label}
        </Text>
        {description ? (
          <Text
            numberOfLines={descNumberOfLines}
            style={[styles.desc, { color: theme.colors.textSecondary }]}
          >
            {description}
          </Text>
        ) : null}
      </View>
      <Ionicons
        name={busy ? 'hourglass-outline' : 'chevron-forward'}
        size={CHEVRON_SIZE}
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
  icon,
  iconTone,
}: {
  label: string;
  description?: string;
  children: ReactNode;
  last?: boolean;
} & RowIconProps) {
  const theme = useTheme();
  return (
    <RowShell last={last}>
      <RowLeading icon={icon} iconTone={iconTone} />
      <View style={styles.texts}>
        <Text numberOfLines={1} style={[styles.label, { color: theme.colors.text }]}>
          {label}
        </Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.desc, { color: theme.colors.textSecondary }]}>
            {description}
          </Text>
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
    gap: space(3),
    minHeight: 64,
    paddingVertical: space(3),
    paddingHorizontal: space(1),
  },
  texts: { flex: 1 },
  flex: { flex: 1 },
  label: TYPE_SCALE.rowTitle,
  desc: { ...TYPE_SCALE.rowDescription, marginTop: 2 },
  value: {
    ...TYPE_SCALE.rowValue,
    maxWidth: '46%',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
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
    fontWeight: FONT_WEIGHT.heavy,
    fontVariant: ['tabular-nums'],
  },
});
