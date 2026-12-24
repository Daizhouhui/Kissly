import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { CONTINUOUS_CORNER, RADIUS } from '../../tokens';
import { AppPressable } from '../app-pressable';
import { useShowExplainerCopy } from '../explainer-copy';
import { useAppTheme } from '../theme';

const Pressable = AppPressable;

/** 「我的」页分组卡片：统一卡片圆角、描边与分组间距。 */
export function MeGroup({ children, first }: { children: ReactNode; first?: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        marginTop: first ? 24 : 14,
        backgroundColor: theme.colors.card,
        borderRadius: RADIUS.card,
        ...CONTINUOUS_CORNER,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** 「我的」页设置行：图标/头像 + 标题副标题 + 右侧取值与箭头。 */
export function MeRow({
  icon,
  leading,
  title,
  subtitle,
  value,
  valueColor,
  onPress,
  last,
  disabled,
  roomy,
  keepSubtitle,
}: {
  icon: any;
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  valueColor?: string;
  onPress?: () => void;
  last?: boolean;
  disabled?: boolean;
  roomy?: boolean;
  keepSubtitle?: boolean;
}) {
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || disabled}
      radius={0}
      style={[
        styles.row,
        roomy && styles.rowRoomy,
        !last && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
        },
        disabled && { opacity: 0.45 },
      ]}
    >
      {leading ? (
        <View style={styles.rowAvatarBox}>{leading}</View>
      ) : (
        <Ionicons name={icon} size={21} color={theme.colors.textSecondary} style={styles.rowIcon} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (showExplainer || keepSubtitle) ? (
          <Text
            style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          style={{
            color: valueColor ?? theme.colors.textTertiary,
            fontSize: 12.5,
            marginLeft: 8,
            maxWidth: 150,
          }}
          numberOfLines={1}
        >
          {value}
        </Text>
      ) : null}
      {onPress && !disabled ? (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={theme.colors.textTertiary}
          style={{ marginLeft: 8 }}
        />
      ) : null}
    </Pressable>
  );
}

export type ChoiceOption<T extends string = string> = {
  id: T;
  label: string;
  desc?: string;
};

/**
 * 单选选项弹层：variant='center' 为居中卡片（带取消按钮），
 * variant='sheet' 为底部抽屉（无取消按钮，点遮罩关闭）。
 */
export function ChoiceDialog<T extends string>({
  visible,
  variant,
  title,
  options,
  currentId,
  onSelect,
  onClose,
  sheetBottomInset = 0,
}: {
  visible: boolean;
  variant: 'center' | 'sheet';
  title: string;
  options: ChoiceOption<T>[];
  currentId: string;
  onSelect: (id: T) => void;
  onClose: () => void;
  sheetBottomInset?: number;
}) {
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();

  const rows = options.map((option) => {
    const current = option.id === currentId;
    return (
      <Pressable
        key={option.id}
        feedback="ripple"
        radius={RADIUS.control}
        onPress={() => onSelect(option.id)}
        style={styles.dialogRow}
      >
        <View
          style={[
            styles.radio,
            { borderColor: current ? theme.colors.primary : theme.colors.borderStrong },
            current && { backgroundColor: theme.colors.primary },
          ]}
        >
          {current ? <View style={styles.radioInner} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '600' }}>
            {tr(option.label)}
          </Text>
          {showExplainer && option.desc ? (
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
              {tr(option.desc)}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  });

  if (variant === 'center') {
    return (
      <Modal visible={visible} transparent animationType="fade">
        <Pressable feedback="none" style={styles.dialogMask} onPress={onClose}>
          <Pressable
            feedback="none"
            style={[styles.dialogCard, { backgroundColor: theme.colors.card }]}
            onPress={() => {}}
          >
            <Text style={{ color: theme.colors.text, fontSize: 20, fontWeight: '800', marginBottom: 18 }}>
              {title}
            </Text>
            {rows}
            <Pressable
              onPress={onClose}
              feedback="ripple"
              radius={RADIUS.pill}
              style={styles.dialogCancel}
            >
              <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '700' }}>
                {tr('取消')}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          feedback="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,6,14,.55)' }]}
          onPress={onClose}
        />
        <Pressable
          feedback="none"
          onPress={() => {}}
          style={{
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: RADIUS.modal,
            borderTopRightRadius: RADIUS.modal,
            ...CONTINUOUS_CORNER,
            paddingTop: 10,
            paddingHorizontal: 20,
            paddingBottom: 20 + sheetBottomInset,
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 38,
              height: 4,
              borderRadius: RADIUS.pill,
              backgroundColor: theme.colors.border,
              marginBottom: 14,
            }}
          />
          <Text
            style={{
              color: theme.colors.text,
              fontSize: 19,
              fontWeight: '800',
              marginBottom: 4,
            }}
          >
            {title}
          </Text>
          {rows}
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  rowRoomy: {
    minHeight: 66,
    paddingVertical: 12,
  },
  rowIcon: { width: 28, marginRight: 9 },
  rowAvatarBox: { width: 28, height: 28, marginRight: 9 },
  dialogMask: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 390,
    borderRadius: RADIUS.modal,
    ...CONTINUOUS_CORNER,
    padding: 22,
    paddingBottom: 12,
  },
  dialogRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: RADIUS.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: { width: 8, height: 8, borderRadius: RADIUS.pill, backgroundColor: '#FFFFFF' },
  dialogCancel: {
    alignSelf: 'flex-end',
    marginTop: 4,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});