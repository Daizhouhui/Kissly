import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { asHref } from '@/src/app/nav/routes';
import { useTheme } from '@/src/ui/theme/useTheme';
import { EmptyState, NavHeader, SearchField } from '@/src/ui/components/index';
import { useSettingsSearch, type SettingsSearchItem } from './useSettingsSearch';

type SearchRow =
  | { type: 'header'; key: string; title: string }
  | { type: 'result'; key: string; item: SettingsSearchItem };

export default function SettingsSearchScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const results = useSettingsSearch(query);
  const trimmed = query.trim();

  const rows = useMemo(() => {
    const out: SearchRow[] = [];
    let lastSection = '';
    for (const item of results) {
      if (item.sectionLabel !== lastSection) {
        lastSection = item.sectionLabel;
        out.push({ type: 'header', key: `header:${lastSection}`, title: lastSection });
      }
      out.push({ type: 'result', key: item.key, item });
    }
    return out;
  }, [results]);

  const header = (
    <View style={styles.headerBlock}>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('settings.searchPlaceholder')}
        accessibilityLabel={t('settings.searchLabel')}
        clearLabel={t('settings.searchClear')}
        autoFocus
      />
      <Text style={[styles.hint, { color: theme.colors.textTertiary }]}>
        {trimmed
          ? t('settings.searchResultCount', { count: results.length })
          : t('settings.searchHint')}
      </Text>
    </View>
  );

  const renderRow = ({ item: row }: { item: SearchRow }) => {
    if (row.type === 'header') {
      return (
        <Text
          accessibilityRole="header"
          style={[styles.sectionHeader, { color: theme.colors.textSecondary }]}
        >
          {row.title}
        </Text>
      );
    }
    const item = row.item;
    return (
      <Pressable
        onPress={() => router.push(asHref(item.route))}
        accessibilityRole="button"
        accessibilityLabel={t('a11y.searchResultRow', {
          label: item.label,
          section: item.sectionLabel,
          value: item.valueLabel,
        })}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: pressed ? theme.colors.pressed : theme.colors.card,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.rowTexts}>
          <Text numberOfLines={1} style={[styles.rowLabel, { color: theme.colors.text }]}>
            {item.label}
          </Text>
          <Text numberOfLines={1} style={[styles.rowMeta, { color: theme.colors.textTertiary }]}>
            {t('settings.searchCurrent', { value: item.valueLabel })}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
      </Pressable>
    );
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      <NavHeader title={t('settings.searchTitle')} onBack={() => router.back()} />
      {trimmed && results.length === 0 ? (
        <View style={styles.flex}>
          {header}
          <EmptyState
            icon="search-outline"
            title={t('settings.searchEmptyTitle')}
            body={t('settings.searchEmptyBody')}
            actionLabel={t('settings.searchClear')}
            onAction={() => setQuery('')}
          />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          renderItem={renderRow}
          contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  listContent: { paddingHorizontal: 16, maxWidth: 720, width: '100%', alignSelf: 'center' },
  headerBlock: { gap: 8, paddingTop: 8, paddingBottom: 10 },
  hint: { ...TYPE_SCALE.fieldHelper },
  sectionHeader: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 8,
    minHeight: 60,
  },
  rowTexts: { flex: 1 },
  rowLabel: { ...TYPE_SCALE.rowTitle, fontWeight: FONT_WEIGHT.bold },
  rowMeta: { ...TYPE_SCALE.rowDescription, marginTop: 3 },
});
