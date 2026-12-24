import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { loadJson, saveJson } from '../src/core/storage';
import { useAppStore } from '../src/core/store';
import {
  ChannelFeed,
  createChannelFeed,
  loadInitialChannelFeed,
  loadMoreChannelFeed,
} from '../src/core/youtube/channelFeed';
import { ChannelSearchResult, searchChannels } from '../src/core/youtube/search';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { AppPressable } from '../src/ui/app-pressable';
import { ChannelSearchRow } from '../src/ui/subscriptions/ChannelSearchRow';
import { RecommendationListSkeleton } from '../src/ui/ContentSkeletons';
import { avatarLoadPriority } from '../src/ui/image-load-priority';
import { useAppTheme } from '../src/ui/theme';
import { usePageAmbient } from '../src/ui/root-background';
import { upgradeYoutubeAvatarUrl } from '../src/ui/youtube-avatar-url';
import { tr } from '../src/core/i18n';
import { describeNetworkError } from '../src/core/netError';
import { withTimeout } from '../src/core/http';
import { useI18n } from '../src/ui/use-i18n';
import {
  buildCategories,
  profileFor,
} from '../src/core/subscriptions/recommendations';

const Pressable = AppPressable;

/** 推荐频道 / 搜索的兜底超时：请求卡住时不能让骨架屏一直转。 */
const RECOMMEND_TIMEOUT_MS = 12_000;


