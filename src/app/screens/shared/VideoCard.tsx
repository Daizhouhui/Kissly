import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LIGHT_COLORS } from '@/src/core/foundation';
import { useI18n } from '@/src/app/i18n/useI18n';
import { formatDuration, formatPercent, relativeTime } from '@/src/app/format';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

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
  onPress: () => void;
  onMenu?: () => void;
  menuLabel?: string;
  subtitle?: string;
};

export function VideoCard({
  video,
  variant = 'row',
  onPress,
  onMenu,
  menuLabel,
  subtitle,
}: VideoCardProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const duration = formatDuration(video.duration);
  const percent = video.progress ? formatPercent(video.progress) : 0;
  const meta = [
    video.channelTitle,
    video.published ? relativeTime(video.published, t) : '',
    subtitle ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
  const label = [
    video.title,
    video.channelTitle,
    percent > 0 ? t('feed.watchedPercent', { percent }) : '',
  ]
    .filter(Boolean)
    .join('，');

  const thumb =
    variant === 'row' ? (
      <View style={[styles.thumbRow, { backgroundColor: theme.colors.skeleton }]}>
        {video.thumbnail ? (
          <Image source={{ uri: video.thumbnail }} style={styles.fill} contentFit="cover" />
        ) : null}
        {duration ? (
          <View style={[styles.duration, { backgroundColor: theme.colors.overlay }]}>
            <Text style={[styles.durationText, { color: LIGHT_COLORS.onPrimary }]}>{duration}</Text>
          </View>
        ) : null}
        {percent > 0 ? (
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.border }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${percent}%`, backgroundColor: theme.colors.primary },
              ]}
            />
          </View>
        ) : null}
      </View>
    ) : (
      <View
        style={[
          variant === 'large' ? styles.thumbLarge : styles.thumbGrid,
          { backgroundColor: theme.colors.skeleton },
        ]}
      >
        {video.thumbnail ? (
          <Image source={{ uri: video.thumbnail }} style={styles.fill} contentFit="cover" />
        ) : null}
        {duration ? (
          <View style={[styles.duration, { backgroundColor: theme.colors.overlay }]}>
            <Text style={[styles.durationText, { color: LIGHT_COLORS.onPrimary }]}>{duration}</Text>
          </View>
        ) : null}
        {percent > 0 ? (
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.border }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${percent}%`, backgroundColor: theme.colors.primary },
              ]}
            />
          </View>
        ) : null}
      </View>
    );

  const body = (
    <View style={variant === 'row' ? styles.bodyRow : styles.bodyColumn}>
      <Text
        style={[styles.title, variant === 'grid' && styles.titleGrid, { color: theme.colors.text }]}
        numberOfLines={variant === 'row' ? 2 : 3}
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

  return (
    <View style={variant === 'grid' ? styles.gridCell : undefined}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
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
          hitSlop={4}
          style={({ pressed }) => [
            styles.menu,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Ionicons name="ellipsis-vertical" size={16} color={theme.colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 },
  column: { gap: 8 },
  gridCell: { width: '48.5%' },
  thumbRow: {
    width: 128,
    height: 72,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbGrid: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbLarge: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 14,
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
  durationText: { fontSize: 10.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  progressFill: { height: 3 },
  bodyRow: { flex: 1, gap: 3 },
  bodyColumn: { gap: 3 },
  title: { fontSize: 14.5, fontWeight: '700', lineHeight: 19 },
  titleGrid: { fontSize: 13.5, lineHeight: 18 },
  secondary: { fontSize: 12.5, lineHeight: 17 },
  meta: { fontSize: 11.5, lineHeight: 16 },
  menu: {
    position: 'absolute',
    right: 0,
    top: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
