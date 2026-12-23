import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { RecommendationListSkeleton } from '../src/ui/ContentSkeletons';
import {
  ImageLoadPriority,
  avatarLoadDelayMs,
  avatarLoadPriority,
} from '../src/ui/image-load-priority';
import { useAppTheme } from '../src/ui/theme';
import { usePageAmbient } from '../src/ui/root-background';
import { upgradeYoutubeAvatarUrl } from '../src/ui/youtube-avatar-url';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


const Pressable = AppPressable;

type LanguageProfile = {
  code: string;
  name: string;
  languageTokens: string[];
  learningTerms: string[];
  vlogQueries: string[];
  hl: string;
  gl: string;
  latinTitle: boolean;
};

const LANGUAGE_PROFILES: Record<string, LanguageProfile> = {
  en: {
    code: 'en',
    name: 'English',
    languageTokens: ['english', 'grammar', 'vocabulary', 'ielts', 'toefl', 'esl'],
    learningTerms: [
      'learn', 'learning', 'lesson', 'lessons', 'teach', 'teacher', 'speak',
      'speaking', 'conversation', 'grammar', 'vocabulary', 'pronunciation',
      'fluency', 'accent', 'listening', 'study', 'course', 'class', 'practice',
      'language',
    ],
    vlogQueries: [
      'daily vlog',
      'day in my life vlog',
      'lifestyle vlogger',
      'morning routine vlog',
    ],
    hl: 'en',
    gl: 'US',
    latinTitle: true,
  },
  es: {
    code: 'es',
    name: 'Spanish',
    languageTokens: ['spanish', 'español', 'espanol'],
    learningTerms: [
      'learn', 'learning', 'lesson', 'lessons', 'teach', 'teacher', 'speak',
      'speaking', 'conversation', 'grammar', 'vocabulary', 'pronunciation',
      'course', 'class', 'practice', 'language', 'aprend', 'leccion', 'lección',
      'lecciones', 'clases', 'curso', 'hablar', 'conversación', 'conversacion',
      'gramática', 'gramatica', 'vocabulario', 'pronunciación', 'pronunciacion',
      'idioma', 'español', 'espanol',
    ],
    vlogQueries: [
      'vlog diario',
      'un día en mi vida',
      'rutina de la mañana',
      'vlog en español',
    ],
    hl: 'es',
    gl: 'ES',
    latinTitle: true,
  },
  fr: {
    code: 'fr',
    name: 'French',
    languageTokens: ['french', 'français', 'francais'],
    learningTerms: [
      'learn', 'learning', 'lesson', 'lessons', 'teach', 'teacher', 'speak',
      'speaking', 'conversation', 'grammar', 'vocabulary', 'pronunciation',
      'course', 'class', 'practice', 'language', 'apprendre', 'leçon', 'lecon',
      'leçons', 'lecons', 'cours', 'parler', 'conversation', 'grammaire',
      'vocabulaire', 'prononciation', 'français', 'francais', 'langue', 'école',
      'ecole',
    ],
    vlogQueries: [
      'vlog quotidien',
      'une journée dans ma vie',
      'routine du matin',
      'vlog en français',
    ],
    hl: 'fr',
    gl: 'FR',
    latinTitle: true,
  },
  de: {
    code: 'de',
    name: 'German',
    languageTokens: ['german', 'deutsch'],
    learningTerms: [
      'learn', 'learning', 'lesson', 'lessons', 'teach', 'teacher', 'speak',
      'speaking', 'conversation', 'grammar', 'vocabulary', 'pronunciation',
      'course', 'class', 'practice', 'language', 'lernen', 'lektion', 'lektionen',
      'kurs', 'sprechen', 'gespräch', 'gesprach', 'grammatik', 'wortschatz',
      'aussprache', 'deutsch', 'sprache', 'unterricht',
    ],
    vlogQueries: [
      'täglicher vlog',
      'ein tag in meinem leben',
      'morgenroutine',
      'vlog auf deutsch',
    ],
    hl: 'de',
    gl: 'DE',
    latinTitle: true,
  },
  ja: {
    code: 'ja',
    name: 'Japanese',
    languageTokens: ['japanese', '日本語', 'にほんご', '日语', '日語'],
    learningTerms: [
      'learn', 'learning', 'lesson', 'lessons', 'teach', 'teacher', 'speak',
      'speaking', 'conversation', 'grammar', 'vocabulary', 'pronunciation',
      'course', 'class', 'practice', 'language', '日本語', 'にほんご', '日语',
      '日語', '勉強', '学習', 'レッスン', '会話', '文法', '単語', '発音', '講座',
      '教室', '話す', '学ぶ', '学べる',
    ],
    vlogQueries: [
      '毎日vlog',
      '一日の過ごし方',
      'モーニングルーティン',
      'vlog 日本語',
    ],
    hl: 'ja',
    gl: 'JP',
    latinTitle: false,
  },
  ko: {
    code: 'ko',
    name: 'Korean',
    languageTokens: ['korean', '한국어', '한국말', '韩语', '韓語'],
    learningTerms: [
      'learn', 'learning', 'lesson', 'lessons', 'teach', 'teacher', 'speak',
      'speaking', 'conversation', 'grammar', 'vocabulary', 'pronunciation',
      'course', 'class', 'practice', 'language', '한국어', '한국말', '韩语',
      '韓語', '공부', '배우', '레슨', '수업', '회화', '문법', '단어', '발음', '강의',
      '말하기',
    ],
    vlogQueries: [
      '일상 vlog',
      '브이로그',
      '하루 루틴',
      'vlog 한국어',
    ],
    hl: 'ko',
    gl: 'KR',
    latinTitle: false,
  },
};

