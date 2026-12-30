import { useEffect, useRef, type RefObject } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';
import type { VideoAction, VideoActionId } from './videoActions';

export type VideoActionSheetProps = {
  visible: boolean;
  /** 面板标题（通常为视频标题）；为空时回落通用操作标题。 */
  title?: string;
  actions: ReadonlyArray<VideoAction>;
  onSelect: (action: VideoActionId) => void;
  onClose: () => void;
  /** 关闭后焦点回落的卡片 ref（可选，无障碍用）。 */
  returnFocusRef?: RefObject<unknown>;
};

const ROW_HEIGHT = 52;

/**
 * 视频长按底部动作面板。复用 ChoiceSheet 的遮罩/grabber/焦点/减弱动效/安全区骨架，
 * 但独立实现，不修改 ChoiceSheet.tsx 本体（避免与 W8-02 冲突）。
 */
export function VideoActionSheet({
  visible,
  title,
  actions,
  onSelect,
  onClose,
  returnFocusRef,
}: VideoActionSheetProps) {
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const optionRefs = useRef<Array<RefObject<unknown>>>([]);
  const wasVisible = useRef(false);

  const visibleActions = actions.filter((action) => action.visible);

  useEffect(() => {
    if (visible) {
      wasVisible.current = true;
      const first = optionRefs.current[0]?.current;
      if (first) focusView({ current: first });
    } else if (wasVisible.current) {
      wasVisible.current = false;
      if (returnFocusRef) focusView(returnFocusRef);
    }
  }, [visible, returnFocusRef]);

  if (!visible) return null;

  const headerLabel = title?.trim() || t('feed.videoActions');

  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.card,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
          accessibilityViewIsModal
        >
          <View style={styles.grabber} accessibilityElementsHidden>
            <View style={[styles.grabberHandle, { backgroundColor: theme.colors.textTertiary }]} />
          </View>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={[styles.title, { color: theme.colors.textSecondary }]}
          >
            {headerLabel}
          </Text>
          <ScrollView bounces={false} style={styles.list}>
            {visibleActions.map((action, index) => {
              const danger = action.tone === 'danger';
              return (
                <Pressable
                  key={action.id}
                  ref={(node) => {
                    optionRefs.current[index] = { current: node };
                  }}
                  accessibilityRole={A11Y_ROLES.button}
                  accessibilityLabel={action.label}
                  onPress={() => onSelect(action.id)}
                  style={({ pressed }) => [
                    styles.row,
                    { minHeight: ROW_HEIGHT },
                    pressFeedback(pressed, 0.97),
                  ]}
                >
                  <Ionicons
                    name={action.icon}
                    size={20}
                    color={danger ? theme.colors.danger : theme.colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.rowLabel,
                      { color: danger ? theme.colors.danger : theme.colors.text },
                    ]}
                  >
                    {action.label}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole={A11Y_ROLES.button}
              accessibilityLabel={t('common.cancel')}
              onPress={onClose}
              style={({ pressed }) => [
                styles.cancel,
                { minHeight: ROW_HEIGHT, borderTopColor: theme.colors.border },
                pressFeedback(pressed, 0.97),
              ]}
            >
              <Text style={[styles.cancelLabel, { color: theme.colors.textSecondary }]}>
                {t('common.cancel')}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderCurve: 'continuous',
    paddingTop: 8,
    paddingHorizontal: 12,
  },
  grabber: { alignItems: 'center', paddingVertical: 6 },
  grabberHandle: { width: 36, height: 4, borderRadius: 2 },
  title: {
    fontSize: FONT_SIZE.body,
    fontWeight: FONT_WEIGHT.medium,
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  list: { marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowLabel: { fontSize: FONT_SIZE.body, fontWeight: FONT_WEIGHT.regular },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingVertical: 12,
  },
  cancelLabel: { fontSize: FONT_SIZE.body, fontWeight: FONT_WEIGHT.medium },
});
