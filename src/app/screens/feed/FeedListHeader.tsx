import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VideoItem } from '@/src/core/library';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { useI18n } from '@/src/app/i18n/useI18n';
import { categoryLabel } from '@/src/app/format';
import { formatPercent, relativeTime } from '@/src/app/format';
import { FONT_SIZE, FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { withAlpha } from '@/src/ui/theme/useTheme';
import { Chip, SectionTitle, IconButton, pressFeedback } from '@/src/ui/components/index';

export type FeedCategory = { id: string; labelKey: AppKey; queries: string[] };

export function FeedListHeader({
  watching,
  historyById,
  categories,
  updatedAt,
  layoutIcon,
  layoutLabel,
  onToggleLayout,
  onOpenVideo,
  onOpenCategory,
}: {
  watching: VideoItem[];
  historyById: Map<string, { progress: number; resumeAt?: number }>;
  categories: FeedCategory[];
  updatedAt?: number;
  layoutIcon: keyof typeof Ionicons.glyphMap;
  layoutLabel: string;
  onToggleLayout: () => void;
  onOpenVideo: (video: VideoItem) => void;
  onOpenCategory: (category: FeedCategory) => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <View>
      {watching.length > 0 ? (
        <View>
          <SectionTitle title={t('feed.continueWatching')} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.watchingRow}
          >
            {watching.map((item) => {
              const entry = historyById.get(item.videoId);
              const percent = formatPercent(entry?.progress ?? 0);
              const remaining =
                item.duration && entry?.progress
                  ? Math.max(1, Math.round((item.duration * (1 - entry.progress)) / 60))
                  : null;
              return (
                <Pressable
                  key={item.videoId}
                  onPress={() => onOpenVideo(item)}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y.continueWatchingCard', {
                    title: item.title,
                    percent,
                  })}
                  style={({ pressed }) => [
                    styles.watchingCard,
                    { backgroundColor: theme.colors.card },
                    pressFeedback(pressed, 0.98),
                  ]}
                >
                  <View style={[styles.watchingThumb, { backgroundColor: theme.colors.skeleton }]}>
                    {item.thumbnail ? (
                      <Image
                        source={{ uri: item.thumbnail }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                    ) : null}
                    {remaining !== null ? (
                      <View
                        style={[styles.watchingPill, { backgroundColor: theme.colors.overlay }]}
                      >
                        <Ionicons name="play" size={11} color="#FFFFFF" />
                        <View
                          style={[
                            styles.watchingMiniTrack,
                            { backgroundColor: withAlpha('#FFFFFF', 0.3) },
                          ]}
                        >
                          <View
                            style={[
                              styles.watchingMiniFill,
                              { width: `${percent}%`, backgroundColor: theme.colors.primary },
                            ]}
                          />
                        </View>
                        <Text style={[styles.watchingPillText, { color: '#FFFFFF' }]}>
                          {t('feed.remainingMinutes', { count: remaining })}
                        </Text>
                      </View>
                    ) : (
                      <View
                        style={[styles.watchingTrack, { backgroundColor: theme.colors.border }]}
                      >
                        <View
                          style={[
                            styles.watchingFill,
                            { width: `${percent}%`, backgroundColor: theme.colors.primary },
                          ]}
                        />
                      </View>
                    )}
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[styles.watchingTitle, { color: theme.colors.text }]}
                  >
                    {item.title}
                  </Text>
                  <Text style={[styles.watchingMeta, { color: theme.colors.textTertiary }]}>
                    {t('feed.watchedPercent', { percent })}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      {categories.length > 0 ? (
        <View style={styles.chipsRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {categories.map((category) => (
              <Chip
                key={category.id}
                label={categoryLabel(category.id, category.labelKey, t)}
                accessibilityLabel={t('a11y.recommendedChannel', {
                  title: categoryLabel(category.id, category.labelKey, t),
                })}
                onPress={() => onOpenCategory(category)}
              />
            ))}
          </ScrollView>
          <IconButton
            icon={layoutIcon}
            label={layoutLabel}
            onPress={onToggleLayout}
            style={styles.layoutButton}
          />
        </View>
      ) : null}
      {updatedAt ? (
        <Text style={[styles.updated, { color: theme.colors.textTertiary }]}>
          {t('feed.updatedAt', { time: relativeTime(updatedAt, t) })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chipsRow: { flexDirection: 'row', alignItems: 'center' },
  chips: { gap: 8, paddingBottom: 4, paddingLeft: 20, paddingRight: 52 },
  layoutButton: { marginRight: 8 },
  watchingRow: { gap: 12, paddingBottom: 4, paddingHorizontal: 20 },
  watchingCard: {
    width: 240,
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 10,
    gap: 6,
  },
  watchingThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  watchingPill: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  watchingMiniTrack: { width: 44, height: 3, borderRadius: 2, overflow: 'hidden' },
  watchingMiniFill: { height: 3, borderRadius: 2 },
  watchingPillText: { fontSize: FONT_SIZE.caption, fontVariant: ['tabular-nums'] },
  watchingTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  watchingFill: { height: 3 },
  watchingTitle: { fontSize: 13.5, fontWeight: FONT_WEIGHT.semibold, lineHeight: 18 },
  watchingMeta: { fontSize: 11.5, fontVariant: ['tabular-nums'] },
  updated: { fontSize: FONT_SIZE.small, marginTop: 10, marginBottom: 2, paddingHorizontal: 20 },
});
