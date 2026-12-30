import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VideoItem } from '@/src/core/library';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { useI18n } from '@/src/app/i18n/useI18n';
import { categoryLabel, relativeTime } from '@/src/app/format';
import { FONT_SIZE } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Chip, SectionTitle, IconButton } from '@/src/ui/components/index';
import { WatchingStackDeck } from './WatchingStackDeck';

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
  onLongPressVideo,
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
  onLongPressVideo?: (video: VideoItem) => void;
  onOpenCategory: (category: FeedCategory) => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <View>
      {watching.length > 0 ? (
        <View>
          <SectionTitle title={t('feed.continueWatching')} />
          <WatchingStackDeck
            watching={watching}
            historyById={historyById}
            onOpenVideo={onOpenVideo}
            onLongPressVideo={onLongPressVideo}
          />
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
  updated: { fontSize: FONT_SIZE.small, marginTop: 10, marginBottom: 2, paddingHorizontal: 20 },
});
