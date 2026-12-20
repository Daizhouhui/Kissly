import { StyleSheet, View } from 'react-native';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { SkeletonBlock } from './Skeleton';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const TITLE_WIDTHS = ['54%', '46%', '62%', '50%', '58%', '44%'] as const;
const META_WIDTHS = ['72%', '64%', '78%', '60%', '68%', '56%'] as const;

/** 搜索 YouTube 页的推荐频道 / 搜索结果骨架，与带简介的频道行对齐。 */
export function RecommendationListSkeleton({ count = 6 }: { count?: number }) {
  const theme = useAppTheme();
  return (
    <View pointerEvents="none" accessibilityLabel={tr("正在加载频道列表")}>
      {Array.from({ length: count }, (_value, index) => (
        <View
          key={`recommendation-skeleton-${index}`}
          style={[
            styles.recommendationRow,
            {
              borderBottomWidth: index === count - 1 ? 0 : StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.border,
            },
          ]}
        >
          <SkeletonBlock style={styles.recommendationAvatar} />
          <View style={styles.flex}>
            <SkeletonBlock
              style={[
                styles.titleBar,
                { width: TITLE_WIDTHS[index % TITLE_WIDTHS.length] },
              ]}
            />
            <SkeletonBlock
              style={[
                styles.metaBar,
                { width: META_WIDTHS[index % META_WIDTHS.length] },
              ]}
            />
            <SkeletonBlock style={[styles.descriptionBar, { width: '96%' }]} />
            <SkeletonBlock
              style={[styles.descriptionBar, { width: '72%', marginTop: 5 }]}
            />
          </View>
          <SkeletonBlock style={styles.actionCircle} />
        </View>
      ))}
    </View>
  );
}

/** 全部频道列表刚进入时的骨架，与 74dp 的订阅行对齐。 */
export function SubscriptionListSkeleton({ count = 8 }: { count?: number }) {
  const theme = useAppTheme();
  return (
    <View
      pointerEvents="none"
      accessibilityLabel={tr("正在加载全部频道")}
      style={[
        styles.subscriptionCard,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
        },
      ]}
    >
      {Array.from({ length: count }, (_value, index) => (
        <View
          key={`subscription-skeleton-${index}`}
          style={[
            styles.subscriptionRow,
            {
              borderBottomWidth: index === count - 1 ? 0 : StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.border,
            },
          ]}
        >
          <SkeletonBlock style={styles.subscriptionAvatar} />
          <View style={styles.flex}>
            <SkeletonBlock
              style={[
                styles.subscriptionTitle,
                { width: TITLE_WIDTHS[index % TITLE_WIDTHS.length] },
              ]}
            />
            <SkeletonBlock
              style={[
                styles.subscriptionMeta,
                { width: META_WIDTHS[index % META_WIDTHS.length] },
              ]}
            />
          </View>
          <SkeletonBlock style={styles.subscriptionMark} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  recommendationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 13,
  },
  recommendationAvatar: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.pill,
  },
  titleBar: {
    height: 15,
    borderRadius: 7.5,
  },
  metaBar: {
    height: 11,
    borderRadius: 5.5,
    marginTop: 7,
  },
  descriptionBar: {
    height: 10,
    borderRadius: 5,
    marginTop: 8,
  },
  actionCircle: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.pill,
  },
  subscriptionCard: {
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  subscriptionRow: {
    height: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  subscriptionAvatar: {
    width: 54,
    height: 54,
    borderRadius: RADIUS.pill,
  },
  subscriptionTitle: {
    height: 15,
    borderRadius: 7.5,
  },
  subscriptionMeta: {
    height: 10,
    borderRadius: 5,
    marginTop: 7,
  },
  subscriptionMark: {
    width: 26,
    height: 26,
    borderRadius: RADIUS.pill,
  },
});