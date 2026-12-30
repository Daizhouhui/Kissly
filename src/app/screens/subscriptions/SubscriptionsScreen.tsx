import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { Result } from '@/src/core/foundation';
import { FONT_SIZE, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { filterSubscriptions, type Subscription } from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { subscriptions } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';
import { asHref, addSubscriptionHref, channelHref } from '@/src/app/nav/routes';
import { useTriggerRefs } from '@/src/app/a11y/triggerRefs';
import { presentError } from '@/src/app/errors/presentError';
import { pickTextFile, shareTextFile } from '@/src/app/files/fileTransfer';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  NavHeader,
  SearchField,
  Skeleton,
  SkeletonList,
} from '@/src/ui/components/index';
import { ChannelAvatar } from '@/src/app/screens/shared/ChannelAvatar';

type PendingDelete = { kind: 'single'; item: Subscription } | { kind: 'batch' } | null;

/** 首屏加载骨架：搜索/按钮/计数行占位 + 圆形头像行骨架（真实频道行无缩略图）。 */
const SubscriptionsSkeleton = () => (
  <View style={styles.skeletonContent}>
    <View style={styles.headerSkeleton}>
      <Skeleton height={52} radius={999} />
      <View style={styles.actionsRow}>
        <Skeleton width={92} height={44} radius={999} />
        <Skeleton width={92} height={44} radius={999} />
        <Skeleton width={92} height={44} radius={999} />
      </View>
      <View style={styles.metaRow}>
        <Skeleton width="42%" height={12} radius={6} />
        <Skeleton width={64} height={36} radius={999} />
      </View>
    </View>
    <SkeletonList variant="avatarRow" count={6} />
  </View>
);

