import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_SIZE, FONT_WEIGHT, space } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { IconButton } from '@/src/ui/components/index';

export type FeedTopBarProps = {
  /** 0 = 顶部展开态，1 = 上滑收起态（驱动透明度交叉渐隐）。 */
  collapse: Animated.AnimatedInterpolation<number>;
  /** 是否已越过收起阈值（用于读屏层显隐，避免双态按钮同时进入焦点树）。 */
  collapsed: boolean;
  onOpenFavorites: () => void;
  onOpenHistory: () => void;
  onOpenSearch: () => void;
};

/**
 * 首页全宽吸顶头部：展开态大标题 + 收藏/历史/搜索快捷入口；
 * 上滑后交叉渐隐为紧凑小条（小标题 + 同一组图标按钮），回顶恢复。
 * 背景与页面底色连续、全宽无硬边；头部之外的卡片文本不随滚动缩放。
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

  const expandedOpacity = collapse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const compactOpacity = collapse;

  const actions = (
    <View style={styles.actions}>
      <IconButton icon="heart-outline" label={t('a11y.openFavorites')} onPress={onOpenFavorites} />
      <IconButton icon="time-outline" label={t('a11y.openHistory')} onPress={onOpenHistory} />
      <IconButton icon="search-outline" label={t('feed.emptyAction')} onPress={onOpenSearch} />
    </View>
  );

  return (
    <Animated.View
      style={[
        styles.topBar,
        { paddingTop: insets.top + space(2), backgroundColor: theme.colors.background },
      ]}
    >
      <Animated.View
        accessibilityElementsHidden={collapsed}
        importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
        style={[styles.row, styles.expandedRow, { opacity: expandedOpacity }]}
      >
        <Text accessibilityRole="header" style={[styles.titleBig, { color: theme.colors.text }]}>
          {t('feed.title')}
        </Text>
        {actions}
      </Animated.View>
      <Animated.View
        accessibilityElementsHidden={!collapsed}
        importantForAccessibility={!collapsed ? 'no-hide-descendants' : 'auto'}
        style={[styles.row, styles.compactRow, { opacity: compactOpacity }]}
      >
        <Text style={[styles.titleSmall, { color: theme.colors.text }]}>{t('feed.title')}</Text>
        {actions}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingBottom: space(1),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  expandedRow: { minHeight: 48, paddingHorizontal: space(5) },
  compactRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: space(1),
    minHeight: 44,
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
