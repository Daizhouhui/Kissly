import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../../src/core/store';
import { dueWordCount } from '../../src/core/srs';
import { favoriteToVideoItem, historyToVideoItem } from '../../src/core/videoAdapters';
import { resumeTarget } from '../../src/core/watchProgress';
import { useTranslatedTitles } from '../../src/hooks/useTranslatedTitles';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { VideoListCard } from '../../src/ui/VideoListCard';

const Pressable = AppPressable;

export default function LearningScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const showExplainer = useShowExplainerCopy();
  const favorites = useAppStore((state) => state.favorites);
  const history = useAppStore((state) => state.history);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);
  const dueWords = useMemo(() => dueWordCount(vocabulary), [vocabulary]);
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

  const weekCount = favorites.filter((item) => Date.now() - item.savedAt < 7 * 86400000).length;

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
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.8 }}>学习</Text>
            {showExplainer ? (
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, marginTop: 4 }}>
                把收藏的视频集中到这里，随时接着看
              </Text>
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

        <View
          style={[
            styles.statsCard,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Pressable
            onPress={() => router.push('/favorites' as any)}
            accessibilityLabel="查看全部收藏视频"
            radius={0}
            style={styles.statsHalf}
          >
            <View style={styles.statsCopy}>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 11, fontWeight: '600' }}>收藏视频</Text>
              <Text style={{ color: theme.colors.text, fontSize: 26, fontWeight: '900', marginTop: 2 }}>{favorites.length}</Text>
              <Text
                style={{ color: theme.colors.textTertiary, fontSize: 10.5, marginTop: 2 }}
                numberOfLines={1}
              >
                本周新增 {weekCount} 个
              </Text>
            </View>
            <View style={[styles.statsAction, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="bookmark" size={20} color={theme.colors.primary} />
            </View>
          </Pressable>
          <View style={[styles.statsDivider, { backgroundColor: theme.colors.border }]} />
          <Pressable
            onPress={() => router.push('/history' as any)}
            accessibilityLabel="查看全部观看记录"
            radius={0}
            style={styles.statsHalf}
          >
            <View style={styles.statsCopy}>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 11, fontWeight: '600' }}>最近观看</Text>
              <Text style={{ color: theme.colors.text, fontSize: 26, fontWeight: '900', marginTop: 2 }}>{history.length}</Text>
              {showExplainer ? (
                <Text
                  style={{ color: theme.colors.textTertiary, fontSize: 10.5, marginTop: 2 }}
                  numberOfLines={1}
                >
                  按打开时间排序
                </Text>
              ) : null}
            </View>
            <View style={[styles.statsAction, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="play-circle" size={21} color={theme.colors.primary} />
            </View>
          </Pressable>
        </View>

        <View style={[styles.todayCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>今日待学</Text>
            <Text style={{ color: theme.colors.text, fontSize: 20, fontWeight: '900', marginTop: 4 }}>
              {dueWords > 0 ? `${dueWords} 个生词待复习` : sentenceFavorites.length > 0 ? `${sentenceFavorites.length} 条句收藏` : '今天还没有学习任务'}
            </Text>
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 4 }} numberOfLines={1}>
              {lastWatched
                ? `上次看到：${lastWatched.title ?? '未命名视频'}`
                : '长按字幕单词或收藏好句，这里会汇总待学内容'}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push((dueWords > 0 ? '/vocabulary' : lastWatched ? `/player?videoId=${lastWatched.videoId}` : '/vocabulary') as any)}
            style={[styles.todayAction, { backgroundColor: theme.colors.primary }]}
          >
            <Ionicons name={dueWords > 0 ? 'albums-outline' : 'play'} size={15} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
              {dueWords > 0 ? '去复习' : lastWatched ? '继续看' : '生词本'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.entryRow}>
          {[
            { icon: 'book-outline' as const, label: '生词本', sub: `${vocabulary.length} 词`, route: '/vocabulary' },
            { icon: 'chatbubble-ellipses-outline' as const, label: '句收藏', sub: `${sentenceFavorites.length} 句`, route: '/vocabulary' },
            { icon: 'stats-chart-outline' as const, label: '学习统计', sub: '近 7 天', route: '/learning-stats' },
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
          <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800' }}>我的收藏</Text>
          {favorites.length > 0 ? (
            <Pressable
              onPress={() => router.push('/favorites' as any)}
              hitSlop={8}
              radius={RADIUS.pill}
              accessibilityLabel="查看全部收藏视频"
              style={styles.viewAll}
            >
              <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>全部</Text>
            </Pressable>
          ) : null}
        </View>

        {favorites.length === 0 ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.card,
              borderRadius: RADIUS.card,
              ...CONTINUOUS_CORNER,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.colors.border,
              padding: 28,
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
            <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800' }}>还没有收藏</Text>
            {showExplainer ? (
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 12.5,
                  lineHeight: 19,
                  textAlign: 'center',
                  marginTop: 6,
                  marginBottom: 18,
                }}
              >
                在播放器里点“收藏”，视频会出现在这里；不用再翻订阅流去找。
              </Text>
            ) : null}
            <Pressable
              tone="onColor"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 7,
                height: 44,
                paddingHorizontal: 18,
                borderRadius: RADIUS.control,
                backgroundColor: theme.colors.primary,
              }}
              onPress={() => router.push('/' as any)}
            >
              <Ionicons name="play" size={16} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>去发现视频</Text>
            </Pressable>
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
              <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800' }}>最近观看</Text>
              <Pressable onPress={() => router.push('/history' as any)} radius={RADIUS.pill} style={styles.viewAll}>
                <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>全部</Text>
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
  statsCard: {
    marginTop: 20,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'stretch',
    overflow: 'hidden',
  },
  statsHalf: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  statsCopy: { flex: 1, minWidth: 0 },
  statsAction: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsDivider: {
    width: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 9,
    paddingRight: 12,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  thumbWrap: { width: 132, aspectRatio: 16 / 9, borderRadius: RADIUS.control, ...CONTINUOUS_CORNER, overflow: 'hidden' },
  playBadge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0,0,0,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, minWidth: 0 },
  removeButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  historyThumb: { width: 100, aspectRatio: 16 / 9, borderRadius: RADIUS.control, ...CONTINUOUS_CORNER },
  todayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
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
