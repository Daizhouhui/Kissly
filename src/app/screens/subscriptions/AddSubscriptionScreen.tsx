import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT_SIZE, FONT_WEIGHT, RADIUS, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { buildCategories, profileFor } from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { kv, subscriptions, useSetting } from '@/src/app/runtime/services';
import { asHref, channelHref } from '@/src/app/nav/routes';
import { presentError } from '@/src/app/errors/presentError';
import { categoryLabel } from '@/src/app/format';
import { searchChannels, type ChannelSearchResult } from '@/src/app/facades/youtubeFacade';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Chip,
  EmptyState,
  ErrorState,
  NavHeader,
  SearchField,
  SkeletonList,
} from '@/src/ui/components/index';
import { ChannelAvatar } from '@/src/app/screens/shared/ChannelAvatar';

const SEARCH_HISTORY_KEY = 'search-history';
const HISTORY_LIMIT = 12;

function mergeChannels(lists: ChannelSearchResult[][]): ChannelSearchResult[] {
  const map = new Map<string, ChannelSearchResult>();
  for (const list of lists) {
    for (const item of list) {
      if (!item.channelId || map.has(item.channelId)) continue;
      map.set(item.channelId, item);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (b.subscriberCountValue ?? 0) - (a.subscriberCountValue ?? 0),
  );
}

export default function AddSubscriptionScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q.trim() : '';
  const learningLang = useSetting('learningLang');
  const categories = useMemo(() => buildCategories(learningLang), [learningLang]);
  const profile = useMemo(() => profileFor(learningLang), [learningLang]);

  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('all');
  const [results, setResults] = useState<ChannelSearchResult[]>([]);
  const [recommended, setRecommended] = useState<ChannelSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set());
  const [addingId, setAddingId] = useState('');
  const requestRef = useRef(0);
  const historyLoadedRef = useRef(false);

  const refreshSubscribed = useCallback(async () => {
    const listed = await subscriptions.list();
    if (listed.ok) setSubscribedIds(new Set(listed.value.map((item) => item.channelId)));
  }, []);

  useEffect(() => {
    void refreshSubscribed();
  }, [refreshSubscribed]);

  useEffect(() => {
    let active = true;
    void kv.get<string[]>(SEARCH_HISTORY_KEY).then((saved) => {
      if (!active) return;
      const valid = Array.isArray(saved)
        ? saved
            .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
            .map((item) => item.trim())
            .slice(0, HISTORY_LIMIT)
        : [];
      setHistory((current) => {
        const merged = [...current];
        for (const item of valid) {
          if (!merged.some((entry) => entry.toLowerCase() === item.toLowerCase()))
            merged.push(item);
        }
        return merged.slice(0, HISTORY_LIMIT);
      });
      historyLoadedRef.current = true;
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (historyLoadedRef.current) {
      // Search history persistence is best effort; failures are tracked by the kv store.
      void kv.set(SEARCH_HISTORY_KEY, history).catch(() => undefined);
    }
  }, [history]);

  const rememberSearch = useCallback((value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setHistory((current) =>
      [trimmed, ...current.filter((item) => item.toLowerCase() !== trimmed.toLowerCase())].slice(
        0,
        HISTORY_LIMIT,
      ),
    );
  }, []);

  const runSearch = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      const requestId = ++requestRef.current;
      setLoading(true);
      setError(null);
      try {
        const found = await searchChannels(trimmed, { hl: profile.hl, gl: profile.gl });
        if (requestId !== requestRef.current) return;
        setResults(found);
      } catch (caught) {
        if (requestId !== requestRef.current) return;
        setResults([]);
        setError(caught);
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    },
    [profile.hl, profile.gl],
  );

  const loadRecommendations = useCallback(
    async (categoryId: string) => {
      const config = categories.find((item) => item.id === categoryId) ?? categories[0];
      const requestId = ++requestRef.current;
      setLoading(true);
      setError(null);
      try {
        const queries = config.queries.slice(0, 2);
        const settled = await Promise.allSettled(
          queries.map((item) => searchChannels(item, { hl: profile.hl, gl: profile.gl })),
        );
        if (requestId !== requestRef.current) return;
        const lists = settled
          .filter(
            (entry): entry is PromiseFulfilledResult<ChannelSearchResult[]> =>
              entry.status === 'fulfilled',
          )
          .map((entry) => entry.value);
        if (lists.length === 0) {
          const firstFailure = settled.find((entry) => entry.status === 'rejected');
          setRecommended([]);
          setError(firstFailure && firstFailure.status === 'rejected' ? firstFailure.reason : null);
          return;
        }
        setRecommended(mergeChannels(lists));
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    },
    [categories, profile.hl, profile.gl],
  );

  useEffect(() => {
    if (initialQuery) {
      rememberSearch(initialQuery);
      void runSearch(initialQuery);
    } else {
      void loadRecommendations('all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitSearch = () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      void loadRecommendations(category);
      return;
    }
    rememberSearch(trimmed);
    void runSearch(trimmed);
  };

  const selectCategory = (categoryId: string) => {
    setCategory(categoryId);
    setQuery('');
    setResults([]);
    void loadRecommendations(categoryId);
  };

  const selectHistory = (value: string) => {
    setQuery(value);
    rememberSearch(value);
    void runSearch(value);
  };

  const addChannel = async (item: ChannelSearchResult) => {
    setAddingId(item.channelId);
    const result = await subscriptions.add({
      channelId: item.channelId,
      title: item.title,
      handle: item.handle,
      avatar: item.avatar,
      subscriberCount: item.subscriberCount,
      videoCount: item.videoCount,
      addedAt: Date.now(),
    });
    setAddingId('');
    if (result.ok) {
      setSubscribedIds(new Set(result.value.map((sub) => sub.channelId)));
      toast.success(t('addSub.added', { title: item.title }));
    } else {
      toast.error(t('addSub.addFailed', { message: presentError(result.error, t).message }));
    }
  };

  const openChannel = (item: ChannelSearchResult) => {
    router.push(
      asHref(
        channelHref({
          channelId: item.channelId,
          title: item.title,
          avatar: item.avatar,
          handle: item.handle,
          subscribers: item.subscriberCount,
          videos: item.videoCount,
        }),
      ),
    );
  };

  const searching = query.trim().length > 0;
  const list = searching ? results : recommended;

  const header = (
    <View style={styles.headerBlock}>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('addSub.searchPlaceholder')}
        accessibilityLabel={t('addSub.searchLabel')}
        clearLabel={t('addSub.clearSearch')}
        onSubmit={submitSearch}
      />
      <Text style={[styles.inputHint, { color: theme.colors.textTertiary }]}>
        {t('addSub.inputHint')}
      </Text>
      {!searching && history.length > 0 ? (
        <View style={styles.historyBlock}>
          <View style={styles.historyHeader}>
            <Text style={[styles.historyTitle, { color: theme.colors.textSecondary }]}>
              {t('addSub.history')}
            </Text>
            <AppButton
              label={t('addSub.clearHistory')}
              tone="ghost"
              compact
              onPress={() => setHistory([])}
              accessibilityLabel={t('a11y.clearHistoryButton')}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {history.map((item) => (
              <Chip key={item} label={item} onPress={() => selectHistory(item)} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {!searching ? (
        <View style={styles.categoryBlock}>
          <Text style={[styles.historyTitle, { color: theme.colors.textSecondary }]}>
            {t('addSub.categories')}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {categories.map((item) => (
              <Chip
                key={item.id}
                label={categoryLabel(item.id, item.labelKey, t)}
                selected={item.id === category}
                onPress={() => selectCategory(item.id)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary }]}>
        {searching ? t('addSub.results') : t('addSub.recommended')}
      </Text>
    </View>
  );

  const renderItem = (item: ChannelSearchResult, isLast: boolean) => {
    const subscribed = subscribedIds.has(item.channelId);
    const rowMeta = [item.handle, item.subscriberCount, item.videoCount]
      .filter(Boolean)
      .join(' · ');
    const rowLabel = [t('a11y.openChannelButton', { title: item.title }), rowMeta]
      .filter(Boolean)
      .join('，');
    const addLabel = [t('a11y.addSubscriptionButton'), item.title].filter(Boolean).join('，');
    return (
      <View
        style={[
          styles.row,
          {
            borderBottomColor: theme.colors.divider,
            borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
          },
        ]}
      >
        <Pressable
          onPress={() => openChannel(item)}
          accessibilityRole="button"
          accessibilityLabel={rowLabel}
          style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.7 : 1 }]}
        >
          <ChannelAvatar uri={item.avatar} name={item.title} size={48} />
          <View style={styles.rowTexts}>
            <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.colors.text }]}>
              {item.title}
            </Text>
            <Text numberOfLines={1} style={[styles.rowMeta, { color: theme.colors.textTertiary }]}>
              {[item.handle, item.subscriberCount, item.videoCount].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </Pressable>
        {subscribed ? (
          <View style={[styles.subscribedBadge, { backgroundColor: theme.colors.successSoft }]}>
            <Text
              numberOfLines={1}
              style={[styles.subscribedBadgeText, { color: theme.colors.success }]}
            >
              {t('addSub.subscribedBadge')}
            </Text>
          </View>
        ) : (
          <AppButton
            label={t('addSub.add')}
            compact
            busy={addingId === item.channelId}
            onPress={() => void addChannel(item)}
            accessibilityLabel={addLabel}
          />
        )}
      </View>
    );
  };

  const body = () => {
    if (loading) {
      return (
        <View style={styles.loadingWrap}>
          {header}
          <SkeletonList variant="avatarRow" count={6} />
        </View>
      );
    }
    if (error) {
      return (
        <View style={styles.loadingWrap}>
          {header}
          <ErrorState
            error={error}
            title={searching ? undefined : t('addSub.recommendFailed')}
            onRetry={() => (searching ? void runSearch(query) : void loadRecommendations(category))}
          />
        </View>
      );
    }
    if (list.length === 0) {
      return (
        <View style={styles.loadingWrap}>
          {header}
          <EmptyState
            icon="search-outline"
            title={searching ? t('addSub.noResults') : t('addSub.recommendEmpty')}
            actionLabel={t('addSub.retry')}
            onAction={() =>
              searching ? void runSearch(query) : void loadRecommendations(category)
            }
          />
        </View>
      );
    }
    return (
      <FlatList
        data={list}
        keyExtractor={(item) => item.channelId}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => renderItem(item, index === list.length - 1)}
        ListFooterComponent={
          <Text style={[styles.footer, { color: theme.colors.textTertiary }]}>
            {t('addSub.endOfList')}
          </Text>
        }
        contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
      />
    );
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      <NavHeader title={t('addSub.title')} onBack={() => router.back()} />
      <View style={styles.flex}>{body()}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  listContent: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  loadingWrap: { flex: 1, paddingHorizontal: 20 },
  headerBlock: { gap: 8, paddingTop: 8, paddingBottom: 6 },
  inputHint: { fontSize: FONT_SIZE.small },
  historyBlock: { gap: 4 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  historyTitle: { ...TYPE_SCALE.rowDescription, fontWeight: FONT_WEIGHT.semibold },
  categoryBlock: { gap: 4 },
  chips: { gap: 8, paddingVertical: 4 },
  sectionLabel: { ...TYPE_SCALE.rowDescription, fontWeight: FONT_WEIGHT.semibold, marginTop: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    minHeight: 64,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  rowTexts: { flex: 1 },
  rowTitle: { ...TYPE_SCALE.rowTitle },
  rowMeta: { ...TYPE_SCALE.rowDescription, marginTop: 2 },
  subscribedBadge: {
    minHeight: 30,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
  },
  subscribedBadgeText: {
    ...TYPE_SCALE.fieldHelper,
    fontWeight: FONT_WEIGHT.semibold,
    flexShrink: 1,
  },
  footer: { textAlign: 'center', ...TYPE_SCALE.fieldHelper, paddingVertical: 16 },
});
