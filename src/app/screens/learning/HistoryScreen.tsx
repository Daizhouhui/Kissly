import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HISTORY_LIMIT, type HistoryItem } from '@/src/core/learning';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';
import { asHref, playerHref } from '@/src/app/nav/routes';
import { formatPercent, relativeTime } from '@/src/app/format';
import { useTriggerRefs } from '@/src/app/a11y/triggerRefs';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  NavHeader,
  SkeletonList,
} from '@/src/ui/components/index';
import { VideoCard } from '@/src/app/screens/shared/VideoCard';
import { VideoActionSheet } from '@/src/app/screens/shared/VideoActionSheet';
import { useVideoActions } from '@/src/app/screens/shared/useVideoActions';
import type { VideoPanelEntity } from '@/src/app/screens/shared/videoActions';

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

export default function HistoryScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [manage, setManage] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const batchDeleteTriggerRef = useRef<unknown>(null);
  const { getRef, setRef } = useTriggerRefs();

  const resource = useAsyncResource(() => learning.history.list(), []);
  const reload = resource.reload;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const items = resource.state.status === 'data' ? resource.state.value : [];
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.videoId));

  const [panelEntity, setPanelEntity] = useState<VideoPanelEntity | null>(null);
  const fallbackHistory: HistoryItem = {
    videoId: '',
    title: '',
    author: '',
    savedAt: 0,
    lastWatchedAt: 0,
    progress: 0,
  };
  const { actions, dispatch } = useVideoActions({
    entity: panelEntity ?? { kind: 'history', video: fallbackHistory },
    onHistoryChanged: () => {
      const removedId = panelEntity?.video.videoId;
      if (!removedId) return;
      resource.setData(items.filter((video) => video.videoId !== removedId));
    },
  });

  const exitManage = () => {
    setManage(false);
    setSelected(new Set());
  };

  useAndroidBackHandler(() => {
    if (confirmOpen) {
      setConfirmOpen(false);
      return true;
    }
    if (manage) {
      exitManage();
      return true;
    }
    return false;
  }, manage || confirmOpen);

  const toggleSelected = (videoId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.videoId)));
  };

  const confirmDelete = async () => {
    setBusy(true);
    const ids = Array.from(selected);
    const result = await learning.history.remove(ids);
    setBusy(false);
    setConfirmOpen(false);
    if (!result.ok) {
      toast.error(t('common.failed', { message: result.error.message }));
      return;
    }
    resource.setData(result.value);
    setSelected(new Set());
    if (result.value.length === 0) setManage(false);
    toast.success(t('common.deleted'));
  };

  const openVideo = (item: HistoryItem) => {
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

  const toolRow = manage ? (
    <View style={styles.toolRow}>
      <Text style={[styles.toolText, { color: theme.colors.textSecondary }]}>
        {t('history.selected', { count: selected.size })}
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
          triggerRef={batchDeleteTriggerRef}
        />
        <HeaderTextButton
          label={t('history.done')}
          onPress={exitManage}
          accessibilityLabel={t('a11y.doneButton')}
        />
      </View>
    </View>
  ) : (
    <View style={styles.toolRow}>
      <Text style={[styles.toolText, { color: theme.colors.textSecondary }]}>
        {t('history.subtitle', { limit: HISTORY_LIMIT })}
      </Text>
      {items.length > 0 ? (
        <HeaderTextButton
          label={t('history.manage')}
          onPress={() => setManage(true)}
          accessibilityLabel={t('a11y.manageButton')}
        />
      ) : null}
    </View>
  );

  const body = () => {
    if (resource.state.status === 'loading') {
      return (
        <View style={styles.skeletonWrap}>
          <SkeletonList variant="videoRow" count={6} />
        </View>
      );
    }
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    if (items.length === 0) {
      return (
        <EmptyState
          icon="time-outline"
          title={t('history.emptyTitle')}
          body={t('history.emptyBody')}
          actionLabel={t('common.goHome')}
          onAction={() => router.replace(asHref('/'))}
        />
      );
    }
    return (
      <FlatList
        data={items}
        keyExtractor={(item) => item.videoId}
        renderItem={({ item }) => {
          const checked = selected.has(item.videoId);
          const percent = formatPercent(item.progress);
          return (
            <View ref={setRef(item.videoId)} style={styles.row}>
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
                  subtitle={t('history.lastWatched', { time: relativeTime(item.lastWatchedAt, t) })}
                  onPress={() => (manage ? toggleSelected(item.videoId) : openVideo(item))}
                  onLongPress={
                    manage ? undefined : () => setPanelEntity({ kind: 'history', video: item })
                  }
                  triggerRef={getRef(item.videoId)}
                />
                {!manage ? (
                  <Text style={[styles.resumeHint, { color: theme.colors.textTertiary }]}>
                    {t('history.resume')} · {t('history.watchedPercent', { percent })}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        }}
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
      <NavHeader title={t('history.title')} onBack={() => router.back()} />
      <View style={styles.headerBlock}>{toolRow}</View>
      <View style={styles.flex}>{body()}</View>
      <ConfirmDialog
        visible={confirmOpen}
        title={t('history.deleteTitle')}
        message={t('history.deleteBody', { count: selected.size })}
        confirmLabel={t('common.delete')}
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setConfirmOpen(false)}
        returnFocusRef={batchDeleteTriggerRef}
      />
      <VideoActionSheet
        visible={panelEntity !== null}
        title={panelEntity?.video.title}
        actions={actions}
        onSelect={(id) => {
          if (panelEntity) dispatch(id, panelEntity);
          setPanelEntity(null);
        }}
        onClose={() => setPanelEntity(null)}
        returnFocusRef={panelEntity ? getRef(panelEntity.video.videoId) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  headerBlock: { paddingHorizontal: 20 },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
    marginBottom: 8,
  },
  toolText: { ...TYPE_SCALE.rowDescription, flexShrink: 1, fontVariant: ['tabular-nums'] },
  toolActions: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  textButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  textButtonLabel: { fontSize: FONT_SIZE.body, fontWeight: FONT_WEIGHT.medium },
  listContent: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  skeletonWrap: {
    paddingHorizontal: 20,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkbox: {
    width: 36,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeHint: {
    ...TYPE_SCALE.fieldHelper,
    marginTop: -4,
    marginBottom: 10,
    marginLeft: 2,
    fontVariant: ['tabular-nums'],
  },
});
