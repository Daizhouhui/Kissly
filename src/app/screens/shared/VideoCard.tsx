import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import type { TriggerRef } from '@/src/app/a11y/triggerRefs';
import { formatDuration, formatPercent, relativeTime } from '@/src/app/format';
import { selectionHaptic } from '@/src/app/platform/haptics';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';
import { thumbnailCandidates } from './videoThumb';
import type { VideoAction, VideoActionId } from './videoActions';

export type VideoCardData = {
  videoId: string;
  title: string;
  secondaryTitle?: string;
  channelTitle?: string;
  thumbnail?: string;
  duration?: number;
  progress?: number;
  published?: number;
};

export type VideoCardProps = {
  video: VideoCardData;
  variant?: 'row' | 'grid' | 'large';
  /** row 变体的缩略图形状：宽幅 16:9 或播客方形 */
  thumbShape?: 'wide' | 'square';
  onPress: () => void;
  onMenu?: () => void;
  menuLabel?: string;
  subtitle?: string;
  /** 长按整卡触发动作面板（替代右侧 ⋮ 的主路径）；长按不触发 onPress。 */
  onLongPress?: () => void;
  /** 面板动作集（契约透传给接入卡；为空时不挂长按/无障碍动作）。 */
  actions?: ReadonlyArray<VideoAction>;
  /** 面板动作分发（契约透传给接入卡）。 */
  onAction?: (action: VideoActionId) => void;
  /** 长按面板关闭后焦点回落的卡片 ref（可选，无障碍用）。 */
  triggerRef?: TriggerRef;
};

type ThumbStatus = 'loading' | 'loaded' | 'error';

/**
 * 封面候选降级状态：videoId / 封面地址变化时重置索引与失败态，
 * 避免列表复用时把上一个视频的失败占位带到新卡片。
 */
