import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { err, ok, type Result } from '@/src/core/foundation';
import type { FavoriteItem, SentenceFavorite } from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { asHref, parseFavoritesTab, playerHref, type FavoritesTab } from '@/src/app/nav/routes';
import { formatDuration, relativeTime } from '@/src/app/format';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavHeader,
} from '@/src/ui/components/index';
import { VideoCard } from '@/src/app/screens/shared/VideoCard';

type FavoritesData = {
  videos: FavoriteItem[];
  sentences: SentenceFavorite[];
};

/** Trancy 生词本同款下划线 tab：文字 15/600，激活 accent 字 + 2.5dp 胶囊下划线，非激活灰。 */
function UnderlineTabs({
  tabs,
  value,
  onChange,
  accessibilityLabel,
}: {
  tabs: ReadonlyArray<{ value: FavoritesTab; label: string }>;
  value: FavoritesTab;
  onChange: (value: FavoritesTab) => void;
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={styles.tabsRow}
    >
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            onPress={() => onChange(tab.value)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.tabItem, { opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={styles.tabStack}>
              <Text
                style={[
                  styles.tabLabel,
                  { color: selected ? theme.colors.primary : theme.colors.textSecondary },
                ]}
              >
                {tab.label}
              </Text>
              <View
                style={[
                  styles.tabUnderline,
                  { backgroundColor: selected ? theme.colors.primary : 'transparent' },
                ]}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 工具行文字按钮（Trancy 灰字形态，触达 ≥44dp）。 */
function HeaderTextButton({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.textButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[styles.textButtonLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

export default function FavoritesScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<FavoritesTab>(() => parseFavoritesTab(params.tab));
  const [manage, setManage] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const resource = useAsyncResource(async (): Promise<Result<FavoritesData>> => {
    const [videos, sentences] = await Promise.all([
      learning.favorites.list(),
      learning.sentences.list(),
    ]);
    if (!videos.ok) return err(videos.error);
    if (!sentences.ok) return err(sentences.error);
    return ok({ videos: videos.value, sentences: sentences.value });
  }, []);
  const reload = resource.reload;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const data: FavoritesData = useMemo(
    () => (resource.state.status === 'data' ? resource.state.value : { videos: [], sentences: [] }),
    [resource.state],
  );

  const switchTab = (next: FavoritesTab) => {
    setTab(next);
    setManage(false);
    setSelected(new Set());
  };

  const exitManage = () => {
    setManage(false);
    setSelected(new Set());
  };

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const currentIds = useMemo(
    () =>
      tab === 'video'
        ? data.videos.map((item) => item.videoId)
        : data.sentences.map((item) => item.id),
    [data, tab],
  );
  const allSelected = currentIds.length > 0 && currentIds.every((id) => selected.has(id));

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(currentIds));
  };

  const confirmDelete = async () => {
    setBusy(true);
    const ids = Array.from(selected);
    const result =
      tab === 'video'
        ? await learning.favorites.removeMany(ids)
        : await learning.sentences.removeMany(ids);
    setBusy(false);
    setConfirmOpen(false);
    if (!result.ok) {
      toast.error(t('common.failed', { message: result.error.message }));
      return;
    }
    const nextData: FavoritesData =
      tab === 'video'
        ? { ...data, videos: result.value as FavoriteItem[] }
        : { ...data, sentences: result.value as SentenceFavorite[] };
    resource.setData(nextData);
    setSelected(new Set());
    if (currentIds.length - ids.length === 0) setManage(false);
    toast.success(t('common.deleted'));
  };

  const openVideo = (item: {
    videoId: string;
    title: string;
    author: string;
    thumbnail?: string;
    resumeAt?: number;
  }) => {
    router.push(
      asHref(
        playerHref({
          videoId: item.videoId,
          title: item.title,
          author: item.author,
          poster: item.thumbnail,
          startAt:
            item.resumeAt && item.resumeAt > 0 ? String(Math.floor(item.resumeAt)) : undefined,
        }),
      ),
    );
  };

  const renderVideo = (item: FavoriteItem) => {
    const checked = selected.has(item.videoId);
    return (
      <View style={styles.videoRow}>
        {manage ? (
          <Pressable
            onPress={() => toggleSelected(item.videoId)}
            accessibilityRole="checkbox"
            accessibilityLabel={t('a11y.selectItem', { label: item.title })}
            accessibilityState={{ checked }}
            hitSlop={6}
            style={({ pressed }) => [styles.checkbox, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons
              name={checked ? 'checkbox' : 'square-outline'}
              size={22}
              color={checked ? theme.colors.primary : theme.colors.textTertiary}
            />
          </Pressable>
        ) : null}
        <View style={styles.flex}>
          <VideoCard
            video={{
              videoId: item.videoId,
              title: item.title,
              channelTitle: item.author,
              thumbnail: item.thumbnail,
              duration: item.duration,
              progress: item.progress,
            }}
            subtitle={t('favorites.savedAt', { time: relativeTime(item.savedAt, t) })}
            onPress={() => (manage ? toggleSelected(item.videoId) : openVideo(item))}
          />
        </View>
      </View>
    );
  };

  const renderSentence = (item: SentenceFavorite) => {
    const checked = selected.has(item.id);
    return (
      <Pressable
        onPress={() =>
          manage
            ? toggleSelected(item.id)
            : openVideo({
                videoId: item.videoId,
                title: item.videoTitle,
                author: item.videoAuthor,
                thumbnail: item.thumbnail,
                resumeAt: item.start,
              })
        }
        accessibilityRole="button"
        accessibilityLabel={t('a11y.sentenceRow', { text: item.text })}
        accessibilityState={{ selected: checked }}
        style={({ pressed }) => [
          styles.sentenceCard,
          {
            backgroundColor: theme.colors.card,
            borderColor: checked ? theme.colors.primary : 'transparent',
            opacity: pressed ? 0.9 : 1,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          },
        ]}
      >
        {manage ? (
          <Ionicons
            name={checked ? 'checkbox' : 'square-outline'}
            size={22}
            color={checked ? theme.colors.primary : theme.colors.textTertiary}
          />
        ) : null}
        <View style={styles.flex}>
          <Text style={[styles.sentenceText, { color: theme.colors.text }]}>{item.text}</Text>
          <Text style={[styles.sentenceTranslation, { color: theme.colors.textSecondary }]}>
            {item.translation || t('favorites.noTranslation')}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.sentenceMeta, { color: theme.colors.textTertiary }]}
          >
            {item.videoTitle} · {formatDuration(item.start)} ·{' '}
            {t('favorites.savedAt', { time: relativeTime(item.savedAt, t) })}
          </Text>
        </View>
      </Pressable>
    );
  };

  const toolRow = manage ? (
    <View style={styles.toolRow}>
      <Text style={[styles.toolText, { color: theme.colors.textSecondary }]}>
        {t('favorites.selected', { count: selected.size })}
      </Text>
      <View style={styles.toolActions}>
        <HeaderTextButton
          label={allSelected ? t('common.deselectAll') : t('common.selectAll')}
          onPress={toggleSelectAll}
          accessibilityLabel={allSelected ? t('a11y.deselectAllButton') : t('a11y.selectAllButton')}
        />
        <AppButton
          label={t('common.delete')}
          tone="danger"
          compact
          disabled={selected.size === 0}
          onPress={() => setConfirmOpen(true)}
          accessibilityLabel={t('a11y.batchDeleteButton')}
        />
        <HeaderTextButton
          label={t('favorites.done')}
          onPress={exitManage}
          accessibilityLabel={t('a11y.doneButton')}
        />
      </View>
    </View>
  ) : (
    <View style={styles.toolRow}>
      <Text style={[styles.toolText, { color: theme.colors.textSecondary }]}>
        {t('favorites.counts', { videos: data.videos.length, sentences: data.sentences.length })}
      </Text>
      {currentIds.length > 0 ? (
        <HeaderTextButton
          label={t('favorites.manage')}
          onPress={() => setManage(true)}
          accessibilityLabel={t('a11y.manageButton')}
        />
      ) : null}
    </View>
  );

  const body = () => {
    if (resource.state.status === 'loading') return <LoadingState />;
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    if (tab === 'video') {
      if (data.videos.length === 0) {
        return (
          <EmptyState
            icon="bookmark-outline"
            title={t('favorites.emptyVideoTitle')}
            body={t('favorites.emptyVideoBody')}
          />
        );
      }
      return (
        <FlatList
          data={data.videos}
          keyExtractor={(item) => item.videoId}
          renderItem={({ item }) => renderVideo(item)}
          contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
        />
      );
    }
    if (data.sentences.length === 0) {
      return (
        <EmptyState
          icon="chatbubble-ellipses-outline"
          title={t('favorites.emptySentenceTitle')}
          body={t('favorites.emptySentenceBody')}
        />
      );
    }
    return (
      <FlatList
        data={data.sentences}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => renderSentence(item)}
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
      <NavHeader title={t('favorites.title')} onBack={() => router.back()} />
      <View style={styles.headerBlock}>
        <UnderlineTabs
          accessibilityLabel={t('favorites.title')}
          tabs={[
            { value: 'video', label: t('favorites.tabVideo') },
            { value: 'sentence', label: t('favorites.tabSentence') },
          ]}
          value={tab}
          onChange={switchTab}
        />
        {toolRow}
      </View>
      <View style={styles.flex}>{body()}</View>
      <ConfirmDialog
        visible={confirmOpen}
        title={
          tab === 'video' ? t('favorites.deleteVideoTitle') : t('favorites.deleteSentenceTitle')
        }
        message={t('favorites.deleteBody', { count: selected.size })}
        confirmLabel={t('common.delete')}
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setConfirmOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  headerBlock: { paddingHorizontal: 20 },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 28, minHeight: 44 },
  tabItem: { minHeight: 44, justifyContent: 'center' },
  tabStack: { alignItems: 'stretch' },
  tabLabel: { fontSize: 15, fontWeight: '600' },
  tabUnderline: { height: 2.5, borderRadius: 999, marginTop: 3 },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
    marginBottom: 8,
  },
  toolText: { fontSize: 13, fontVariant: ['tabular-nums'] },
  toolActions: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  textButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  textButtonLabel: { fontSize: 14, fontWeight: '500' },
  listContent: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  videoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkbox: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  sentenceCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 12,
  },
  sentenceText: { fontSize: 16, fontWeight: '600' },
  sentenceTranslation: { fontSize: 14, marginTop: 6 },
  sentenceMeta: { fontSize: 12.5, marginTop: 8 },
});
