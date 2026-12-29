import { Ionicons } from '@expo/vector-icons';
import { Children, type ComponentProps, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { playerT } from '../i18n';
import {
  CONTROL_SIZE,
  MOTION,
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  type PlayerTheme,
} from './theme';
import { usePlayerStyles } from './themeContext';

export { NoticeToast } from './NoticeToast';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  size?: number;
  iconSize?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const size = props.size ?? CONTROL_SIZE;
  const iconColor = props.disabled
    ? theme.colors.textMuted
    : (props.color ?? (props.active ? theme.colors.primary : theme.colors.text));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled === true, selected: props.active === true }}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        { width: size, height: size, borderRadius: size / 2 },
        props.active && styles.iconButtonActive,
        pressed && styles.pressed,
        props.disabled && styles.disabled,
        props.style,
      ]}
    >
      <Ionicons
        name={props.icon}
        size={props.iconSize ?? Math.round(size * 0.48)}
        color={iconColor}
      />
    </Pressable>
  );
}

export function TextButton(props: {
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = usePlayerStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled === true, selected: props.active === true }}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      hitSlop={6}
      style={({ pressed }) => [
        styles.textButton,
        props.active && styles.textButtonActive,
        pressed && styles.pressed,
        props.disabled && styles.disabled,
        props.style,
      ]}
    >
      <Text
        style={[styles.textButtonLabel, props.active && styles.textButtonLabelActive]}
        maxFontSizeMultiplier={1.4}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

export function Chip(props: {
  label: string;
  onPress?: () => void;
  active?: boolean;
  testID?: string;
}) {
  const { styles } = usePlayerStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active === true }}
      onPress={props.onPress}
      testID={props.testID}
      hitSlop={6}
      style={({ pressed }) => [
        styles.chip,
        props.active && styles.chipActive,
        pressed && styles.pressed,
      ]}
    >
      <Text
        style={[styles.chipLabel, props.active && styles.chipLabelActive]}
        maxFontSizeMultiplier={1.4}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

