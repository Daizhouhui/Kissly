import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTranslatedTitles } from '../src/hooks/useTranslatedTitles';
import { useAppStore } from '../src/core/store';
import { favoriteToVideoItem } from '../src/core/videoAdapters';
import { parseStartAt } from '../src/core/watchProgress';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { appAlert as Alert } from '../src/ui/app-alert';
import { AppPressable } from '../src/ui/app-pressable';
import { ManageBar, NavHeader, SelectionCircle } from '../src/ui/components';
import { useShowExplainerCopy } from '../src/ui/explainer-copy';
import { useAppTheme } from '../src/ui/theme';
import { VideoListCard } from '../src/ui/VideoListCard';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


const Pressable = AppPressable;

function formatTime(value: number) {
  if (!isFinite(value) || value < 0) value = 0;
  const total = Math.floor(value);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

type FavoriteTab = 'video' | 'sentence';

function FavoritesEmpty({
  icon,
  title,
  desc,
}: {
  icon: any;
  title: string;
  desc: string;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.emptyCard}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.colors.primarySoft }]}>
        <Ionicons name={icon} size={30} color={theme.colors.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>{title}</Text>
      {desc ? (
        <Text style={[styles.emptyDesc, { color: theme.colors.textSecondary }]}>
          {desc}
        </Text>
      ) : null}
    </View>
  );
}

