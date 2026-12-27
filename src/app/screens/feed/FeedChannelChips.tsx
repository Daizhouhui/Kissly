import { ScrollView, StyleSheet } from 'react-native';
import type { Subscription } from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { Chip } from '@/src/ui/components/index';

export function FeedChannelChips({
  subscriptions,
  selected,
  onSelect,
}: {
  subscriptions: Subscription[];
  selected: string | null;
  onSelect: (channelId: string | null) => void;
}) {
  const { t } = useI18n();
  if (subscriptions.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.chips}
    >
      <Chip
        label={t('feed.channelFilterAll')}
        selected={selected === null}
        accessibilityLabel={t('a11y.channelChipAll')}
        onPress={() => onSelect(null)}
      />
      {subscriptions.map((item) => {
        const active = selected === item.channelId;
        return (
          <Chip
            key={item.channelId}
            label={item.title}
            selected={active}
            accessibilityLabel={t('a11y.channelChip', { title: item.title })}
            onPress={() => onSelect(active ? null : item.channelId)}
          />
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0 },
  chips: { paddingHorizontal: 16, paddingVertical: 8, gap: 8, alignItems: 'center' },
});
