import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { SkeletonLine, SkeletonLines } from './Skeleton';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


/** 播放页头部：深链进入且没有初始标题时，标题与作者占位。 */
export function PlayerHeaderMetaSkeleton() {
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在加载视频信息")}
      style={{ alignItems: 'center', gap: 7 }}
    >
      <SkeletonLine width={172} height={14} />
      <SkeletonLine width={92} height={10} />
    </View>
  );
}

/** 播放页「整句解析」等待 AI 返回时的结果卡片骨架。 */
export function SentenceAnalysisSkeleton() {
  useI18n();
  const theme = useAppTheme();
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在分析句子结构…")}
      style={[
        styles.analysisCard,
        { backgroundColor: theme.colors.surfaceAlt },
      ]}
    >
      <SkeletonLine width={78} height={12} />
      <SkeletonLines
        lines={['96%', '88%', '94%', '58%']}
        height={11}
        gap={9}
        style={{ marginTop: 12 }}
      />
    </View>
  );
}

/** 取词卡片：词典释义请求中的多行文本骨架。 */
export function WordMeaningSkeleton() {
  useI18n();
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在查询释义…")}
      style={{ marginTop: 16 }}
    >
      <SkeletonLines lines={['92%', '78%', '56%']} height={13} gap={9} />
    </View>
  );
}

/** 取词卡片：「AI 详解」生成中的标题 + 正文骨架。 */
export function WordAiDetailSkeleton() {
  useI18n();
  const theme = useAppTheme();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("AI 正在生成详解…")}>
      <View style={styles.aiTitleRow}>
        <Ionicons name="sparkles" size={15} color={theme.colors.primary} />
        <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800' }}>
          {tr("AI 详解")}
        </Text>
      </View>
      <SkeletonLines lines={['96%', '88%', '64%']} height={12} gap={9} />
    </View>
  );
}

const styles = StyleSheet.create({
  analysisCard: {
    marginTop: 12,
    padding: 16,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
  },
  aiTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
});