export default function FavoritesScreen() {
  useI18n();
  const theme = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const insets = useSafeAreaInsets();
  const showExplainer = useShowExplainerCopy();
  const favorites = useAppStore((state) => state.favorites);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);
  const removeFavoriteVideos = useAppStore((state) => state.removeFavorites);
  const removeSentenceFavorite = useAppStore((state) => state.removeSentenceFavorite);
  const removeSentenceFavorites = useAppStore((state) => state.removeSentenceFavorites);
  const [tab, setTab] = useState<FavoriteTab>(
    params.tab === 'sentence' ? 'sentence' : 'video'
  );
  const [manage, setManage] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (params.tab === 'sentence' || params.tab === 'video') {
      setTab(params.tab);
      setSelectedIds(new Set());
      setManage(false);
    }
  }, [params.tab]);

  const favoriteVideoItems = useMemo(
    () => favorites.map(favoriteToVideoItem),
    [favorites]
  );
  const translatedFavoriteItems = useTranslatedTitles(favoriteVideoItems);
  const favoriteById = useMemo(
    () => new Map(favorites.map((item) => [item.videoId, item])),
    [favorites]
  );

  const tabs: Array<{ id: FavoriteTab; label: string; count: number }> = [
    { id: 'video', label: tr("视频"), count: favorites.length },
    { id: 'sentence', label: tr("句子"), count: sentenceFavorites.length },
  ];

  const currentIds =
    tab === 'video'
      ? favorites.map((item) => item.videoId)
      : sentenceFavorites.map((item) => item.id);
  const manageAvailable = currentIds.length > 0;
  const allSelected = currentIds.length > 0 && selectedIds.size === currentIds.length;

  const exitManage = () => {
    setManage(false);
    setSelectedIds(new Set());
  };

  const toggleManage = () => {
    if (manage) {
      exitManage();
      return;
    }
    setSelectedIds(new Set());
    setManage(true);
  };

  const changeTab = (next: FavoriteTab) => {
    if (next === tab) return;
    setTab(next);
    exitManage();
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(currentIds));
  };

  const confirmDelete = () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    const kind = tab;
    Alert.alert(
      kind === 'video' ? tr("删除收藏视频") : tr("删除收藏句子"),
      tr("确定删除选中的 {count} 项吗？", { count: ids.length }),
      [
        { text: tr("取消"), style: 'cancel' },
        {
          text: tr("删除"),
          style: 'destructive',
          onPress: () => {
            if (kind === 'video') removeFavoriteVideos(ids);
            else removeSentenceFavorites(ids);
            exitManage();
          },
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader
        title={tr("我的收藏")}
        subtitle={
          manage
            ? tr("已选 {count} 项", { count: selectedIds.size })
            : favorites.length === 0 && sentenceFavorites.length === 0
              ? tr("收藏喜欢的视频和句子，方便稍后回看")
              : tr("{videos} 个视频 · {sentences} 个句子", {
                  videos: favorites.length,
                  sentences: sentenceFavorites.length,
                })
        }
        right={
          manageAvailable ? (
            <Pressable
              hitSlop={8}
              onPress={toggleManage}
              feedback="ripple"
              radius={RADIUS.pill}
              style={{
                height: 34,
                paddingHorizontal: 10,
                borderRadius: RADIUS.pill,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  color: manage ? theme.colors.primary : theme.colors.textSecondary,
                  fontSize: 13,
                  fontWeight: '700',
                }}
              >
                {manage ? tr("完成") : tr("管理")}
              </Text>
            </Pressable>
          ) : null
        }
      />

      <View style={styles.tabRow}>
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => changeTab(item.id)}
              style={[
                styles.tab,
                {
                  backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                },
              ]}
            >
              <Text
                style={[
                  styles.tabLabel,
                  {
                    color: active ? theme.colors.primary : theme.colors.textSecondary,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
              >
                {item.label} {item.count}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'video' ? (
        <FlatList
          style={{ flex: 1 }}
          data={translatedFavoriteItems}
          keyExtractor={(item) => item.videoId}
          contentContainerStyle={[
            styles.listContent,
            translatedFavoriteItems.length === 0 && styles.emptyListContent,
            manage && { paddingBottom: 100 + insets.bottom },
          ]}
          renderItem={({ item }) => {
            const selected = selectedIds.has(item.videoId);
            const original = favoriteById.get(item.videoId);
            return (
              <VideoListCard
                item={item}
                bleed={20}
                menuEnabled={!manage}
                accessory={manage ? <SelectionCircle selected={selected} /> : undefined}
                onPress={() => {
                  if (manage) {
                    toggleSelection(item.videoId);
                    return;
                  }
                  router.push({
                    pathname: '/player',
                    params: {
                      videoId: item.videoId,
                      title: original?.title ?? item.title,
                      author: original?.author ?? item.channelTitle,
                    },
                  } as any);
                }}
              />
            );
          }}
          ListEmptyComponent={
            <FavoritesEmpty
              icon="bookmark-outline"
              title={tr("还没有收藏视频")}
              desc={showExplainer ? tr("播放器底部点书签，喜欢的视频会留在这里。") : ''}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={sentenceFavorites}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            sentenceFavorites.length === 0 && styles.emptyListContent,
            manage && { paddingBottom: 100 + insets.bottom },
          ]}
          renderItem={({ item }) => {
            const selected = selectedIds.has(item.id);
            return (
              <Pressable
                accessibilityState={manage ? { selected } : undefined}
                feedback="ripple"
                style={[
                  styles.sentenceCard,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                  },
                ]}
                onPress={() => {
                  if (manage) {
                    toggleSelection(item.id);
                    return;
                  }
                  const startAt = parseStartAt(item.start);
                  router.push({
                    pathname: '/player',
                    params: {
                      videoId: item.videoId,
                      title: item.videoTitle,
                      author: item.videoAuthor,
                      ...(startAt > 0 ? { startAt: String(startAt) } : {}),
                    },
                  } as any);
                }}
              >
                  <View
                    style={[styles.sentenceIcon, { backgroundColor: theme.colors.primarySoft }]}
                  >
                    <Ionicons name="heart" size={18} color={theme.colors.primary} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[styles.sentenceText, { color: theme.colors.text }]}
                      numberOfLines={2}
                    >
                      {item.text}
                    </Text>
                    {item.translation ? (
                      <Text
                        style={[styles.sentenceTranslation, { color: theme.colors.textSecondary }]}
                        numberOfLines={2}
                      >
                        {item.translation}
                      </Text>
                    ) : null}
                    <Text
                      style={[styles.sentenceMeta, { color: theme.colors.textTertiary }]}
                      numberOfLines={1}
                    >
                      {item.videoTitle} · {formatTime(item.start)}
                    </Text>
                  </View>
                  {manage ? (
                    <SelectionCircle selected={selected} />
                  ) : (
                    <Pressable
                      onPress={() => removeSentenceFavorite(item.id)}
                      hitSlop={8}
                      style={[
                        styles.removeButton,
                        {
                          backgroundColor: theme.colors.primarySoft,
                        },
                      ]}
                    >
                      <Ionicons name="heart-dislike-outline" size={17} color={theme.colors.primary} />
                    </Pressable>
                  )}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <FavoritesEmpty
              icon="chatbubble-ellipses-outline"
              title={tr("还没有收藏句子")}
              desc={showExplainer ? tr("字幕稿里当前播放的句子会出现爱心，点一下就收藏。") : ''}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      {manage ? (
        <ManageBar
          selectedCount={selectedIds.size}
          allSelected={allSelected}
          onToggleAll={toggleAll}
          onDelete={confirmDelete}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
  },
  tab: {
    flex: 1,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 14,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: { fontSize: 13 },
  listContent: { paddingHorizontal: 20, paddingBottom: 30, flexGrow: 1 },
  emptyListContent: {
    justifyContent: 'center',
    paddingBottom: 70,
  },
  emptyCard: {
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: 'center',
    marginHorizontal: 4,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: RADIUS.pill,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 280,
  },
  sentenceCard: {
    flexDirection: 'row',
    gap: 11,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    padding: 12,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sentenceIcon: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  sentenceText: { fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  sentenceTranslation: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  sentenceMeta: { fontSize: 10.5, marginTop: 7 },
  removeButton: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.pill,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
