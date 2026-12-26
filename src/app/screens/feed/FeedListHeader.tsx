import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VideoItem } from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { categoryLabel } from '@/src/app/format';
import { formatPercent, relativeTime } from '@/src/app/format';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Chip, SectionTitle, pressFeedback } from '@/src/ui/components/index';

export type FeedCategory = { id: string; label: string; queries: string[] };

export function FeedListHeader({
  watching,
  historyById,
  categories,
  updatedAt,
  onOpenVideo,
  onOpenCategory,
}: {
  watching: VideoItem[];
  historyById: Map<string, { progress: number; resumeAt?: number }>;
  categories: FeedCategory[];
  updatedAt?: number;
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
                    { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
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
                    <View style={[styles.watchingTrack, { backgroundColor: theme.colors.border }]}>
                      <View
                        style={[
                          styles.watchingFill,
                          { width: `${percent}%`, backgroundColor: theme.colors.primary },
                        ]}
                      />
                    </View>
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
        <View>
          <SectionTitle title={t('feed.recommendedChannels')} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {categories.map((category) => (
              <Chip
                key={category.id}
                label={categoryLabel(category.id, category.label, t)}
                accessibilityLabel={t('a11y.recommendedChannel', {
                  title: categoryLabel(category.id, category.label, t),
                })}
                onPress={() => onOpenCategory(category)}
              />
            ))}
          </ScrollView>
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
  chips: { gap: 8, paddingBottom: 4 },
  watchingRow: { gap: 12, paddingBottom: 4 },
  watchingCard: {
    width: 190,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 6,
  },
  watchingThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 10,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  watchingTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  watchingFill: { height: 3 },
  watchingTitle: { fontSize: 13, fontWeight: '700', lineHeight: 17 },
  watchingMeta: { fontSize: 11.5, fontVariant: ['tabular-nums'] },
  updated: { fontSize: 12, marginTop: 10, marginBottom: 2 },
});
