import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import type { VideoItem } from '@/src/core/library';
import type { TriggerRef } from '@/src/app/a11y/triggerRefs';
import { formatPercent } from '@/src/app/format';
import { FONT_SIZE, FONT_WEIGHT, RADIUS, space } from '@/src/core/foundation/tokens';
import { selectionHaptic } from '@/src/app/platform/haptics';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme, withAlpha } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

export type WatchingEntry = { progress: number; resumeAt?: number };

/** 已看百分比（0-100 整数，钳制 0..100）。 */
export function watchedPercent(progress?: number): number {
  return formatPercent(progress ?? 0);
}

/**
 * 剩余分钟数：无 duration / 无进度时返回 null（退化为已看百分比兜底）；
 * 有剩余时长时最少显示 1 分钟。
 */
export function remainingMinutes(duration?: number, progress?: number): number | null {
  if (!duration || duration <= 0 || progress === undefined || progress === null || progress <= 0) {
    return null;
  }
  return Math.max(1, Math.round((duration * (1 - progress)) / 60));
}

/** 固定叠放幽灵层数（Trancy 参考：始终 2 层，不随条目增多）。 */
const GHOST_LAYERS = 2;

/**
 * 首页「继续观看」横滑叠放卡：整宽行式卡片（左 16:9 缩略图 + 右标题/进度 pill），
 * 横向分页吸附滑动；当前卡背后 2 层右下错位幽灵层表达“后面还有”。
 * 幽灵层不响应触摸、不进入读屏；非当前页整页隐藏于焦点树且不响应触摸。
 */
