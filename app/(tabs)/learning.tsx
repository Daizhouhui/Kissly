import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../../src/core/store';
import { dueWordCount } from '../../src/core/srs';
import {
  computeTodayProgress,
  dailyGoalProgressCopy,
  reminderCopy,
} from '../../src/core/reminder';
import { favoriteToVideoItem, historyToVideoItem } from '../../src/core/videoAdapters';
import { resumeTarget } from '../../src/core/watchProgress';
import { useTranslatedTitles } from '../../src/hooks/useTranslatedTitles';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { VideoListCard } from '../../src/ui/VideoListCard';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

export default function LearningScreen() {
  const { t, lang } = useI18n();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const showExplainer = useShowExplainerCopy();
  const settings = useAppStore((state) => state.settings);
  const favorites = useAppStore((state) => state.favorites);
  const history = useAppStore((state) => state.history);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);
  const dueWords = useMemo(() => dueWordCount(vocabulary), [vocabulary]);
  const goalProgress = useMemo(
    () =>
      computeTodayProgress({
        vocabulary,
        sentenceFavorites,
        dailyWordGoal: settings.dailyWordGoal,
        dailySentenceGoal: settings.dailySentenceGoal,
      }),
    [vocabulary, sentenceFavorites, settings.dailyWordGoal, settings.dailySentenceGoal]
  );
  const lastWatched = history[0];

  const favoritePreview = useMemo(
    () => favorites.slice(0, 2).map(favoriteToVideoItem),
    [favorites]
  );
  const translatedFavoritePreview = useTranslatedTitles(favoritePreview);
  const favoriteById = useMemo(
    () => new Map(favorites.map((item) => [item.videoId, item])),
    [favorites]
  );
  const historyPreview = useMemo(
    () => history.slice(0, 10).map(historyToVideoItem),
    [history]
  );
  const translatedHistoryPreview = useTranslatedTitles(historyPreview);
  const historyById = useMemo(
    () => new Map(history.map((item) => [item.videoId, item])),
    [history]
  );

  const todayRoute =
    dueWords > 0
      ? '/vocabulary'
      : sentenceFavorites.length > 0
        ? '/favorites?tab=sentence'
        : lastWatched
          ? `/player?videoId=${lastWatched.videoId}`
          : '/vocabulary';
  const todayLabel =
    dueWords > 0
      ? tr("去复习")
      : sentenceFavorites.length > 0
        ? tr("看句收藏")
        : lastWatched
          ? tr("继续看")
          : tr("生词本");
  const todayIcon =
    dueWords > 0
      ? 'albums-outline'
      : sentenceFavorites.length > 0
        ? 'chatbubble-ellipses-outline'
        : 'play';

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <LinearGradient
        pointerEvents="none"
        colors={[theme.colors.primarySoft, theme.colors.bg]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 260 }}
      />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 20,
          paddingBottom: 110,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.8 }}>{tr("学习")}</Text>
            {showExplainer ? (
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, marginTop: 4 }}>
                {tr("把收藏的视频集中到这里，随时接着看")}</Text>
            ) : null}
          </View>
          <Pressable
            onPress={() => router.push('/favorites' as any)}
            style={{
              width: 42,
              height: 42,
              borderRadius: RADIUS.pill,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
            hitSlop={8}
          >
            <Ionicons name="heart-outline" size={21} color={theme.colors.primary} />
          </Pressable>
        </View>

        <View style={[styles.todayCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>{tr("今日待学")}</Text>
            <Text style={{ color: theme.colors.text, fontSize: 20, fontWeight: '900', marginTop: 4 }}>
              {dueWords > 0
                ? tr("{count} 个生词待复习", { count: dueWords })
                : sentenceFavorites.length > 0
                  ? tr("{count} 条句收藏", { count: sentenceFavorites.length })
                  : tr("今天还没有学习任务")}
            </Text>
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 4 }} numberOfLines={1}>
              {lastWatched
                ? tr("上次看到：{title}", { title: lastWatched.title ?? tr("未命名视频") })
                : tr("长按字幕单词或收藏好句，这里会汇总待学内容")}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push(todayRoute as any)}
            style={[styles.todayAction, { backgroundColor: theme.colors.primary }]}
          >
            <Ionicons name={todayIcon} size={15} color={theme.colors.onPrimary} />
            <Text style={{ color: theme.colors.onPrimary, fontSize: 12.5, fontWeight: '800' }}>
              {todayLabel}
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push('/settings/study-plan' as any)}
          style={[
            styles.goalCard,
            { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
              {t('studyPlan.goalCard')}
            </Text>
            <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '800', marginTop: 4 }}>
              {dailyGoalProgressCopy(goalProgress, lang)}
            </Text>
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>
              {reminderCopy(goalProgress, lang)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
        </Pressable>

        <View style={styles.entryRow}>
          {[
            { icon: 'book-outline' as const, label: tr("生词本"), sub: tr("{count} 词", { count: vocabulary.length }), route: '/vocabulary' },
            { icon: 'chatbubble-ellipses-outline' as const, label: tr("句收藏"), sub: tr("{count} 句", { count: sentenceFavorites.length }), route: '/favorites?tab=sentence' },
            { icon: 'stats-chart-outline' as const, label: tr("学习统计"), sub: tr("近 7 天"), route: '/learning-stats' },
          ].map((entry) => (
            <Pressable
              key={entry.label}
              onPress={() => router.push(entry.route as any)}
              style={[
                styles.entryCard,
                { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
              ]}
            >
              <View style={[styles.entryIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <Ionicons name={entry.icon} size={19} color={theme.colors.primary} />
              </View>
              <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '800', marginTop: 8 }}>{entry.label}</Text>
              <Text style={{ color: theme.colors.textTertiary, fontSize: 10.5, marginTop: 2 }}>{entry.sub}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionRow}>
          <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800' }}>{tr("我的收藏")}</Text>
          {favorites.length > 0 ? (
            <Pressable
              onPress={() => router.push('/favorites' as any)}
              hitSlop={8}
              radius={RADIUS.pill}
              accessibilityLabel={tr("查看全部收藏视频")}
              style={styles.viewAll}
            >
              <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>{tr("全部")}</Text>
            </Pressable>
          ) : null}
        </View>

        {favorites.length === 0 ? (
          <View
            style={{
              width: '100%',
              alignSelf: 'stretch',
              alignItems: 'center',
              justifyContent: 'center',
              ...(history.length === 0 ? { flexGrow: 1 } : { minHeight: 190 }),
              paddingVertical: 32,
              paddingHorizontal: 22,
            }}
          >
            <View
              style={{
                width: 70,
                height: 70,
                borderRadius: RADIUS.control,
                backgroundColor: theme.colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <Ionicons name="bookmark-outline" size={34} color={theme.colors.primary} />
            </View>
            <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' }}>{tr("还没有收藏")}</Text>
            {showExplainer ? (
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 12.5,
                  lineHeight: 19,
                  textAlign: 'center',
                  marginTop: 6,
                }}
              >
                {tr("在播放器里点“收藏”，视频会出现在这里；不用再翻订阅流去找。")}</Text>
            ) : null}
          </View>
        ) : (
          translatedFavoritePreview.map((item) => {
            const original = favoriteById.get(item.videoId);
            const startAt = original
              ? resumeTarget({
                  progress: original.progress ?? 0,
                  resumeAt: undefined,
                  duration: original.duration,
                })
              : 0;
            return (
              <VideoListCard
                key={item.videoId}
                item={item}
                variant="list"
                bleed={20}
                onPress={() =>
                  router.push({
                    pathname: '/player',
                    params: {
                      videoId: item.videoId,
                      title: original?.title ?? item.title,
                      author: original?.author ?? item.channelTitle,
                      ...(startAt > 0 ? { startAt: String(startAt) } : {}),
                    },
                  } as any)
                }
              />
            );
          })
        )}

        {history.length > 0 ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800' }}>{tr("最近观看")}</Text>
              <Pressable onPress={() => router.push('/history' as any)} radius={RADIUS.pill} style={styles.viewAll}>
                <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>{tr("全部")}</Text>
              </Pressable>
            </View>
            {translatedHistoryPreview.map((item) => {
              const original = historyById.get(item.videoId);
              const startAt = original ? resumeTarget(original) : 0;
              return (
                <VideoListCard
                  key={`history-${item.videoId}`}
                  item={item}
                  variant="list"
                  bleed={20}
                  showRemoveHistory
                  onPress={() =>
                    router.push({
                      pathname: '/player',
                      params: {
                        videoId: item.videoId,
                        title: original?.title ?? item.title,
                        author: original?.author ?? item.channelTitle,
                        ...(startAt > 0 ? { startAt: String(startAt) } : {}),
                      },
                    } as any)
                  }
                />
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 12,
  },
  viewAll: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
    padding: 14,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  todayAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: RADIUS.pill,
  },
  goalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
  },
  entryRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  entryCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
  },
  entryIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