type Category = {
  id: string;
  label: string;
  queries: string[];
  keywords?: string[];
  keywordGroups?: string[][];
  excludeNonLatinTitle?: boolean;
  allowKeywordFallback?: boolean;
};

type CategoryBlueprint = Omit<
  Category,
  'queries' | 'keywordGroups' | 'excludeNonLatinTitle' | 'allowKeywordFallback'
> & {
  queries: string[];
};

const CATEGORY_BLUEPRINTS: CategoryBlueprint[] = [
  {
    id: 'all',
    label: '全部',
    queries: [
      '{lang} learning',
      'learn {lang}',
      '{lang} lessons',
      '{lang} speaking practice',
    ],
  },
  {
    id: 'vlog',
    label: 'Vlog',
    queries: [
      '{lang} vlog',
      'daily vlog in {lang}',
      '{lang} speaking vlog',
      '{lang} lifestyle vlog',
    ],
    keywords: ['vlog', 'vlogger', 'daily life', 'lifestyle'],
  },
  {
    id: 'animation',
    label: '动画',
    queries: [
      '{lang} animation',
      'animated stories in {lang}',
      'learn {lang} with cartoons',
      '{lang} cartoon',
    ],
    keywords: ['animat', 'cartoon', 'toon', 'animation'],
  },
  {
    id: 'music',
    label: '音乐',
    queries: [
      '{lang} songs',
      '{lang} music with lyrics',
      'learn {lang} with songs',
      'popular {lang} music',
    ],
    keywords: ['music', 'song', 'lyrics', 'singer', 'band', 'album', 'topic'],
  },
  {
    id: 'film',
    label: '影视',
    queries: [
      '{lang} movie clips',
      '{lang} film analysis',
      'learn {lang} with movies',
      '{lang} movie scenes',
    ],
    keywords: ['film', 'movie', 'cinema', 'trailer', 'series', 'tv show'],
  },
  {
    id: 'food',
    label: '美食',
    queries: [
      '{lang} food vlog',
      'cooking in {lang}',
      'easy recipes in {lang}',
      '{lang} cooking channel',
    ],
    keywords: ['food', 'cook', 'recipe', 'cuisine', 'baking', 'chef', 'kitchen'],
  },
  {
    id: 'travel',
    label: '旅行',
    queries: [
      '{lang} travel vlog',
      'travel in {lang}',
      '{lang} travel channel',
      'travel guide in {lang}',
    ],
    keywords: ['travel', 'trip', 'journey', 'destination', 'tour', 'backpack'],
  },
  {
    id: 'tech',
    label: '科技',
    queries: [
      '{lang} tech review',
      'technology in {lang}',
      'tech reviews in {lang}',
      '{lang} tech channel',
    ],
    keywords: ['tech', 'gadget', 'review', 'phone', 'computer', 'software', 'hardware'],
  },
  {
    id: 'ai',
    label: 'AI',
    queries: [
      'AI in {lang}',
      'artificial intelligence in {lang}',
      'AI news in {lang}',
      'learn AI in {lang}',
    ],
    keywords: ['ai', 'artificial intelligence', 'machine learning', 'chatgpt', 'llm'],
  },
  {
    id: 'science',
    label: '科学',
    queries: [
      'science in {lang}',
      '{lang} science',
      'science channels in {lang}',
      '{lang} science documentary',
    ],
    keywords: ['science', 'physics', 'chemistry', 'biology', 'space', 'astronomy'],
  },
  {
    id: 'education',
    label: '教育',
    queries: [
      '{lang} learning',
      'learn {lang}',
      '{lang} lessons',
      '{lang} study tips',
    ],
  },
  {
    id: 'psychology',
    label: '心理',
    queries: [
      'psychology in {lang}',
      '{lang} psychology',
      'psychology explained in {lang}',
      '{lang} psychology podcast',
    ],
    keywords: ['psychology', 'mind', 'mental', 'brain', 'behavior', 'therapy'],
  },
  {
    id: 'career',
    label: '职业',
    queries: [
      'career advice in {lang}',
      '{lang} career advice',
      'career tips in {lang}',
      '{lang} productivity',
    ],
    keywords: ['career', 'job', 'work', 'productivity', 'business', 'interview'],
  },
  {
    id: 'art',
    label: '艺术',
    queries: [
      'art in {lang}',
      'drawing tutorial in {lang}',
      '{lang} art channel',
      'painting tutorial in {lang}',
    ],
    keywords: ['art', 'drawing', 'paint', 'illustration', 'design', 'sketch'],
  },
  {
    id: 'history',
    label: '历史',
    queries: [
      'history in {lang}',
      '{lang} history documentary',
      'history explained in {lang}',
      '{lang} history channel',
    ],
    keywords: ['history', 'historical', 'ancient', 'war', 'civilization'],
  },
  {
    id: 'sports',
    label: '运动',
    queries: [
      'sports in {lang}',
      '{lang} sports',
      'sports news in {lang}',
      '{lang} football analysis',
    ],
    keywords: ['sport', 'football', 'basketball', 'soccer', 'tennis', 'fitness', 'workout', 'run'],
  },
  {
    id: 'health',
    label: '健康',
    queries: [
      'health in {lang}',
      '{lang} health',
      'health tips in {lang}',
      '{lang} fitness channel',
    ],
    keywords: ['health', 'fitness', 'wellness', 'diet', 'nutrition', 'medical', 'doctor'],
  },
  {
    id: 'news',
    label: '新闻',
    queries: [
      '{lang} news',
      'world news in {lang}',
      '{lang} news channel',
      'news in simple {lang}',
    ],
    keywords: ['news', 'politics', 'world', 'report', 'breaking'],
  },
  {
    id: 'interview',
    label: '访谈',
    queries: [
      'interview in {lang}',
      '{lang} interview',
      '{lang} podcast interview',
      'celebrity interview in {lang}',
    ],
    keywords: ['interview', 'podcast', 'conversation', 'talk'],
  },
  {
    id: 'speech',
    label: '演讲',
    queries: [
      '{lang} speech',
      'speeches in {lang}',
      '{lang} motivational speech',
      'TED talks in {lang}',
    ],
    keywords: ['speech', 'talk', 'ted', 'motivation', 'keynote'],
  },
  {
    id: 'entertainment',
    label: '娱乐',
    queries: [
      '{lang} entertainment',
      'entertainment news in {lang}',
      '{lang} celebrity interview',
      '{lang} talk show',
    ],
    keywords: ['entertainment', 'celebrity', 'movie', 'music', 'comedy', 'show', 'tv'],
  },
  {
    id: 'gaming',
    label: '游戏',
    queries: [
      '{lang} gaming',
      'gaming in {lang}',
      '{lang} gameplay',
      '{lang} gaming channel',
    ],
    keywords: ['game', 'gaming', 'gameplay', 'minecraft', 'fortnite', 'esports', 'playstation', 'xbox'],
  },
];

