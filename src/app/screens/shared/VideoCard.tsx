import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { formatDuration, formatPercent, relativeTime } from '@/src/app/format';
import { selectionHaptic } from '@/src/app/platform/haptics';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';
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
};

const YT_THUMB_BASE = 'https://i.ytimg.com/vi';

function isYoutubeThumb(url: string | undefined): boolean {
  return !!url && /^https?:\/\/(?:i\.ytimg\.com|img\.youtube\.com)/i.test(url);
}

/**
 * 列表场景的封面按显示尺寸请求，不整图缩放：
 * 行卡用 320×180 mqdefault，网格/大图用 480×360 hqdefault；
 * 仅重写 YouTube 域名的封面，自定义封面保持原地址。
 * 历史记录等未存封面地址的条目按 YouTube 视频 ID 推导默认封面（仅展示层兜底）。
 */
function listThumbnail(
  videoId: string,
  thumbnail: string | undefined,
  size: 'mq' | 'hq',
): string | undefined {
  const file = size === 'mq' ? 'mqdefault' : 'hqdefault';
  if (!thumbnail) {
    return /^[A-Za-z0-9_-]{11}$/.test(videoId)
      ? `${YT_THUMB_BASE}/${videoId}/${file}.jpg`
      : undefined;
  }
  if (!isYoutubeThumb(thumbnail) || !videoId) return thumbnail;
  return `${YT_THUMB_BASE}/${videoId}/${file}.jpg`;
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
}: VideoCardProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const duration = formatDuration(video.duration);
  const percent = video.progress ? formatPercent(video.progress) : 0;
  const showMetaDuration = variant === 'row';
  const meta = [
    video.channelTitle,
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

  const rowThumb = listThumbnail(video.videoId, video.thumbnail, 'mq');
  const gridThumb = listThumbnail(video.videoId, video.thumbnail, 'hq');
  const thumb =
    variant === 'row' ? (
      <View
        style={[
          thumbShape === 'square' ? styles.thumbSquare : styles.thumbRow,
          { backgroundColor: theme.colors.skeleton },
        ]}
      >
        {rowThumb ? (
          <Image
            source={{ uri: rowThumb }}
            style={styles.fill}
            contentFit="cover"
            recyclingKey={video.videoId}
          />
        ) : null}
        {progressTrack}
      </View>
    ) : (
      <View
        style={[
          variant === 'large' ? styles.thumbLarge : styles.thumbGrid,
          { backgroundColor: theme.colors.skeleton },
        ]}
      >
        {gridThumb ? (
          <Image
            source={{ uri: gridThumb }}
            style={styles.fill}
            contentFit="cover"
            recyclingKey={video.videoId}
          />
        ) : null}
        {duration ? (
          <View style={[styles.duration, { backgroundColor: theme.colors.overlay }]}>
            <Text style={[styles.durationText, { color: '#FFFFFF' }]}>{duration}</Text>
          </View>
        ) : null}
        {progressTrack}
      </View>
    );

  const body = (
    <View style={variant === 'row' ? styles.bodyRow : styles.bodyColumn}>
      <Text
        style={[styles.title, variant === 'grid' && styles.titleGrid, { color: theme.colors.text }]}
        numberOfLines={variant === 'large' ? 3 : 2}
      >
        {video.title}
      </Text>
      {video.secondaryTitle ? (
        <Text style={[styles.secondary, { color: theme.colors.textSecondary }]} numberOfLines={2}>
          {video.secondaryTitle}
        </Text>
      ) : null}
      {meta ? (
        <Text style={[styles.meta, { color: theme.colors.textTertiary }]} numberOfLines={2}>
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
    <View style={variant === 'grid' ? styles.gridCell : undefined}>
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
            {
              backgroundColor: pressed ? theme.colors.pressed : 'transparent',
              opacity: pressed ? 0.85 : 1,
            },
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
    height: 94,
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
  bodyRow: { flex: 1, gap: 3, paddingRight: 40 },
  bodyColumn: { gap: 3, paddingRight: 40 },
  title: { ...TYPE_SCALE.rowTitle },
  titleGrid: { fontSize: 13.5, lineHeight: 18 },
  secondary: { ...TYPE_SCALE.rowDescription },
  meta: { ...TYPE_SCALE.rowDescription },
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
