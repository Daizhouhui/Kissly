import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { FONT_SIZE, FONT_WEIGHT, RADIUS, space } from '@/src/core/foundation/tokens';
import { useTheme, withAlpha } from '@/src/ui/theme/useTheme';
import { IconButton } from '@/src/ui/components/index';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

/** 展开态头部分段尺寸（dp），列表 / plainBody 占位高度据此计算。 */
export const FEED_TOPBAR = {
  titleRowHeight: 48,
  pillRowHeight: 52,
  compactRowHeight: 44,
  pillGap: space(2),
  paddingBottom: space(1),
  /** 折叠背罩紧凑行下方的渐隐尾段（dp）。 */
  scrimTail: space(3),
} as const;

/** 展开态头部总占位高度（含安全区顶距）。 */
export function feedTopBarExpandedHeight(insetTop: number): number {
  return (
    insetTop +
    space(2) +
    FEED_TOPBAR.titleRowHeight +
    FEED_TOPBAR.pillGap +
    FEED_TOPBAR.pillRowHeight +
    FEED_TOPBAR.paddingBottom
  );
}

export type FeedTopBarProps = {
  /** 0 = 顶部展开态，1 = 上滑收起态（驱动透明度交叉渐隐）。 */
  collapse: SharedValue<number>;
  /** 是否已越过收起阈值（用于读屏层显隐，避免双态按钮同时进入焦点树）。 */
  collapsed: boolean;
  onOpenFavorites: () => void;
  onOpenHistory: () => void;
  onOpenSearch: () => void;
};

/**
 * 首页全宽吸顶头部：根层透明叠在 RootBackground 氛围渐变上，无实色色块分界。
 * 展开态：大标题 + 收藏/历史图标，下方整宽搜索 pill（跳搜索/添加订阅入口）；
 * 上滑后交叉渐隐为紧凑小条（小标题 + 收藏/历史/搜索图标钮），回顶恢复。
 * 双态通过 `collapsed` 控制读屏元素显隐，动画仅驱动 opacity（原生驱动），不每帧 setState。
 */
export function FeedTopBar({
  collapse,
  collapsed,
  onOpenFavorites,
  onOpenHistory,
  onOpenSearch,
}: FeedTopBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();

  const expandedStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion
      ? collapsed
        ? 0
        : 1
      : interpolate(collapse.value, [0, 1], [1, 0], 'clamp'),
  }));
  const compactStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? (collapsed ? 1 : 0) : collapse.value,
  }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? (collapsed ? 1 : 0) : collapse.value,
  }));
  const scrimPlateauHeight = insets.top + FEED_TOPBAR.pillGap + FEED_TOPBAR.compactRowHeight;
  const scrimHeight = scrimPlateauHeight + FEED_TOPBAR.scrimTail;
  // 平台段（安全区 + 紧凑行）保持近实底，仅最底部 tail 段渐隐到透明。
  const scrimPlateauFrac = scrimPlateauHeight / scrimHeight;

  const expandedActions = (
    <View style={styles.actions}>
      <IconButton icon="heart-outline" label={t('a11y.openFavorites')} onPress={onOpenFavorites} />
      <IconButton icon="time-outline" label={t('a11y.openHistory')} onPress={onOpenHistory} />
    </View>
  );

  const compactActions = (
    <View style={styles.actions}>
      <IconButton icon="heart-outline" label={t('a11y.openFavorites')} onPress={onOpenFavorites} />
      <IconButton icon="time-outline" label={t('a11y.openHistory')} onPress={onOpenHistory} />
      <IconButton icon="search-outline" label={t('a11y.searchChannel')} onPress={onOpenSearch} />
    </View>
  );

  return (
    <View
      testID="feed-topbar"
      pointerEvents="box-none"
      style={[styles.topBar, { paddingTop: insets.top + space(2) }]}
    >
      <Reanimated.View
        testID="feed-topbar-scrim"
        pointerEvents="none"
        style={[styles.scrim, scrimStyle, { height: scrimHeight }]}
      >
        <LinearGradient
          colors={[
            withAlpha(theme.colors.background, 0.98),
            withAlpha(theme.colors.background, 0.96),
            withAlpha(theme.colors.background, 0),
          ]}
          locations={[0, scrimPlateauFrac, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Reanimated.View>
      <Reanimated.View
        testID="feed-topbar-expanded"
        accessibilityElementsHidden={collapsed}
        importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
        pointerEvents={collapsed ? 'none' : 'auto'}
        style={[styles.expanded, expandedStyle]}
      >
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[styles.titleBig, { color: theme.colors.text }]}>
            {t('feed.title')}
          </Text>
          {expandedActions}
        </View>
        <Pressable
          testID="feed-search-pill"
          accessibilityRole="button"
          accessibilityLabel={t('a11y.searchChannel')}
          onPress={onOpenSearch}
          style={({ pressed }) => [
            styles.pill,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            pressFeedback(pressed, 0.98),
          ]}
        >
          <Ionicons name="search-outline" size={18} color={theme.colors.textTertiary} />
          <Text numberOfLines={1} style={[styles.pillText, { color: theme.colors.textTertiary }]}>
            {t('feed.search')}
          </Text>
        </Pressable>
      </Reanimated.View>
      <Reanimated.View
        testID="feed-topbar-compact"
        accessibilityElementsHidden={!collapsed}
        importantForAccessibility={!collapsed ? 'no-hide-descendants' : 'auto'}
        pointerEvents={collapsed ? 'auto' : 'none'}
        style={[styles.compact, compactStyle, { top: insets.top + FEED_TOPBAR.pillGap }]}
      >
        <Text style={[styles.titleSmall, { color: theme.colors.text }]}>{t('feed.title')}</Text>
        {compactActions}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingBottom: FEED_TOPBAR.paddingBottom,
  },
  expanded: {
    gap: FEED_TOPBAR.pillGap,
    paddingHorizontal: space(5),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: FEED_TOPBAR.titleRowHeight,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: FEED_TOPBAR.pillRowHeight,
    paddingHorizontal: space(3),
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: { flex: 1, fontSize: FONT_SIZE.callout },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  compact: {
    position: 'absolute',
    left: 0,
    right: 0,
    minHeight: FEED_TOPBAR.compactRowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space(5),
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space(1), marginLeft: 'auto' },
  titleBig: {
    fontSize: 34,
    fontWeight: FONT_WEIGHT.heavy,
    letterSpacing: -0.8,
    flex: 1,
  },
  titleSmall: { fontSize: FONT_SIZE.title, fontWeight: FONT_WEIGHT.semibold, flex: 1 },
});
