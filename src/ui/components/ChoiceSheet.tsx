import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type ElementRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';

export type ChoiceOption = {
  value: string;
  label: string;
  description?: string;
};

export type ChoiceSheetProps = {
  visible: boolean;
  title: string;
  options: ReadonlyArray<ChoiceOption>;
  value?: string;
  onSelect: (value: string) => void;
  onClose: () => void;
};

export function ChoiceSheet({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
}: ChoiceSheetProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const optionRefs = useRef<Array<ElementRef<typeof Pressable> | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);

  useEffect(() => {
    if (!visible) return;
    const node = optionRefs.current[selectedIndex >= 0 ? selectedIndex : 0];
    if (node) focusView({ current: node });
  }, [visible, selectedIndex]);

  if (!visible) return null;
  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.cardElevated,
              borderColor: theme.colors.border,
              boxShadow: theme.shadows.floating,
              paddingBottom: Math.max(insets.bottom, 20) + 8,
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: theme.colors.border }]} />
          <Text
            accessibilityRole={A11Y_ROLES.header}
            style={[styles.title, { color: theme.colors.text }]}
          >
            {title}
          </Text>
          <ScrollView
            accessibilityRole={A11Y_ROLES.radioGroup}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {options.map((option, index) => {
              const selected = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  onPress={() => {
                    onSelect(option.value);
                    onClose();
                  }}
                  accessibilityRole={A11Y_ROLES.radio}
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: selected }}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surface,
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <View style={styles.optionText}>
                    <Text style={[styles.optionLabel, { color: theme.colors.text }]}>
                      {option.label}
                    </Text>
                    {option.description ? (
                      <Text style={[styles.optionDesc, { color: theme.colors.textSecondary }]}>
                        {option.description}
                      </Text>
                    ) : null}
                  </View>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={22} color={theme.colors.primary} />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            onPress={onClose}
            accessibilityRole={A11Y_ROLES.button}
            accessibilityLabel={t('common.cancel')}
            style={({ pressed }) => [
              styles.cancel,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Text style={[styles.cancelText, { color: theme.colors.textSecondary }]}>
              {t('common.cancel')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: FONT_WEIGHT.bold,
    marginBottom: 12,
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  list: { flexGrow: 0 },
  listContent: { gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  optionText: { flex: 1 },
  optionLabel: { fontSize: FONT_SIZE.callout, fontWeight: FONT_WEIGHT.bold },
  optionDesc: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  cancel: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 14.5, fontWeight: FONT_WEIGHT.bold },
});