function profileFor(learningLang: string): LanguageProfile {
  return LANGUAGE_PROFILES[learningLang] ?? LANGUAGE_PROFILES.en;
}

function buildCategories(learningLang: string): Category[] {
  const profile = profileFor(learningLang);
  return CATEGORY_BLUEPRINTS.map((item) => {
    const languageLearning = item.id === 'all' || item.id === 'education';
    const queries =
      item.id === 'vlog'
        ? profile.vlogQueries
        : item.queries.map((query) => query.replace(/\{lang\}/g, profile.name));
    return {
      ...item,
      queries,
      // 全部 / 教育：必须同时命中目标语言与学习相关词，避免混入无关频道。
      // 其余垂类只靠检索词 + 地区/语言上下文判断相关性，不再要求昵称或简介里出现主题词。
      keywords: languageLearning ? item.keywords : undefined,
      keywordGroups: languageLearning
        ? [profile.languageTokens, profile.learningTerms]
        : undefined,
      excludeNonLatinTitle: profile.latinTitle,
      allowKeywordFallback: languageLearning && profile.code !== 'en',
    };
  });
}

function requestErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/failed to fetch|network request failed|load failed|timeout|timed out|abort/i.test(raw)) {
    return tr("网络请求失败：请检查本机代理是否可用，或稍后重试。");
  }
  return raw;
}

