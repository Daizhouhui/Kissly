import { Ionicons } from '@expo/vector-icons';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { SkeletonBlock } from './Skeleton';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


export type WordLookupSheetProps = {
  visible: boolean;
  word: string;
  phoneticUs?: string;
  phoneticUk?: string;
  meaning?: string;
  loading?: boolean;
  error?: string;
  isSaved?: boolean;
  sentence?: string;
  saving?: boolean;
  aiDetail?: string;
  aiLoading?: boolean;
  aiError?: string;
  onClose: () => void;
  onSpeak: () => void;
  onReplay: () => void;
  onToggleSave: () => void;
  onAnalyze: () => void;
  onAiDetail: () => void;
  onRetry?: () => void;
};

/** F-01/F-13：长按字幕单词后的取词卡片（发音、释义、收藏、重播、AI 详解）。 */
export function WordLookupSheet({
  visible,
  word,
  phoneticUs,
  phoneticUk,
  meaning,
  loading,
  error,
  isSaved,
  sentence,
  saving,
  aiDetail,
  aiLoading,
  aiError,
  onClose,
  onSpeak,
  onReplay,
  onToggleSave,
  onAnalyze,
  onAiDetail,
  onRetry,
}: WordLookupSheetProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const phonetic = phoneticUs || phoneticUk;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.card,
              paddingBottom: Math.max(18, insets.bottom + 10),
            },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          </View>
          <ScrollView
            style={{ maxHeight: 420 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 6 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.colors.text, fontSize: 26, fontWeight: '900' }}>
                  {word}
                </Text>
                {phonetic ? (
                  <Text style={{ color: theme.colors.textSecondary, fontSize: 13.5, marginTop: 3 }}>
                    {phonetic}
                  </Text>
                ) : null}
              </View>
              <AppPressable
                onPress={onSpeak}
                radius={RADIUS.pill}
                hitSlop={8}
                style={[styles.iconBtn, { backgroundColor: theme.colors.primarySoft }]}
                accessibilityLabel={tr("朗读单词")}
              >
                <Ionicons name="volume-medium" size={21} color={theme.colors.primary} />
              </AppPressable>
              <AppPressable
                onPress={onClose}
                radius={RADIUS.pill}
                hitSlop={8}
                style={[styles.iconBtn, { marginLeft: 8 }]}
                accessibilityLabel={tr("关闭取词卡片")}
              >
                <Ionicons name="close" size={21} color={theme.colors.textSecondary} />
              </AppPressable>
            </View>

            {sentence ? (
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 13,
                  lineHeight: 19,
                  marginTop: 10,
                }}
                numberOfLines={3}
              >
                {sentence}
              </Text>
            ) : null}

            {loading ? (
              <View
                pointerEvents="none"
                accessibilityLabel={tr("正在查询释义…")}
                style={{ marginTop: 16, gap: 9 }}
              >
                <SkeletonBlock style={{ width: '92%', height: 13, borderRadius: 6.5 }} />
                <SkeletonBlock style={{ width: '78%', height: 13, borderRadius: 6.5 }} />
                <SkeletonBlock style={{ width: '56%', height: 13, borderRadius: 6.5 }} />
              </View>
            ) : error ? (
              <View style={{ marginTop: 16 }}>
                <Text style={{ color: theme.colors.danger, fontSize: 13, lineHeight: 19 }}>{error}</Text>
                {onRetry ? (
                  <AppPressable
                    onPress={onRetry}
                    style={[styles.smallBtn, { borderColor: theme.colors.border, marginTop: 10 }]}
                  >
                    <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '700' }}>{tr("重试")}</Text>
                  </AppPressable>
                ) : null}
              </View>
            ) : meaning ? (
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: 16,
                  fontWeight: '600',
                  lineHeight: 24,
                  marginTop: 14,
                }}
              >
                {meaning}
              </Text>
            ) : null}

            <View style={styles.actionRow}>
              <AppPressable
                onPress={onReplay}
                style={[styles.actionBtn, { backgroundColor: theme.colors.surfaceAlt }]}
              >
                <Ionicons name="refresh" size={15} color={theme.colors.text} />
                <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '700' }}>{tr("重播")}</Text>
              </AppPressable>
              <AppPressable
                onPress={onAnalyze}
                style={[styles.actionBtn, { backgroundColor: theme.colors.surfaceAlt }]}
              >
                <Ionicons name="sparkles-outline" size={15} color={theme.colors.text} />
                <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '700' }}>{tr("整句解析")}</Text>
              </AppPressable>
              <AppPressable
                onPress={onToggleSave}
                disabled={saving || loading || Boolean(error)}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: isSaved ? theme.colors.primary : theme.colors.primarySoft,
                    opacity: saving || loading || error ? 0.6 : 1,
                  },
                ]}
              >
                <Ionicons
                  name={isSaved ? 'bookmark' : 'bookmark-outline'}
                  size={15}
                  color={isSaved ? '#FFFFFF' : theme.colors.primary}
                />
                <Text
                  style={{
                    color: isSaved ? '#FFFFFF' : theme.colors.primary,
                    fontSize: 12.5,
                    fontWeight: '800',
                  }}
                >
                  {isSaved ? tr("已收藏") : tr("收藏生词")}
                </Text>
              </AppPressable>
            </View>

            <View
              style={{
                marginTop: 16,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
                paddingTop: 14,
              }}
            >
              {aiDetail ? (
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <Ionicons name="sparkles" size={15} color={theme.colors.primary} />
                    <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800' }}>{tr("AI 详解")}</Text>
                  </View>
                  <Text style={{ color: theme.colors.text, fontSize: 13.5, lineHeight: 21 }}>
                    {aiDetail}
                  </Text>
                </View>
              ) : aiLoading ? (
                <View pointerEvents="none" accessibilityLabel={tr("AI 正在生成详解…")}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                    <Ionicons name="sparkles" size={15} color={theme.colors.primary} />
                    <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800' }}>{tr("AI 详解")}</Text>
                  </View>
                  <View style={{ gap: 9 }}>
                    <SkeletonBlock style={{ width: '96%', height: 12, borderRadius: 6 }} />
                    <SkeletonBlock style={{ width: '88%', height: 12, borderRadius: 6 }} />
                    <SkeletonBlock style={{ width: '64%', height: 12, borderRadius: 6 }} />
                  </View>
                </View>
              ) : (
                <View>
                  <AppPressable
                    onPress={onAiDetail}
                    disabled={loading || Boolean(error)}
                    style={[
                      styles.aiBtn,
                      {
                        backgroundColor: theme.colors.primarySoft,
                        opacity: loading || error ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="sparkles-outline" size={16} color={theme.colors.primary} />
                    <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '800' }}>
                      {tr("AI 详解这个词")}</Text>
                  </AppPressable>
                  {aiError ? (
                    <Text style={{ color: theme.colors.danger, fontSize: 12, marginTop: 8, lineHeight: 18 }}>
                      {aiError}
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 6,
  },
  handleRow: { alignItems: 'center', paddingVertical: 7 },
  handle: { width: 38, height: 4, borderRadius: 2 },
  iconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
  },
  smallBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  aiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: RADIUS.control,
  },
});