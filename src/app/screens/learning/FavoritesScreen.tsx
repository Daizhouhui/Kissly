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
  SegmentedControl,
} from '@/src/ui/components/index';
import { VideoCard } from '@/src/app/screens/shared/VideoCard';

type FavoritesData = {
  videos: FavoriteItem[];
  sentences: SentenceFavorite[];
};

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

  const header = (
    <View style={styles.headerBlock}>
      <Text style={[styles.counts, { color: theme.colors.textSecondary }]}>
        {t('favorites.counts', { videos: data.videos.length, sentences: data.sentences.length })}
      </Text>
      <SegmentedControl
        options={[
          { value: 'video', label: t('favorites.tabVideo') },
          { value: 'sentence', label: t('favorites.tabSentence') },
        ]}
        value={tab}
        onChange={(value) => switchTab(value as FavoritesTab)}
        accessibilityLabel={t('favorites.title')}
      />
      {currentIds.length > 0 ? (
        <View style={styles.manageRow}>
          {manage ? (
            <>
              <Text style={[styles.selectedText, { color: theme.colors.textSecondary }]}>
                {t('favorites.selected', { count: selected.size })}
              </Text>
              <View style={styles.manageActions}>
                <AppButton
                  label={allSelected ? t('common.deselectAll') : t('common.selectAll')}
                  tone="ghost"
                  compact
                  onPress={toggleSelectAll}
                  accessibilityLabel={
                    allSelected ? t('a11y.deselectAllButton') : t('a11y.selectAllButton')
                  }
                />
                <AppButton
                  label={t('common.delete')}
                  tone="danger"
                  compact
                  disabled={selected.size === 0}
                  onPress={() => setConfirmOpen(true)}
                  accessibilityLabel={t('a11y.batchDeleteButton')}
                />
                <AppButton
                  label={t('favorites.done')}
                  tone="secondary"
                  compact
                  onPress={exitManage}
                  accessibilityLabel={t('a11y.doneButton')}
                />
              </View>
            </>
          ) : (
            <AppButton
              label={t('favorites.manage')}
              tone="ghost"
              compact
              onPress={() => setManage(true)}
              accessibilityLabel={t('a11y.manageButton')}
            />
          )}
        </View>
      ) : null}
    </View>
  );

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
            borderColor: checked ? theme.colors.primary : theme.colors.border,
            opacity: pressed ? 0.8 : 1,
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
          ListHeaderComponent={header}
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
        ListHeaderComponent={header}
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
      <NavHeader
        title={t('favorites.title')}
        subtitle={t('favorites.subtitle')}
        onBack={() => router.back()}
      />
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
  listContent: { paddingHorizontal: 16, maxWidth: 720, width: '100%', alignSelf: 'center' },
  headerBlock: { gap: 10, paddingTop: 8, paddingBottom: 10 },
  counts: { fontSize: 13, fontVariant: ['tabular-nums'] },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  selectedText: { fontSize: 13, fontVariant: ['tabular-nums'] },
  manageActions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  videoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkbox: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  sentenceCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 10,
  },
  sentenceText: { fontSize: 14.5, fontWeight: '600', lineHeight: 21 },
  sentenceTranslation: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  sentenceMeta: { fontSize: 11.5, marginTop: 6 },
});