export function WatchingStackDeck({
  watching,
  historyById,
  onOpenVideo,
  onLongPressVideo,
  triggerRefFor,
}: {
  watching: VideoItem[];
  historyById: Map<string, WatchingEntry>;
  onOpenVideo: (video: VideoItem) => void;
  onLongPressVideo?: (video: VideoItem) => void;
  triggerRefFor?: (videoId: string) => TriggerRef;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  // 横向 ScrollView 内的百分比宽度在 Android 上会按未约束的滚动内容测量，
  // 导致分页宽错位；这里用视口实测宽度固定每页宽度，保证 pagingEnabled 精准吸附。
  const [pageWidth, setPageWidth] = useState<number | null>(null);

  if (watching.length === 0) return null;

  const safeIndex = Math.min(activeIndex, watching.length - 1);

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0 && width !== pageWidth) setPageWidth(width);
  };

  const handleMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    const width = pageWidth ?? layoutMeasurement.width ?? 1;
    const next = Math.round(contentOffset.x / width);
    if (next >= 0 && next < watching.length) setActiveIndex(next);
  };

  const renderPage = (item: VideoItem, index: number) => {
    const active = index === safeIndex;
    const entry = historyById.get(item.videoId);
    const percent = watchedPercent(entry?.progress);
    const remaining = remainingMinutes(item.duration, entry?.progress);
    const thumbnailFailed = failedIds[item.videoId] === true;
    const thumbnail = item.thumbnail && !thumbnailFailed ? item.thumbnail : undefined;

    const handleLongPress = () => {
      selectionHaptic();
      onLongPressVideo?.(item);
    };

    const label = [
      t('a11y.continueWatchingCard', { title: item.title, percent }),
      remaining !== null ? t('feed.remainingMinutes', { count: remaining }) : '',
    ]
      .filter(Boolean)
      .join('，');

    const ghosts = Array.from({ length: GHOST_LAYERS }, (_, ghostIndex) => ({
      testID: `watching-ghost-${ghostIndex + 1}`,
      top: space(ghostIndex === 0 ? 1.5 : 3),
      left: space(ghostIndex === 0 ? 1 : 2),
    }));

    return (
      <View key={item.videoId} style={[styles.page, pageWidth !== null && { width: pageWidth }]}>
        {active
          ? ghosts.map((ghost) => (
              <View
                key={ghost.testID}
                testID={ghost.testID}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.ghost,
                  {
                    top: ghost.top,
                    left: ghost.left,
                    right: -ghost.left,
                    bottom: -ghost.top,
                    backgroundColor: theme.colors.skeleton,
                    borderColor: theme.colors.border,
                  },
                ]}
              />
            ))
          : null}
        <Pressable
          testID={active ? 'watching-main-card' : `watching-card-page-${index}`}
          ref={(node) => {
            const ref = triggerRefFor?.(item.videoId);
            if (ref) ref.current = node;
          }}
          pointerEvents={active ? 'auto' : 'none'}
          accessibilityElementsHidden={!active}
          importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
          onPress={() => onOpenVideo(item)}
          onLongPress={onLongPressVideo ? handleLongPress : undefined}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityActions={
            onLongPressVideo ? [{ name: 'longPress', label: t('a11y.videoActions') }] : undefined
          }
          onAccessibilityAction={
            onLongPressVideo
              ? (event) => {
                  if (event.nativeEvent.actionName === 'longPress') handleLongPress();
                }
              : undefined
          }
          style={({ pressed }) => [
            styles.mainCard,
            { backgroundColor: theme.colors.card },
            pressFeedback(pressed, 0.98),
          ]}
        >
          <View style={[styles.thumb, { backgroundColor: theme.colors.skeleton }]}>
            {thumbnail ? (
              <Image
                source={{ uri: thumbnail }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                recyclingKey={item.videoId}
                cachePolicy="memory-disk"
                transition={{ duration: 240, effect: 'cross-dissolve' }}
                onError={() => setFailedIds((prev) => ({ ...prev, [item.videoId]: true }))}
              />
            ) : (
              <View style={styles.thumbFallback}>
                <Ionicons name="play-outline" size={22} color={theme.colors.textTertiary} />
              </View>
            )}
            {remaining === null ? (
              <View style={[styles.track, { backgroundColor: theme.colors.border }]}>
                <View
                  style={[
                    styles.trackFill,
                    { width: `${percent}%`, backgroundColor: theme.colors.primary },
                  ]}
                />
              </View>
            ) : null}
          </View>
          <View style={styles.body}>
            <Text
              numberOfLines={2}
              ellipsizeMode="tail"
              style={[styles.title, { color: theme.colors.text }]}
            >
              {item.title}
            </Text>
            {remaining !== null ? (
              <View style={[styles.pill, { backgroundColor: theme.colors.overlay }]}>
                <Ionicons name="play" size={11} color={theme.colors.onOverlay} />
                <View
                  style={[
                    styles.miniTrack,
                    { backgroundColor: withAlpha(theme.colors.onOverlay, 0.3) },
                  ]}
                >
                  <View
                    style={[
                      styles.miniFill,
                      { width: `${percent}%`, backgroundColor: theme.colors.primary },
                    ]}
                  />
                </View>
                <Text style={[styles.pillText, { color: theme.colors.onOverlay }]}>
                  {t('feed.remainingMinutes', { count: remaining })}
                </Text>
              </View>
            ) : (
              <Text style={[styles.meta, { color: theme.colors.textTertiary }]}>
                {t('feed.watchedPercent', { percent })}
              </Text>
            )}
          </View>
        </Pressable>
      </View>
    );
  };

  return (
    <View testID="watching-stack-wrap" style={styles.stackWrap} pointerEvents="box-none">
      <ScrollView
        testID="watching-deck-list"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        directionalLockEnabled
        scrollEventThrottle={16}
        onLayout={handleLayout}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        style={styles.deckList}
        contentContainerStyle={styles.deckContent}
      >
        {watching.map((item, index) => renderPage(item, index))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  stackWrap: {
    position: 'relative',
    paddingHorizontal: space(5),
    paddingTop: space(1),
    paddingBottom: space(3),
  },
  deckList: { flexGrow: 0 },
  deckContent: { flexDirection: 'row' },
  page: { position: 'relative', width: '100%' },
  ghost: {
    position: 'absolute',
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  mainCard: {
    position: 'relative',
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(3),
    borderRadius: 16,
    borderCurve: 'continuous',
  },
  thumb: {
    width: '38%',
    aspectRatio: 16 / 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbFallback: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: space(1.5),
    justifyContent: 'center',
  },
  title: {
    fontSize: FONT_SIZE.body,
    fontWeight: FONT_WEIGHT.semibold,
    lineHeight: 19,
    flexShrink: 1,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1.5),
    paddingHorizontal: space(2),
    paddingVertical: space(1),
    borderRadius: RADIUS.pill,
  },
  miniTrack: { width: 44, height: 3, borderRadius: 2, overflow: 'hidden' },
  miniFill: { height: 3, borderRadius: 2 },
  pillText: { fontSize: FONT_SIZE.caption, fontVariant: ['tabular-nums'] },
  meta: { fontSize: FONT_SIZE.caption, fontVariant: ['tabular-nums'] },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  trackFill: { height: 3 },
});
