import { Ionicons } from '@expo/vector-icons';
import {
  Children,
  useEffect,
  useRef,
  type ComponentProps,
  type ElementRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { focusView } from '../../app/a11y/focus';
import { A11Y_ROLES } from '../../app/a11y/roles';
import { useReducedMotion } from '../../app/a11y/useReducedMotion';
import { selectionHaptic } from '../../app/platform/haptics';
import { playerT } from '../i18n';
import { CONTROL_SIZE, PLAYER_SPACING } from './theme';
import { createPrimitivesStyles } from './primitives.styles';
import { usePressFeedback } from './pressFeedback';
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
  ref?: Ref<ElementRef<typeof Pressable>>;
}) {
  const { theme, styles } = usePlayerStyles(createPrimitivesStyles);
  const press = usePressFeedback();
  const size = props.size ?? CONTROL_SIZE;
  const iconColor = props.disabled
    ? theme.colors.textMuted
    : (props.color ?? (props.active ? theme.colors.primary : theme.colors.text));
  const slop = Math.max(4, Math.ceil((CONTROL_SIZE - size) / 2));
  return (
    <Pressable
      ref={props.ref}
      accessibilityRole={A11Y_ROLES.button}
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled === true, selected: props.active === true }}
      disabled={props.disabled}
      onPress={props.onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      testID={props.testID}
      hitSlop={{ top: slop, bottom: slop, left: slop, right: slop }}
      style={[
        styles.iconButton,
        { width: size, height: size, borderRadius: size / 2 },
        props.active && styles.iconButtonActive,
        props.disabled && styles.disabled,
        props.style,
      ]}
    >
      <Animated.View style={press.animatedStyle}>
        <Ionicons
          name={props.icon}
          size={props.iconSize ?? Math.round(size * 0.48)}
          color={iconColor}
        />
      </Animated.View>
    </Pressable>
  );
}

export function TextButton(props: {
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  checked?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = usePlayerStyles(createPrimitivesStyles);
  const press = usePressFeedback();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{
        disabled: props.disabled === true,
        selected: props.active === true,
        checked: props.checked === true,
      }}
      disabled={props.disabled}
      onPress={props.onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      testID={props.testID}
      hitSlop={6}
      style={[
        styles.textButton,
        props.active && styles.textButtonActive,
        props.disabled && styles.disabled,
        props.style,
      ]}
    >
      <Animated.View style={press.animatedStyle}>
        <Text
          style={[styles.textButtonLabel, props.active && styles.textButtonLabelActive]}
          maxFontSizeMultiplier={1.4}
        >
          {props.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function Chip(props: {
  label: string;
  onPress?: () => void;
  active?: boolean;
  /** 纯展示胶囊：无 onPress 时非交互，不下发 button role（默认有 onPress 即交互）。 */
  interactive?: boolean;
  testID?: string;
}) {
  const { styles } = usePlayerStyles(createPrimitivesStyles);
  const press = usePressFeedback();
  const interactive = props.onPress != null && props.interactive !== false;
  return (
    <Pressable
      accessibilityRole={interactive ? 'button' : 'none'}
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active === true }}
      onPress={interactive ? props.onPress : undefined}
      onPressIn={interactive ? press.onPressIn : undefined}
      onPressOut={interactive ? press.onPressOut : undefined}
      testID={props.testID}
      hitSlop={6}
      style={[styles.chip, props.active && styles.chipActive]}
    >
      <Animated.View style={press.animatedStyle}>
        <Text
          style={[styles.chipLabel, props.active && styles.chipLabelActive]}
          maxFontSizeMultiplier={1.4}
        >
          {props.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Trancy 式分组圆角行卡：r18 卡底，行间细分隔线，末行不画线。 */
export function RowGroup(props: { children: ReactNode }) {
  const { styles } = usePlayerStyles(createPrimitivesStyles);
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
  const { styles } = usePlayerStyles(createPrimitivesStyles);
  return (
    <View style={styles.sectionTitle}>
      <Text
        accessibilityRole={A11Y_ROLES.header}
        accessibilityLabel={props.subtitle ? `${props.title} · ${props.subtitle}` : props.title}
        style={styles.sectionTitleText}
        maxFontSizeMultiplier={1.4}
      >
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
  hint?: string;
}) {
  const { theme, styles } = usePlayerStyles(createPrimitivesStyles);
  const press = usePressFeedback();
  return (
    <Pressable
      accessibilityRole={A11Y_ROLES.button}
      accessibilityLabel={props.description ? `${props.label} · ${props.description}` : props.label}
      accessibilityHint={props.hint}
      accessibilityState={{ selected: props.selected === true }}
      onPress={props.onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      testID={props.testID}
      style={({ pressed }) => [styles.optionRow, pressed && styles.optionRowPressed]}
    >
      <Animated.View style={press.animatedStyle}>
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
      </Animated.View>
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
  const { theme, styles } = usePlayerStyles(createPrimitivesStyles);
  const press = usePressFeedback();
  return (
    <Pressable
      accessibilityRole={A11Y_ROLES.switch}
      accessibilityLabel={props.description ? `${props.label} · ${props.description}` : props.label}
      accessibilityState={{ checked: props.value }}
      onPress={() => {
        selectionHaptic();
        props.onToggle(!props.value);
      }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      testID={props.testID}
      style={({ pressed }) => [styles.optionRow, pressed && styles.optionRowPressed]}
    >
      <Animated.View style={press.animatedStyle}>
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
      </Animated.View>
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
  const { styles } = usePlayerStyles(createPrimitivesStyles);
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
  const { styles } = usePlayerStyles(createPrimitivesStyles);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const close = props.onRequestClose ?? props.onClose;
  const closeRef = useRef<ElementRef<typeof Pressable> | null>(null);

  useEffect(() => {
    if (!props.visible) return;
    const raf = requestAnimationFrame(() => focusView(closeRef));
    return () => cancelAnimationFrame(raf);
  }, [props.visible]);

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType={reducedMotion ? 'fade' : 'slide'}
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={styles.sheetScrim}
          onPress={props.onClose}
          testID={props.testID ? `${props.testID}-scrim` : 'sheet-scrim'}
        />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(PLAYER_SPACING.xl, insets.bottom + 12) }]}
          testID={props.testID}
        >
          <View accessibilityElementsHidden style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <IconButton
              ref={closeRef}
              icon="close"
              label={playerT('common.close')}
              onPress={props.onClose}
              size={36}
              style={styles.sheetClose}
            />
            <Text
              accessibilityRole={A11Y_ROLES.header}
              accessibilityLabel={props.title}
              style={styles.sheetTitle}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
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