/** 推荐频道 / 搜索的兜底超时：请求卡住时不能让骨架屏一直转。 */
const RECOMMEND_TIMEOUT_MS = 12_000;

function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function ChannelAvatar({
  uri,
  title,
  size = 56,
  index = 0,
  priority = 'normal',
}: {
  uri?: string;
  title: string;
  size?: number;
  index?: number;
  priority?: ImageLoadPriority;
}) {
  const theme = useAppTheme();
  const [failed, setFailed] = useState(false);
  const [loadStarted, setLoadStarted] = useState(false);
  const src =
    upgradeYoutubeAvatarUrl(uri) ||
    (uri
      ? uri.startsWith('//')
        ? `https:${uri}`
        : uri.replace(/^http:\/\//i, 'https://')
      : uri);

  useEffect(() => {
    setFailed(false);
    setLoadStarted(false);
    const delay = avatarLoadDelayMs(index);
    if (delay <= 0) {
      setLoadStarted(true);
      return;
    }
    const timer = setTimeout(() => setLoadStarted(true), delay);
    return () => clearTimeout(timer);
  }, [src, index]);

  if (!src || failed) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: theme.colors.primary, fontSize: size * 0.38, fontWeight: '900' }}>
          {(title || '?').slice(0, 1).toUpperCase()}
        </Text>
      </View>
    );
  }

  if (!loadStarted) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.primarySoft,
        }}
      />
    );
  }

  return (
    <Image
      source={{ uri: src }}
      style={{ width: size, height: size, borderRadius: RADIUS.pill }}
      contentFit="cover"
      cachePolicy="memory-disk"
      priority={priority}
      transition={140}
      onError={() => setFailed(true)}
    />
  );
}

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
      setMessage(requestErrorMessage(error));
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
      setMessage(requestErrorMessage(error));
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
              list.map((channel, index) => {
                const subscribed = subscribedIds.has(channel.channelId);
                return (
                  <Pressable
                    key={channel.channelId}
                    radius={0}
                    onPress={() =>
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
                      } as any)
                    }
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 13,
                      paddingHorizontal: 13,
                      borderBottomWidth:
                        index === list.length - 1 && !(loadingMore && !query.trim())
                          ? 0
                          : StyleSheet.hairlineWidth,
                      borderBottomColor: theme.colors.border,
                    }}
                  >
                    <ChannelAvatar
                      uri={channel.avatar}
                      title={channel.title}
                      size={56}
                      index={index}
                      priority={avatarLoadPriority(index)}
                    />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text
                          style={{
                            color: theme.colors.text,
                            fontSize: 16,
                            fontWeight: '800',
                            flexShrink: 1,
                          }}
                          numberOfLines={1}
                        >
                          {channel.title}
                        </Text>
                        {channel.verified ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={14}
                            color={theme.colors.primary}
                          />
                        ) : null}
                      </View>
                      <Text
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: 12,
                          marginTop: 3,
                        }}
                        numberOfLines={1}
                      >
                        {[channel.subscriberCount, channel.videoCount, channel.handle]
                          .filter(Boolean)
                          .join('  ·  ') || tr("YouTube 频道")}
                      </Text>
                      {channel.description ? (
                        <Text
                          style={{
                            color: theme.colors.textTertiary,
                            fontSize: 11.5,
                            lineHeight: 16,
                            marginTop: 4,
                          }}
                          numberOfLines={2}
                        >
                          {channel.description}
                        </Text>
                      ) : null}
                    </View>
                    <Pressable
                      onPress={(event) => {
                        event.stopPropagation();
                        subscribe(channel);
                      }}
                      disabled={subscribed}
                      hitSlop={8}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: RADIUS.pill,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: subscribed
                          ? theme.colors.surfaceAlt
                          : theme.colors.primarySoft,
                      }}
                    >
                      <Ionicons
                        name={subscribed ? 'checkmark' : 'add'}
                        size={18}
                        color={subscribed ? theme.colors.textTertiary : theme.colors.primary}
                      />
                    </Pressable>
                  </Pressable>
                );
              })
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