export default function SubscriptionsScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [manage, setManage] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<PendingDelete>(null);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const movingRef = useRef(false);
  const batchDeleteTriggerRef = useRef<unknown>(null);
  const { getRef, setRef } = useTriggerRefs();

  const resource = useAsyncResource(
    (): Promise<Result<Subscription[]>> => subscriptions.list(),
    [],
  );
  const reload = resource.reload;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const items = useMemo(
    () => (resource.state.status === 'data' ? resource.state.value : []),
    [resource.state],
  );
  const filtered = useMemo(() => filterSubscriptions(items, query), [items, query]);
  const indexById = useMemo(
    () => new Map(items.map((entry, index) => [entry.channelId, index])),
    [items],
  );
  const allSelected = filtered.length > 0 && filtered.every((item) => selected.has(item.channelId));

  const exitManage = () => {
    setManage(false);
    setSelected(new Set());
  };

  useAndroidBackHandler(
    () => {
      if (pending) {
        setPending(null);
        return true;
      }
      if (manage) {
        exitManage();
        return true;
      }
      return false;
    },
    manage || pending !== null,
  );

  const toggleSelected = (channelId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(filtered.map((item) => item.channelId)));
  };

  const move = async (index: number, delta: -1 | 1) => {
    if (movingRef.current) return;
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    movingRef.current = true;
    setMoving(true);
    try {
      const result = await subscriptions.reorder(next);
      if (result.ok) resource.setData(result.value);
      else
        toast.error(
          t('subscriptions.removeFailed', { message: presentError(result.error, t).message }),
        );
    } finally {
      movingRef.current = false;
      setMoving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pending) return;
    setBusy(true);
    const ids = pending.kind === 'single' ? [pending.item.channelId] : Array.from(selected);
    const result = await subscriptions.removeMany(ids);
    setBusy(false);
    setPending(null);
    if (result.ok) {
      resource.setData(result.value);
      setSelected(new Set());
      if (manage && result.value.length === 0) setManage(false);
      toast.success(t('subscriptions.removed'));
    } else {
      toast.error(
        t('subscriptions.removeFailed', { message: presentError(result.error, t).message }),
      );
    }
  };

  const importCsv = async () => {
    try {
      const file = await pickTextFile([
        'text/csv',
        'text/comma-separated-values',
        'text/plain',
        '*/*',
      ]);
      if (!file) return;
      const result = await subscriptions.importCsv(file.content);
      if (!result.ok) {
        toast.error(
          t('subscriptions.importFailed', { message: presentError(result.error, t).message }),
        );
        return;
      }
      const before = items.length;
      const listed = await subscriptions.list();
      if (listed.ok) resource.setData(listed.value);
      const fresh = Math.max(0, (listed.ok ? listed.value.length : before) - before);
      toast.success(t('subscriptions.imported', { parsed: result.value.imported, fresh }));
    } catch (error) {
      toast.error(t('subscriptions.importFailed', { message: presentError(error, t).message }));
    }
  };

  const exportCsv = async () => {
    if (items.length === 0) {
      toast.info(t('subscriptions.importEmpty'));
      return;
    }
    setExporting(true);
    try {
      const result = await subscriptions.exportCsv();
      if (!result.ok) {
        toast.error(
          t('subscriptions.exportFailed', { message: presentError(result.error, t).message }),
        );
        return;
      }
      const shared = await shareTextFile(
        'kissly-subscriptions.csv',
        result.value,
        'text/csv',
        t('subscriptions.exportTitle'),
      );
      if (shared === 'unavailable') toast.info(t('common.shareUnavailable'));
      else toast.success(t('subscriptions.exportSuccess', { count: items.length }));
    } catch (error) {
      toast.error(t('subscriptions.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setExporting(false);
    }
  };

  const openChannel = (item: Subscription) => {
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

  const header = (
    <View style={styles.headerBlock}>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('subscriptions.searchPlaceholder')}
        accessibilityLabel={t('subscriptions.searchLabel')}
        clearLabel={t('subscriptions.clearSearch')}
      />
      <View style={styles.actionsRow}>
        <AppButton
          label={t('subscriptions.add')}
          tone="primary"
          compact
          onPress={() => router.push(asHref(addSubscriptionHref()))}
          accessibilityLabel={t('a11y.addSubscriptionButton')}
        />
        <AppButton
          label={t('subscriptions.importCsv')}
          tone="secondary"
          compact
          onPress={() => void importCsv()}
          accessibilityLabel={t('a11y.importCsvButton')}
        />
        <AppButton
          label={exporting ? t('subscriptions.exporting') : t('subscriptions.exportCsv')}
          tone="secondary"
          compact
          busy={exporting}
          onPress={() => void exportCsv()}
          accessibilityLabel={t('a11y.exportCsvButton')}
        />
      </View>
      <View style={styles.metaRow}>
        <Text style={[styles.metaText, { color: theme.colors.textSecondary }]}>
          {query.trim()
            ? t('subscriptions.found', { found: filtered.length, total: items.length })
            : t('subscriptions.count', { count: items.length })}
        </Text>
        {items.length > 0 ? (
          <AppButton
            label={manage ? t('subscriptions.done') : t('subscriptions.manage')}
            tone="ghost"
            compact
            onPress={() => (manage ? exitManage() : setManage(true))}
            accessibilityLabel={manage ? t('a11y.doneButton') : t('a11y.manageButton')}
          />
        ) : null}
      </View>
      {manage ? (
        <View style={styles.manageRow}>
          <Text style={[styles.metaText, { color: theme.colors.textSecondary }]}>
            {t('subscriptions.selected', { selected: selected.size, total: items.length })}
          </Text>
          <View style={styles.manageActions}>
            <AppButton
              label={allSelected ? t('subscriptions.deselectAll') : t('subscriptions.selectAll')}
              tone="ghost"
              compact
              onPress={toggleSelectAll}
              accessibilityLabel={
                allSelected ? t('a11y.deselectAllButton') : t('a11y.selectAllButton')
              }
            />
            <AppButton
              label={t('subscriptions.batchDelete')}
              tone="danger"
              compact
              disabled={selected.size === 0}
              onPress={() => setPending({ kind: 'batch' })}
              accessibilityLabel={t('a11y.batchDeleteButton')}
              triggerRef={batchDeleteTriggerRef}
            />
          </View>
        </View>
      ) : null}
      {!manage && items.length > 1 ? (
        <Text style={[styles.hint, { color: theme.colors.textTertiary }]}>
          {t('subscriptions.reorderHint')}
        </Text>
      ) : null}
    </View>
  );

  const body = () => {
    if (resource.state.status === 'loading') return <SubscriptionsSkeleton />;
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    if (items.length === 0) {
      return (
        <EmptyState
          icon="albums-outline"
          title={t('subscriptions.emptyTitle')}
          body={t('subscriptions.emptyBody')}
          actionLabel={t('subscriptions.emptyAction')}
          onAction={() => router.push(asHref(addSubscriptionHref()))}
        />
      );
    }
    if (filtered.length === 0) {
      return (
        <EmptyState
          icon="search-outline"
          title={t('subscriptions.noMatchTitle')}
          body={t('subscriptions.noMatchBody', { query: query.trim() })}
          actionLabel={t('subscriptions.clearSearchAction')}
          onAction={() => setQuery('')}
        />
      );
    }
    return (
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.channelId}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => {
          const realIndex = indexById.get(item.channelId) ?? -1;
          const checked = selected.has(item.channelId);
          const isLast = index === filtered.length - 1;
          const rowMeta = [item.handle, item.subscriberCount, item.videoCount]
            .filter(Boolean)
            .join(' · ');
          const rowLabel = [t('a11y.openChannelButton', { title: item.title }), rowMeta]
            .filter(Boolean)
            .join('，');
          return (
            <View
              ref={setRef(item.channelId)}
              style={[
                styles.row,
                {
                  borderBottomColor: theme.colors.divider,
                  borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              {manage ? (
                <Pressable
                  onPress={() => toggleSelected(item.channelId)}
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
              <Pressable
                onPress={() => (manage ? toggleSelected(item.channelId) : openChannel(item))}
                accessibilityRole="button"
                accessibilityLabel={rowLabel}
                style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.7 : 1 }]}
              >
                <ChannelAvatar uri={item.avatar} name={item.title} size={48} />
                <View style={styles.rowTexts}>
                  <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.colors.text }]}>
                    {item.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowMeta, { color: theme.colors.textTertiary }]}
                  >
                    {[item.handle, item.channelId].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
              {manage ? null : (
                <View style={styles.rowActions}>
                  <IconButton
                    icon="chevron-up"
                    label={t('a11y.moveUp', { label: item.title })}
                    size={18}
                    disabled={moving || realIndex <= 0}
                    onPress={() => void move(realIndex, -1)}
                  />
                  <IconButton
                    icon="chevron-down"
                    label={t('a11y.moveDown', { label: item.title })}
                    size={18}
                    disabled={moving || realIndex < 0 || realIndex >= items.length - 1}
                    onPress={() => void move(realIndex, 1)}
                  />
                  <IconButton
                    icon="trash-outline"
                    label={t('a11y.removeSubscriptionButton', { title: item.title })}
                    size={18}
                    color={theme.colors.danger}
                    onPress={() => setPending({ kind: 'single', item })}
                    triggerRef={getRef(item.channelId)}
                  />
                </View>
              )}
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
      <NavHeader title={t('subscriptions.title')} onBack={() => router.back()} />
      <View style={styles.flex}>{body()}</View>
      <ConfirmDialog
        visible={pending !== null}
        title={
          pending?.kind === 'batch'
            ? t('subscriptions.batchDeleteTitle')
            : t('subscriptions.removeTitle')
        }
        message={
          pending?.kind === 'batch'
            ? t('subscriptions.batchDeleteBody', { count: selected.size })
            : pending?.kind === 'single'
              ? t('subscriptions.removeBody', { title: pending.item.title })
              : ''
        }
        confirmLabel={t('subscriptions.removeAction')}
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPending(null)}
        returnFocusRef={
          pending?.kind === 'single' ? getRef(pending.item.channelId) : batchDeleteTriggerRef
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  listContent: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  skeletonContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  headerSkeleton: { gap: 12, paddingBottom: 8 },
  headerBlock: { gap: 12, paddingTop: 8, paddingBottom: 8 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metaText: { ...TYPE_SCALE.rowDescription, flexShrink: 1, fontVariant: ['tabular-nums'] },
  manageRow: { gap: 6 },
  manageActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  hint: { fontSize: FONT_SIZE.small },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    minHeight: 64,
  },
  checkbox: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  rowTexts: { flex: 1 },
  rowTitle: { ...TYPE_SCALE.rowTitle },
  rowMeta: { ...TYPE_SCALE.rowDescription, marginTop: 2 },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
});