export default function SearchChannelsScreen() {
  useI18n();
  const theme = useAppTheme();
  usePageAmbient({});
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = String(params.q ?? '');
  const subscriptions = useAppStore((state) => state.subscriptions);
  const addSubscription = useAppStore((state) => state.addSubscription);
  const learningLang = useAppStore((state) => state.settings.learningLang);
  const categories = buildCategories(learningLang);
  const languageProfile = profileFor(learningLang);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('all');
  const [results, setResults] = useState<ChannelSearchResult[]>([]);
  const [recommended, setRecommended] = useState<ChannelSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [message, setMessage] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const historyLoaded = useRef(false);
  const requestRef = useRef(0);
  const feedCacheRef = useRef(new Map<string, ChannelFeed>());
  const feedRef = useRef<ChannelFeed | null>(null);
  const firstQueryEffectRef = useRef(true);
  const lastLearningLangRef = useRef(learningLang);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subscribedIds = new Set(subscriptions.map((sub) => sub.channelId));

  const loadRecommendations = async (selectedCategory: string, force = false) => {
    const config = categories.find((item) => item.id === selectedCategory) ?? categories[0];
    const cacheKey = `${learningLang}:${selectedCategory}`;
    const requestId = ++requestRef.current;
    const cached = force ? undefined : feedCacheRef.current.get(cacheKey);
    if (cached) {
      feedRef.current = cached;
      setRecommended(cached.sorted);
      setHasMore(!cached.exhausted);
      setLoadingMore(false);
      setMessage(cached.sorted.length ? '' : tr("推荐暂时没有加载出来，可以直接输入频道名搜索。"));
      setLoading(false);
      return;
    }
    feedRef.current = null;
    setRecommended([]);
    setLoading(true);
    setLoadingMore(false);
    setHasMore(true);
    setMessage('');
    const feed = createChannelFeed({
      queries: config.queries,
      keywords: config.keywords,
      keywordGroups: config.keywordGroups,
      excludeNonLatinTitle: config.excludeNonLatinTitle ?? true,
      allowKeywordFallback: config.allowKeywordFallback,
      hl: languageProfile.hl,
      gl: languageProfile.gl,
      minSubscribers: 10_000,
    });
    try {
      let found = await withTimeout(
        loadInitialChannelFeed(feed),
        RECOMMEND_TIMEOUT_MS
      );
      let extraRounds = 0;
      const startedAt = Date.now();
      // 补轮询也有总时限，避免“每轮都不慢但加起来很久”地一直转圈。
      while (
        !found.length &&
        !feed.exhausted &&
        extraRounds < 3 &&
        Date.now() - startedAt < 20_000
      ) {
        extraRounds += 1;
        await withTimeout(loadMoreChannelFeed(feed), RECOMMEND_TIMEOUT_MS);
        found = feed.sorted;
      }
      if (requestId !== requestRef.current) return;
      feedCacheRef.current.set(cacheKey, feed);
      feedRef.current = feed;
      setRecommended(found);
      setHasMore(!feed.exhausted);
      if (!found.length) setMessage(tr("推荐暂时没有加载出来，可以直接输入频道名搜索。"));
    } catch (error) {
      if (requestId !== requestRef.current) return;
      feedRef.current = null;
      setRecommended([]);
      setHasMore(false);
      setMessage(describeNetworkError(error));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  };

  const loadMoreRecommendations = async () => {
    if (query.trim() || loading || loadingMore) return;
    const feed = feedRef.current;
    if (!feed || feed.exhausted) {
      if (feed?.exhausted) setHasMore(false);
      return;
    }
    setLoadingMore(true);
    try {
      const result = await loadMoreChannelFeed(feed);
      if (feedRef.current !== feed) return;
      setRecommended(feed.sorted);
      setHasMore(!result.exhausted && !feed.exhausted);
    } catch {
      // 保留已加载的列表，下次滑动到底部再重试。
    } finally {
      setLoadingMore(false);
    }
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceToBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (distanceToBottom < 360) loadMoreRecommendations();
  };

  const runSearch = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setResults([]);
      loadRecommendations(category);
      return;
    }
    const requestId = ++requestRef.current;
    feedRef.current = null;
    setLoadingMore(false);
    setLoading(true);
    setMessage('');
    try {
      const found = await withTimeout(
        searchChannels(trimmed, {
          hl: languageProfile.hl,
          gl: languageProfile.gl,
        }),
        RECOMMEND_TIMEOUT_MS
      );
      if (requestId !== requestRef.current) return;
      setResults(found);
      setMessage(found.length ? '' : tr("没有找到匹配的频道，换个关键词试试。"));
    } catch (error) {
      if (requestId !== requestRef.current) return;
      setResults([]);
      setMessage(describeNetworkError(error));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  };

  const rememberSearch = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setHistory((current) => {
      const next = [
        trimmed,
        ...current.filter((item) => item.toLowerCase() !== trimmed.toLowerCase()),
      ].slice(0, 12);
      return next;
    });
  };

  const clearHistory = () => {
    setHistory([]);
  };

  const selectHistoryItem = (value: string) => {
    setQuery(value);
    setHistoryOpen(false);
    rememberSearch(value);
    if (value === query) runSearch(value);
  };

  useEffect(() => {
    let cancelled = false;
    void loadJson<string[]>('search-history', []).then((items) => {
      if (cancelled) return;
      const valid = Array.isArray(items)
        ? items
            .filter((item): item is string => typeof item === 'string' && !!item.trim())
            .map((item) => item.trim())
            .slice(0, 12)
        : [];
      setHistory((current) => {
        const merged = [...current, ...valid].filter(
          (item, index, list) =>
            list.findIndex((entry) => entry.toLowerCase() === item.toLowerCase()) === index
        );
        return merged.slice(0, 12);
      });
      historyLoaded.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (historyLoaded.current) void saveJson('search-history', history);
  }, [history]);

  useEffect(() => {
    if (initialQuery.trim()) {
      rememberSearch(initialQuery);
      runSearch(initialQuery);
    } else loadRecommendations('all');
    return () => {
      requestRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    if (lastLearningLangRef.current === learningLang) return;
    lastLearningLangRef.current = learningLang;
    feedCacheRef.current.clear();
    feedRef.current = null;
    requestRef.current += 1;
    setRecommended([]);
    setResults([]);
    setLoadingMore(false);
    if (query.trim()) {
      setLoading(true);
      setMessage('');
      runSearch(query);
    } else {
      loadRecommendations(category);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [learningLang]);

  useEffect(() => {
    if (firstQueryEffectRef.current) {
      firstQueryEffectRef.current = false;
      return;
    }
    if (!query.trim()) {
      setResults([]);
      loadRecommendations(category);
      return;
    }
    requestRef.current += 1;
    setResults([]);
    setLoading(true);
    setMessage('');
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null;
      runSearch(query);
    }, 450);
    return () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
        searchTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const chooseCategory = (id: string) => {
    setCategory(id);
    if (!query.trim()) loadRecommendations(id);
  };

  const subscribe = (channel: ChannelSearchResult) => {
    if (subscribedIds.has(channel.channelId)) return;
    addSubscription({
      channelId: channel.channelId,
      title: channel.title,
      handle: channel.handle,
      avatar: upgradeYoutubeAvatarUrl(channel.avatar) || channel.avatar,
      subscriberCount: channel.subscriberCount,
      videoCount: channel.videoCount,
      addedAt: Date.now(),
    });
  };

  // 行组件是 memo 的，打开频道这条回调必须稳定，否则每行都会跟着父级重渲染。
  const handleOpenChannel = useCallback((channel: ChannelSearchResult) => {
    router.push({
      pathname: '/channel',
      params: {
        channelId: channel.channelId,
        title: channel.title,
        avatar: upgradeYoutubeAvatarUrl(channel.avatar) || channel.avatar || '',
        handle: channel.handle ?? '',
        subscribers: channel.subscriberCount ?? '',
        videos: channel.videoCount ?? '',
      },
    } as any);
  }, [router]);

  const list = query.trim() ? results : recommended;

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + 10,
            paddingHorizontal: 18,
            paddingBottom: 40,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={200}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={() => router.back()} hitSlop={10} radius={RADIUS.pill} style={styles.backButton}>
              <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
            </Pressable>
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 9,
                backgroundColor: theme.colors.surfaceAlt,
                borderRadius: RADIUS.pill,
                paddingHorizontal: 17,
                height: 48,
              }}
            >
              <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                onFocus={() => setHistoryOpen(false)}
                placeholder={tr("搜索 YouTube")}
                placeholderTextColor={theme.colors.textTertiary}
                autoFocus={!initialQuery}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={() => {
                  if (searchTimerRef.current) {
                    clearTimeout(searchTimerRef.current);
                    searchTimerRef.current = null;
                  }
                  rememberSearch(query);
                  runSearch(query);
                }}
                style={{ flex: 1, color: theme.colors.text, fontSize: 14.5, height: '100%' }}
              />
              {query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  hitSlop={8}
                  radius={RADIUS.pill}
                  accessibilityLabel={tr("清空搜索内容")}
                  style={{ width: 28, height: 28, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="close-circle" size={18} color={theme.colors.textTertiary} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setHistoryOpen((value) => !value);
              }}
              accessibilityLabel={tr("搜索历史")}
              hitSlop={8}
              radius={RADIUS.pill}
              style={{
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: RADIUS.pill,
                backgroundColor: historyOpen ? theme.colors.primarySoft : 'transparent',
              }}
            >
              <Ionicons
                name={historyOpen ? 'time' : 'time-outline'}
                size={23}
                color={historyOpen ? theme.colors.primary : theme.colors.textSecondary}
              />
            </Pressable>
          </View>

          {historyOpen ? (
            <View
              style={{
                marginTop: 14,
                backgroundColor: theme.colors.card,
                borderRadius: RADIUS.card,
                ...CONTINUOUS_CORNER,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: theme.colors.border,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 14,
                  paddingTop: 13,
                  paddingBottom: 10,
                }}
              >
                <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800' }}>
                  {tr("搜索历史")}</Text>
                {history.length ? (
                  <Pressable
                    onPress={clearHistory}
                    hitSlop={8}
                    radius={RADIUS.pill}
                    style={{ paddingHorizontal: 10, height: 28, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}>{tr("清空")}</Text>
                  </Pressable>
                ) : null}
              </View>
              {history.length ? (
                history.map((item, index) => (
                  <Pressable
                    key={`${item}-${index}`}
                    onPress={() => selectHistoryItem(item)}
                    radius={0}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 9,
                      paddingHorizontal: 14,
                      paddingVertical: 11,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: theme.colors.border,
                    }}
                  >
                    <Ionicons name="time-outline" size={17} color={theme.colors.textTertiary} />
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, color: theme.colors.textSecondary, fontSize: 13 }}
                    >
                      {item}
                    </Text>
                  </Pressable>
                ))
              ) : (
                <Text
                  style={{
                    color: theme.colors.textTertiary,
                    fontSize: 12,
                    lineHeight: 18,
                    paddingHorizontal: 14,
                    paddingBottom: 14,
                  }}
                >
                  {tr("暂无搜索记录，搜索后会保存在这里。")}</Text>
              )}
            </View>
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingRight: 18 }}
            style={{ marginTop: 16 }}
          >
            {categories.map((item) => {
              const active = category === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => chooseCategory(item.id)}
                  style={{
                    height: 38,
                    paddingHorizontal: 18,
                    borderRadius: RADIUS.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                    borderColor: theme.colors.borderStrong,
                    backgroundColor: active ? theme.colors.primary : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                      fontSize: 13,
                      fontWeight: active ? '800' : '600',
                    }}
                  >
                    {tr(item.label)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View
            style={{
              marginTop: 22,
              marginBottom: 9,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '800' }}>
              {query.trim() ? tr("搜索结果") : tr("推荐频道")}
            </Text>
            {!query.trim() ? (
              <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>{tr("按订阅数排序")}</Text>
            ) : null}
          </View>

          {message ? (
            <Text
              style={{
                color: theme.colors.textTertiary,
                fontSize: 12,
                lineHeight: 18,
                textAlign: 'center',
                marginTop: 20,
                marginBottom: 8,
              }}
            >
              {message}
            </Text>
          ) : null}

          {!loading && message ? (
            <View style={{ alignItems: 'center', marginTop: 14 }}>
              <Pressable
                onPress={() => {
                  if (query.trim()) void runSearch(query);
                  else void loadRecommendations(category, true);
                }}
                radius={RADIUS.pill}
                feedback="ripple"
                accessibilityRole="button"
                accessibilityLabel={tr("重试")}
                style={{
                  height: 34,
                  paddingHorizontal: 16,
                  borderRadius: RADIUS.pill,
                  ...CONTINUOUS_CORNER,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.colors.surfaceAlt,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '700' }}>
                  {tr("重试")}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View
            style={{
              backgroundColor: theme.colors.card,
              borderRadius: RADIUS.card,
              ...CONTINUOUS_CORNER,
              overflow: 'hidden',
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.colors.border,
            }}
          >
            {loading ? (
              <RecommendationListSkeleton count={6} />
            ) : (
              list.map((channel, index) => (
                <ChannelSearchRow
                  key={channel.channelId}
                  channel={channel}
                  index={index}
                  subscribed={subscribedIds.has(channel.channelId)}
                  last={
                    index === list.length - 1 && !(loadingMore && !query.trim())
                  }
                  onPress={handleOpenChannel}
                  onSubscribe={subscribe}
                />
              ))
            )}
            {!loading && !query.trim() && loadingMore ? (
              <RecommendationListSkeleton count={1} />
            ) : null}
          </View>

          {!query.trim() && !loading && !loadingMore && !hasMore && list.length > 0 ? (
            <Text
              style={{
                color: theme.colors.textTertiary,
                fontSize: 11.5,
                textAlign: 'center',
                marginTop: 14,
              }}
            >
              {tr("已经到底了")}</Text>
          ) : null}

          </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  backButton: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