/** Trancy 式分组圆角行卡：r18 卡底，行间细分隔线，末行不画线。 */
export function RowGroup(props: { children: ReactNode }) {
  const { styles } = usePlayerStyles(createStyles);
  const items = Children.toArray(props.children).filter(
    (child) => child !== null && child !== undefined,
  );
  return (
    <View style={styles.rowGroup}>
      {items.map((child, index) => (
        <View key={index} style={index < items.length - 1 ? styles.rowGroupDivider : null}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function SectionTitle(props: { title: string; subtitle?: string }) {
  const { styles } = usePlayerStyles(createStyles);
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionTitleText} maxFontSizeMultiplier={1.4}>
        {props.title}
      </Text>
      {props.subtitle ? (
        <Text style={styles.sectionSubtitle} maxFontSizeMultiplier={1.4}>
          {props.subtitle}
        </Text>
      ) : null}
    </View>
  );
}

export function OptionRow(props: {
  label: string;
  description?: string;
  selected?: boolean;
  onPress: () => void;
  testID?: string;
  trailing?: ReactNode;
}) {
  const { theme, styles } = usePlayerStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected === true }}
      onPress={props.onPress}
      testID={props.testID}
      style={({ pressed }) => [styles.optionRow, pressed && styles.optionRowPressed]}
    >
      <View style={styles.optionText}>
        <Text style={styles.optionLabel} maxFontSizeMultiplier={1.4}>
          {props.label}
        </Text>
        {props.description ? (
          <Text style={styles.optionDescription} maxFontSizeMultiplier={1.4}>
            {props.description}
          </Text>
        ) : null}
      </View>
      {props.trailing ?? (
        <View style={[styles.checkDot, props.selected && styles.checkDotSelected]}>
          {props.selected ? (
            <Ionicons name="checkmark" size={16} color={theme.colors.onPrimary} />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

export function ToggleRow(props: {
  label: string;
  description?: string;
  value: boolean;
  onToggle: (next: boolean) => void;
  testID?: string;
}) {
  const { theme, styles } = usePlayerStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.value }}
      onPress={() => props.onToggle(!props.value)}
      testID={props.testID}
      style={({ pressed }) => [styles.optionRow, pressed && styles.optionRowPressed]}
    >
      <View style={styles.optionText}>
        <Text style={styles.optionLabel} maxFontSizeMultiplier={1.4}>
          {props.label}
        </Text>
        {props.description ? (
          <Text style={styles.optionDescription} maxFontSizeMultiplier={1.4}>
            {props.description}
          </Text>
        ) : null}
      </View>
      <View style={[styles.switchTrack, props.value && styles.switchTrackOn]}>
        <View style={[styles.switchKnob, props.value && styles.switchKnobOn]}>
          {props.value ? (
            <Ionicons name="checkmark" size={13} color={theme.colors.primaryDeep} />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export function StepperRow(props: {
  label: string;
  valueLabel: string;
  onDecrease: () => void;
  onIncrease: () => void;
  decreaseLabel: string;
  increaseLabel: string;
  testID?: string;
}) {
  const { styles } = usePlayerStyles(createStyles);
  return (
    <View style={styles.stepperRow} testID={props.testID}>
      <Text style={styles.optionLabel} maxFontSizeMultiplier={1.4}>
        {props.label}
      </Text>
      <View style={styles.stepperControls}>
        <IconButton
          icon="remove"
          label={props.decreaseLabel}
          onPress={props.onDecrease}
          size={40}
          style={styles.stepperButton}
        />
        <Text style={styles.stepperValue} maxFontSizeMultiplier={1.4}>
          {props.valueLabel}
        </Text>
        <IconButton
          icon="add"
          label={props.increaseLabel}
          onPress={props.onIncrease}
          size={40}
          style={styles.stepperButton}
        />
      </View>
    </View>
  );
}

export function Sheet(props: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onRequestClose?: () => void;
  children: ReactNode;
  /** 收藏/确认动作渲染在头部右侧（查词面板 ❤/✓），默认仅关闭钮。 */
  closeAlign?: 'left' | 'right';
  actions?: ReactNode;
  testID?: string;
}) {
  const { styles } = usePlayerStyles(createStyles);
  const insets = useSafeAreaInsets();
  const close = props.onRequestClose ?? props.onClose;
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playerT('common.close')}
          style={styles.sheetScrim}
          onPress={props.onClose}
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(PLAYER_SPACING.xl, insets.bottom + 12) }]}
          testID={props.testID}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <IconButton
              icon="close"
              label={playerT('common.close')}
              onPress={props.onClose}
              size={36}
              style={styles.sheetClose}
            />
            <Text style={styles.sheetTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {props.title}
            </Text>
            {props.actions ? (
              <View style={styles.sheetActions}>{props.actions}</View>
            ) : (
              <View style={styles.sheetHeaderSpacer} />
            )}
          </View>
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {props.children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    iconButton: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconButtonActive: {
      backgroundColor: theme.colors.accentSoft,
    },
    pressed: {
      opacity: 0.86,
      transform: [{ scale: 0.96 }],
    },
    disabled: {
      opacity: 0.38,
    },
    textButton: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: theme.colors.controlBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
    },
    textButtonActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    textButtonLabel: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '600',
    },
    textButtonLabelActive: {
      color: theme.colors.onPrimary,
    },
    chip: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xxs,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    chipActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    chipLabel: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '600',
    },
    chipLabelActive: {
      color: theme.colors.onPrimary,
    },
    rowGroup: {
      backgroundColor: theme.colors.groupBg,
      borderRadius: PLAYER_RADIUS.card,
      overflow: 'hidden',
    },
    rowGroupDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.hairline,
    },
    sectionTitle: {
      paddingTop: PLAYER_SPACING.lg,
      paddingBottom: PLAYER_SPACING.xs,
      gap: 2,
    },
    sectionTitleText: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '600',
    },
    sectionSubtitle: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      lineHeight: 18,
    },
    optionRow: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
      gap: PLAYER_SPACING.sm,
    },
    optionRowPressed: {
      backgroundColor: theme.colors.elevated,
    },
    optionText: {
      flex: 1,
      gap: 2,
    },
    optionLabel: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.callout,
      fontWeight: '600',
    },
    optionDescription: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      lineHeight: 18,
    },
    checkDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkDotSelected: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    switchTrack: {
      width: 48,
      height: 28,
      borderRadius: 14,
      backgroundColor: theme.colors.chipBg,
      padding: 3,
      justifyContent: 'center',
    },
    switchTrackOn: {
      backgroundColor: theme.colors.primary,
    },
    switchKnob: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.knob,
    },
    switchKnobOn: {
      alignSelf: 'flex-end',
      borderColor: 'transparent',
    },
    stepperRow: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
      gap: PLAYER_SPACING.sm,
    },
    stepperControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    stepperButton: {
      backgroundColor: theme.colors.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
    },
    stepperValue: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      minWidth: 64,
      textAlign: 'center',
    },
    sheetBackdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.scrim,
    },
    sheetScrim: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    sheet: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      maxHeight: '86%',
      backgroundColor: theme.colors.sheetBg,
      borderTopLeftRadius: PLAYER_RADIUS.modal,
      borderTopRightRadius: PLAYER_RADIUS.modal,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.sheet,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.border,
      marginTop: PLAYER_SPACING.xs,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingTop: PLAYER_SPACING.xs,
      paddingBottom: PLAYER_SPACING.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.hairline,
    },
    sheetHeaderSpacer: {
      width: 36,
    },
    sheetTitle: {
      flex: 1,
      textAlign: 'center',
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.hero,
      fontWeight: '700',
      letterSpacing: -0.3,
    },
    sheetActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    sheetClose: {
      backgroundColor: theme.colors.elevated,
    },
    sheetContent: {
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingBottom: PLAYER_SPACING.lg,
    },
  });

export const PRESS_FEEDBACK_MS = MOTION.press;
