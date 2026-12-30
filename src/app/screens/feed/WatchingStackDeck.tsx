import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { VideoItem } from '@/src/core/library';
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
 * 首页「继续观看」叠放卡：整宽行式主卡（左 16:9 缩略图 + 右标题/进度 pill），
 * 背后 2 层右下错位幽灵层表达“后面还有”。幽灵层不响应触摸、不进入读屏。
 */
export function WatchingStackDeck({
  watching,
  historyById,
  onOpenVideo,
  onLongPressVideo,
}: {
  watching: VideoItem[];
  historyById: Map<string, WatchingEntry>;
  onOpenVideo: (video: VideoItem) => void;
  onLongPressVideo?: (video: VideoItem) => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  if (watching.length === 0) return null;

  const item = watching[0];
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

  const ghosts = Array.from({ length: GHOST_LAYERS }, (_, i) => ({
    testID: `watching-ghost-${i + 1}`,
    top: space(i === 0 ? 1.5 : 3),
    left: space(i === 0 ? 1 : 2),
  }));

  return (
    <View style={styles.stackWrap} pointerEvents="box-none">
      <View style={styles.cardLayer}>
        {ghosts.map((ghost) => (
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
        ))}
        <Pressable
          testID="watching-main-card"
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
            <Text numberOfLines={2} style={[styles.title, { color: theme.colors.text }]}>
              {item.title}
            </Text>
            {remaining !== null ? (
              <View style={[styles.pill, { backgroundColor: theme.colors.overlay }]}>
                <Ionicons name="play" size={11} color="#FFFFFF" />
                <View style={[styles.miniTrack, { backgroundColor: withAlpha('#FFFFFF', 0.3) }]}>
                  <View
                    style={[
                      styles.miniFill,
                      { width: `${percent}%`, backgroundColor: theme.colors.primary },
                    ]}
                  />
                </View>
                <Text style={[styles.pillText, { color: '#FFFFFF' }]}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  stackWrap: {
    position: 'relative',
    paddingHorizontal: 20,
    paddingTop: space(1),
    paddingRight: space(2),
    paddingBottom: space(3),
  },
  cardLayer: { position: 'relative' },
  ghost: {
    position: 'absolute',
    borderRadius: RADIUS.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  mainCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(3),
    borderRadius: RADIUS.card,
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