function useThumbnailState(videoId: string, thumbnail?: string) {
  const candidates = useMemo(() => thumbnailCandidates(videoId, thumbnail), [videoId, thumbnail]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<ThumbStatus>('loading');

  useEffect(() => {
    setIndex(0);
    setStatus('loading');
  }, [videoId, thumbnail]);

  const current =
    candidates.length > 0 ? candidates[Math.min(index, candidates.length - 1)] : undefined;

  const handleError = () => {
    if (index < candidates.length - 1) {
      setIndex(index + 1);
      setStatus('loading');
    } else {
      setStatus('error');
    }
  };
  const handleLoad = () => setStatus('loaded');

  return { current, status, handleError, handleLoad };
}

/**
 * 视频行卡（Trancy 形态）：行式无卡片底，左缩略图 + 右标题/频道/时长·时间；
 * 网格/大图保留缩略图角标时长。观看进度以缩略图底部细条呈现。
 */
export function VideoCard({
  video,
  variant = 'row',
  thumbShape = 'wide',
  onPress,
  onMenu,
  menuLabel,
  subtitle,
  onLongPress,
  triggerRef,
}: VideoCardProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const duration = formatDuration(video.duration);
  const percent = video.progress ? formatPercent(video.progress) : 0;
  const showMetaDuration = variant === 'row';
  const meta = [
    showMetaDuration && duration ? duration : '',
    video.published ? relativeTime(video.published, t) : '',
    subtitle ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
  const label = [
    video.title,
    video.channelTitle,
    showMetaDuration && duration ? duration : '',
    video.published ? relativeTime(video.published, t) : '',
    subtitle ?? '',
    percent > 0 ? t('feed.watchedPercent', { percent }) : '',
  ]
    .filter(Boolean)
    .join('，');

  const {
    current: thumbUri,
    status: thumbStatus,
    handleError: handleThumbError,
    handleLoad: handleThumbLoad,
  } = useThumbnailState(video.videoId, video.thumbnail);
  const showThumbFallback = !thumbUri || thumbStatus === 'error';

  const progressTrack =
    percent > 0 ? (
      <View style={[styles.progressTrack, { backgroundColor: theme.colors.border }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${percent}%`, backgroundColor: theme.colors.primary },
          ]}
        />
      </View>
    ) : null;

  const thumbMedia = (
    <>
      {thumbUri && !showThumbFallback ? (
        <Image
          testID="video-card-thumb"
          source={{ uri: thumbUri }}
          style={styles.fill}
          contentFit="cover"
          recyclingKey={video.videoId}
          transition={{ duration: 250, skipOnCacheHit: 'all' }}
          cachePolicy="memory-disk"
          onLoad={handleThumbLoad}
          onError={handleThumbError}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : null}
      {showThumbFallback ? (
        <View
          testID="video-card-thumb-fallback"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.thumbFallback}
        >
          <Ionicons name="film-outline" size={26} color={theme.colors.textTertiary} />
        </View>
      ) : null}
    </>
  );

  const thumb =
    variant === 'row' ? (
      <View
        style={[
          thumbShape === 'square' ? styles.thumbSquare : styles.thumbRow,
          { backgroundColor: theme.colors.skeleton },
        ]}
      >
        {thumbMedia}
        {progressTrack}
      </View>
    ) : (
      <View
        style={[
          variant === 'large' ? styles.thumbLarge : styles.thumbGrid,
          { backgroundColor: theme.colors.skeleton },
        ]}
      >
        {thumbMedia}
        {duration ? (
          <View style={[styles.duration, { backgroundColor: theme.colors.overlay }]}>
            <Text style={[styles.durationText, { color: theme.colors.onOverlay }]}>{duration}</Text>
          </View>
        ) : null}
        {progressTrack}
      </View>
    );

  const isGrid = variant === 'grid';
  const isLarge = variant === 'large';
  const titleLines = isLarge ? 3 : 2;
  const secondaryLines = isGrid ? 1 : 2;
  const metaLines = isGrid ? 1 : 2;

  const body = (
    <View
      style={[
        variant === 'row' ? styles.bodyRow : styles.bodyColumn,
        onMenu ? styles.bodyWithMenu : null,
      ]}
    >
      <Text
        style={[
          styles.title,
          isGrid && styles.titleGrid,
          isLarge && styles.titleLarge,
          { color: theme.colors.text },
        ]}
        numberOfLines={titleLines}
        ellipsizeMode="tail"
      >
        {video.title}
      </Text>
      {video.secondaryTitle ? (
        <Text
          style={[
            styles.secondary,
            isGrid && styles.secondaryGrid,
            { color: theme.colors.textSecondary },
          ]}
          numberOfLines={secondaryLines}
          ellipsizeMode="tail"
        >
          {video.secondaryTitle}
        </Text>
      ) : null}
      {video.channelTitle ? (
        <Text
          style={[
            styles.channel,
            isGrid && styles.channelGrid,
            { color: theme.colors.textSecondary },
          ]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {video.channelTitle}
        </Text>
      ) : null}
      {meta ? (
        <Text
          style={[styles.meta, isGrid && styles.metaGrid, { color: theme.colors.textTertiary }]}
          numberOfLines={metaLines}
          ellipsizeMode="tail"
        >
          {meta}
        </Text>
      ) : null}
    </View>
  );

  const handleLongPress = () => {
    selectionHaptic();
    onLongPress?.();
  };

  return (
    <View
      ref={(node) => {
        if (triggerRef) triggerRef.current = node;
      }}
      style={variant === 'grid' ? styles.gridCell : undefined}
    >
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress ? handleLongPress : undefined}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={
          onLongPress ? [{ name: 'longPress', label: t('a11y.videoActions') }] : undefined
        }
        onAccessibilityAction={
          onLongPress
            ? (event) => {
                if (event.nativeEvent.actionName === 'longPress') handleLongPress();
              }
            : undefined
        }
        style={({ pressed }) => [
          variant === 'row' ? styles.row : styles.column,
          pressFeedback(pressed, 0.98),
        ]}
      >
        {thumb}
        {body}
      </Pressable>
      {onMenu ? (
        <Pressable
          onPress={onMenu}
          accessibilityRole="button"
          accessibilityLabel={menuLabel ?? t('a11y.more')}
          hitSlop={6}
          style={({ pressed }) => [
            styles.menu,
            { backgroundColor: pressed ? theme.colors.pressed : 'transparent' },
            pressFeedback(pressed, 0.97),
          ]}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 10 },
  column: { gap: 8 },
  gridCell: { width: '48.5%' },
  thumbRow: {
    width: 168,
    aspectRatio: 16 / 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbSquare: {
    width: 108,
    height: 108,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbGrid: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbLarge: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 18,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  fill: { width: '100%', height: '100%' },
  thumbFallback: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
  },
  durationText: { fontSize: 10.5, fontWeight: FONT_WEIGHT.bold, fontVariant: ['tabular-nums'] },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  progressFill: { height: 3 },
  bodyRow: { flex: 1, gap: 3 },
  bodyColumn: { gap: 3 },
  // 仅实际渲染右上角 ⋮ 更多按钮（onMenu 存在）时为按钮预留 40dp 右内边距。
  bodyWithMenu: { paddingRight: 40 },
  title: { ...TYPE_SCALE.rowTitle, flexShrink: 1 },
  titleGrid: { fontSize: 14, fontWeight: FONT_WEIGHT.semibold, lineHeight: 19 },
  titleLarge: { fontSize: 17, fontWeight: FONT_WEIGHT.semibold, lineHeight: 24 },
  secondary: { ...TYPE_SCALE.rowDescription, flexShrink: 1 },
  secondaryGrid: { fontSize: 12.5, lineHeight: 17 },
  channel: { ...TYPE_SCALE.rowDescription, flexShrink: 1 },
  channelGrid: { fontSize: 12.5, lineHeight: 17 },
  meta: { fontSize: 12.5, lineHeight: 17, flexShrink: 1 },
  metaGrid: { fontSize: 12, lineHeight: 16 },
  menu: {
    position: 'absolute',
    right: 0,
    top: 8,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
