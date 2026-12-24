import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  Easing,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useAppStore } from '../src/core/store';
import { cleanupTempExportFile } from '../src/core/exportCleanup';
import { Subscription } from '../src/core/types';
import { parseTakeoutCsv } from '../src/core/youtube/takeout';
import {
  buildSlotIndex,
  buildSubscriptionsCsv,
  filterSubscriptions,
  indexSubscriptions,
  listWindowSize,
  maxRowDrift,
  reconcileFrozenIds,
  sameIdList,
  selectDomSubscriptions,
} from '../src/core/subscriptions/subscriptionList';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { appAlert } from '../src/ui/app-alert';
import { toast } from '../src/ui/app-toast';
import { AppPressable, triggerHaptic } from '../src/ui/app-pressable';
import { SubscriptionListSkeleton } from '../src/ui/ContentSkeletons';
import { EmptyState, PrimaryButton } from '../src/ui/components';
import { useShowExplainerCopy } from '../src/ui/explainer-copy';
import { RipplePressable } from '../src/ui/ripple-pressable';
import { useAppTheme } from '../src/ui/theme';
import { usePageAmbient } from '../src/ui/root-background';
import { upgradeYoutubeAvatarUrl } from '../src/ui/youtube-avatar-url';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';
import {
  ROW_HEIGHT,
  DragGhost,
  SortableRow,
  calculateDragTarget,
  clamp,
  triggerReorderTick,
  type DragSharedValues,
} from '../src/ui/subscriptions/SortableSubscriptionRow';


const Pressable = AppPressable;


const DRAG_CELL_STYLE = { overflow: 'visible' } as const;

/** 拖到列表上下边缘多少像素内开始自动滚动（只在页面侧生效）。 */
const AUTO_SCROLL_EDGE = 82;

const subscriptionKeyExtractor = (item: Subscription) => item.channelId;
const subscriptionItemLayout = (_: any, index: number) => ({
  length: ROW_HEIGHT,
  offset: ROW_HEIGHT * index,
  index,
});


export default function SubscriptionsScreen() {
  useI18n();
  const theme = useAppTheme();
  usePageAmbient({});
  const showExplainer = useShowExplainerCopy();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const subscriptions = useAppStore((state) => state.subscriptions);
  const addSubscriptions = useAppStore((state) => state.addSubscriptions);
  const removeSubscription = useAppStore((state) => state.removeSubscription);
  const removeSubscriptions = useAppStore((state) => state.removeSubscriptions);
  const reorderSubscriptions = useAppStore((state) => state.reorderSubscriptions);
  const [busy, setBusy] = useState(false);
  const [manageMode, setManageMode] = useState(false);
  const manageProgress = useSharedValue(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [swipeOpenId, setSwipeOpenId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  // The stack slide is native; mounting 10 heavy swipe/drag rows on the JS
  // thread at the same time drops its frames. Let the slide finish first.
  const [listReady, setListReady] = useState(false);

  useEffect(() => {
    // Let the native stack slide finish before mounting heavy rows.
    const timer = setTimeout(() => setListReady(true), 360);
    return () => clearTimeout(timer);
  }, []);

  const listRef = useAnimatedRef<FlatList<Subscription>>();
  // 拖拽相关的坐标、列表度量和目标行全部放在 UI 线程共享值里，
  // 拖动过程中不再走 setState / JS 线程。
  const dragFrom = useSharedValue(-1);
  const dragTo = useSharedValue(-1);
  const dragGhostY = useSharedValue(0);
  const dragPointerY = useSharedValue(0);
  const dragStartPointerY = useSharedValue(0);
  const dragStartScroll = useSharedValue(0);
  const dragCount = useSharedValue(0);
  const listTop = useSharedValue(0);
  const listHeight = useSharedValue(0);
  const listContentHeight = useSharedValue(0);
  const scrollOffset = useSharedValue(0);
  const searchInputRef = useRef<any>(null);
  const searchAnim = useSharedValue(0);
  const searchAnimStyle = useAnimatedStyle(() => ({
    height: searchAnim.value * 48,
    opacity: searchAnim.value,
  }));

  useEffect(() => {
    manageProgress.value = withTiming(manageMode ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [manageMode, manageProgress]);
  const subscriptionsRef = useRef(subscriptions);
  subscriptionsRef.current = subscriptions;

  const dragShared = useMemo<DragSharedValues>(
    () => ({
      from: dragFrom,
      to: dragTo,
      ghostY: dragGhostY,
      pointerY: dragPointerY,
      startPointerY: dragStartPointerY,
      startScroll: dragStartScroll,
      count: dragCount,
      listTop,
      listHeight,
      listContentHeight,
      scrollOffset,
    }),
    [
      dragFrom,
      dragTo,
      dragGhostY,
      dragPointerY,
      dragStartPointerY,
      dragStartScroll,
      dragCount,
      listTop,
      listHeight,
      listContentHeight,
      scrollOffset,
    ]
  );

  const searchActive = query.trim().length > 0;
  const filteredSubscriptions = useMemo(
    () => filterSubscriptions(subscriptions, query),
    [query, subscriptions]
  );

  // 行视图的 DOM 顺序固定不变（按首次挂载时的顺序，仅增删条目时同步），
  // 业务顺序变化只通过每行的 translateY 偏移表现。这样松手提交新顺序时
  // FlatList 不会重排原生子视图，行内常驻偏移已对准新槽位，不会闪一帧。
  const slotById = useMemo(
    () => buildSlotIndex(filteredSubscriptions),
    [filteredSubscriptions]
  );
  const subscriptionsById = useMemo(
    () => indexSubscriptions(subscriptions),
    [subscriptions]
  );
  const frozenIdsRef = useRef<string[] | null>(null);
  const storedFrozenIds = frozenIdsRef.current;
  const frozenIds = storedFrozenIds ?? subscriptions.map((sub) => sub.channelId);
  if (storedFrozenIds) {
    const reconciled = reconcileFrozenIds(storedFrozenIds, subscriptions);
    if (!sameIdList(reconciled, storedFrozenIds)) {
      frozenIdsRef.current = reconciled;
    }
  } else {
    frozenIdsRef.current = frozenIds;
  }
  const visibleIdSet = searchActive
    ? new Set(filteredSubscriptions.map((sub) => sub.channelId))
    : null;
  const domSubscriptions = selectDomSubscriptions(
    frozenIds,
    subscriptionsById,
    visibleIdSet
  );
  // 冻结 DOM 顺序后，行可能在垂直方向跨过若干槽位；按最大偏移量放宽
  // FlatList 的渲染窗口，避免快速滚动时远处的行还没挂载出现空位。
  const listWindow = listWindowSize(maxRowDrift(domSubscriptions, slotById));

  const selectedKey = useMemo(() => Array.from(selected).join('|'), [selected]);
  const draggingChannelId =
    dragIndex !== null ? filteredSubscriptions[dragIndex]?.channelId ?? null : null;
  const listExtraData = `${swipeOpenId ?? ''}|${
    manageMode ? 1 : 0
  }|${searchActive ? 1 : 0}|${selectedKey}|${listReady ? 1 : 0}|${
    dragIndex !== null ? draggingChannelId ?? '' : ''
  }`;

  const startDrag = useCallback((index: number) => {
    setSwipeOpenId(null);
    setDragIndex(index);
  }, []);

  // 松手后先让 dragIndex=null 与排序数据在同一次 React 提交里落地，提交完成后的
  // layout effect 再把共享值归位。若在提交前就归位，UI 线程会先按旧顺序画一帧
  // 「行回到原位/被拖行露出」的画面，再跳到新顺序，iOS 上表现为松手后闪一下。
  const pendingDragCleanupRef = useRef(false);
  const clearDragShared = useCallback(() => {
    pendingDragCleanupRef.current = true;
  }, []);

  useLayoutEffect(() => {
    if (dragIndex !== null || !pendingDragCleanupRef.current) return;
    pendingDragCleanupRef.current = false;
    dragShared.from.value = -1;
    dragShared.to.value = -1;
    dragShared.pointerY.value = 0;
    dragShared.ghostY.value = 0;
  }, [dragIndex, dragShared]);

  const cancelDrag = useCallback(() => {
    clearDragShared();
    setDragIndex(null);
  }, [clearDragShared]);

  const finishDrag = useCallback(
    (from: number, target: number) => {
      clearDragShared();
      setDragIndex(null);
      if (from === target || from < 0 || target < 0) return;
      const items = [...subscriptionsRef.current];
      if (from >= items.length || target >= items.length) return;
      const [moved] = items.splice(from, 1);
      items.splice(target, 0, moved);
      reorderSubscriptions(items);
    },
    [clearDragShared, reorderSubscriptions]
  );

  const handleListScroll = useAnimatedScrollHandler((event) => {
    dragShared.scrollOffset.value = event.contentOffset.y;
  });

  // 边缘自动滚动也在 UI 线程按帧推进，不再用 JS setInterval + onScroll 回传。
  const autoScrollFrame = useFrameCallback(() => {
    const from = dragShared.from.value;
    if (from < 0) return;
    const height = dragShared.listHeight.value;
    const contentHeight = dragShared.listContentHeight.value;
    if (!height || contentHeight <= height) return;
    const top = dragShared.listTop.value;
    const pointerY = dragShared.pointerY.value;
    const edge = Math.min(AUTO_SCROLL_EDGE, height / 3);
    let step = 0;
    if (pointerY < top + edge) {
      const intensity = Math.min(1, (top + edge - pointerY) / edge);
      step = -Math.round(4 + intensity * 10);
    } else if (pointerY > top + height - edge) {
      const intensity = Math.min(
        1,
        (pointerY - (top + height - edge)) / edge
      );
      step = Math.round(4 + intensity * 10);
    }
    if (!step) return;

    const maxOffset = Math.max(0, contentHeight - height);
    const next = Math.max(
      0,
      Math.min(maxOffset, dragShared.scrollOffset.value + step)
    );
    if (next === dragShared.scrollOffset.value) return;
    dragShared.scrollOffset.value = next;
    scrollTo(listRef, 0, next, false);
    const target = calculateDragTarget(
      pointerY,
      from,
      dragShared.startPointerY.value,
      dragShared.startScroll.value,
      next,
      dragShared.count.value
    );
    if (target !== dragShared.to.value) {
      dragShared.to.value = target;
      scheduleOnRN(triggerReorderTick);
    }
  }, false);

  useEffect(() => {
    autoScrollFrame.setActive(dragIndex !== null);
    return () => {
      autoScrollFrame.setActive(false);
    };
  }, [autoScrollFrame, dragIndex]);

  useEffect(
    () => () => {
      dragShared.from.value = -1;
      dragShared.to.value = -1;
    },
    [dragShared]
  );

  useEffect(() => {
    setSwipeOpenId((current) => (current === null ? current : null));
    if (!manageMode) {
      setSelected((current) => (current.size ? new Set() : current));
      cancelDrag();
    }
  }, [manageMode, cancelDrag]);

  useEffect(() => {
    setSelected((current) => (current.size ? new Set() : current));
    setSwipeOpenId((current) => (current === null ? current : null));
  }, [query]);

  useEffect(() => {
    searchAnim.value = withTiming(searchOpen ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
    let focusTimer: ReturnType<typeof setTimeout> | undefined;
    if (searchOpen) {
      focusTimer = setTimeout(() => searchInputRef.current?.focus(), 230);
    }
    return () => {
      if (focusTimer) clearTimeout(focusTimer);
    };
  }, [searchAnim, searchOpen]);

  const toggleSearch = () => {
    if (searchOpen) {
      setQuery('');
      setSearchOpen(false);
      setSelected(new Set());
    } else {
      setSearchOpen(true);
    }
  };

  const importCsv = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return;
      const content = await FileSystem.readAsStringAsync(asset.uri);
      const parsed = parseTakeoutCsv(content);
      const before = new Set(subscriptions.map((sub) => sub.channelId));
      const fresh = parsed.filter((sub) => !before.has(sub.channelId));
      addSubscriptions(parsed);
      toast.success(tr("导入完成：识别 {parsed} 个频道，新增 {fresh} 个", { parsed: parsed.length, fresh: fresh.length }));
    } catch (error) {
      toast.error(
        tr("导入失败：{message}", {
        message: error instanceof Error ? error.message : String(error),
      })
      );
    }
  };

  const exportCsv = async () => {
    if (!subscriptions.length) {
      toast.info(tr("还没有订阅，先添加频道再导出"));
      return;
    }
    setBusy(true);
    let path: string | null = null;
    try {
      const csv = buildSubscriptionsCsv(subscriptions);
      path = `${FileSystem.cacheDirectory}kiss-subscriptions.csv`;
      await FileSystem.writeAsStringAsync(path, csv);
      await Sharing.shareAsync(path, {
        mimeType: 'text/csv',
        dialogTitle: tr("导出 Kissly 订阅"),
        UTI: 'public.comma-separated-values-text',
      });
    } catch (error) {
      toast.error(
        tr("导出失败：{message}", {
        message: error instanceof Error ? error.message : String(error),
      })
      );
    } finally {
      await cleanupTempExportFile(path, FileSystem.deleteAsync);
      setBusy(false);
    }
  };

  const toggleSelected = useCallback((channelId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
  }, []);

  const toggleSelectAll = () => {
    setSelected((current) =>
      current.size === filteredSubscriptions.length
        ? new Set()
        : new Set(filteredSubscriptions.map((sub) => sub.channelId))
    );
  };

  const confirmBatchRemove = () => {
    if (!selected.size) return;
    appAlert.alert(
      tr("批量取消订阅"),
      tr("确定移除选中的 {count} 个频道？其他设备同步后也会移除。", { count: selected.size }),
      [
        { text: tr("取消"), style: 'cancel' },
        {
          text: tr("移除"),
          style: 'destructive',
          onPress: () => {
            removeSubscriptions(Array.from(selected));
            setManageMode(false);
          },
        },
      ]
    );
  };

  const confirmRemoveOne = useCallback(
    (item: Subscription) => {
      appAlert.alert(
        tr("取消订阅"),
        tr("确定移除「{title}」？其他设备同步后也会移除。", { title: item.title }),
        [
          { text: tr("取消"), style: 'cancel' },
          {
            text: tr("移除"),
            style: 'destructive',
            onPress: () => removeSubscription(item.channelId),
          },
        ]
      );
    },
    [removeSubscription]
  );

  const pinToTop = useCallback(
    (channelId: string) => {
      const items = [...subscriptionsRef.current];
      const from = items.findIndex((sub) => sub.channelId === channelId);
      if (from <= 0) return;
      const [moved] = items.splice(from, 1);
      items.splice(0, 0, moved);
      reorderSubscriptions(items);
    },
    [reorderSubscriptions]
  );

  const renderSubscription = useCallback(
    ({ item, index }: { item: Subscription; index: number }) => {
      const slot = slotById.get(item.channelId) ?? index;
      return (
        <SortableRow
          item={item}
          index={slot}
          domIndex={index}
          count={filteredSubscriptions.length}
          manageMode={manageMode}
          manageProgress={manageProgress}
          selected={selected.has(item.channelId)}
          openSwipe={swipeOpenId === item.channelId}
          canDrag={manageMode && !searchActive}
          hidden={draggingChannelId === item.channelId}
          dragShared={dragShared}
          onToggle={() => toggleSelected(item.channelId)}
          onSwipeOpen={() => setSwipeOpenId(item.channelId)}
          onSwipeClose={() => setSwipeOpenId(null)}
          onPin={() => pinToTop(item.channelId)}
          onDelete={() => confirmRemoveOne(item)}
          onDragStart={startDrag}
          onDragEnd={finishDrag}
          onDragCancel={cancelDrag}
          onOpen={() => {
            if (swipeOpenId) {
              setSwipeOpenId(null);
              return;
            }
            router.push({
              pathname: '/channel',
              params: {
                channelId: item.channelId,
                title: item.title,
                avatar: upgradeYoutubeAvatarUrl(item.avatar) || item.avatar || '',
                handle: item.handle ?? '',
                subscribers: item.subscriberCount ?? '',
                videos: item.videoCount ?? '',
              },
            } as any);
          }}
        />
      );
    },
    [
      cancelDrag,
      confirmRemoveOne,
      draggingChannelId,
      dragShared,
      filteredSubscriptions.length,
      finishDrag,
      manageMode,
      manageProgress,
      pinToTop,
      router,
      searchActive,
      selected,
      slotById,
      startDrag,
      swipeOpenId,
      toggleSelected,
    ]
  );

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: 10,
          backgroundColor: 'transparent',
        }}
      >
        <View style={{ height: 48, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => (manageMode ? setManageMode(false) : router.back())}
            hitSlop={10}
            style={{
              width: 44,
              height: 44,
              borderRadius: RADIUS.pill,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
          </Pressable>
          <Text
            style={{
              flex: 1,
              color: theme.colors.text,
              fontSize: 21,
              fontWeight: '900',
              textAlign: 'center',
              letterSpacing: -0.4,
            }}
          >
            {manageMode ? tr("批量管理") : tr("全部频道")}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable
              onPress={toggleSearch}
              hitSlop={8}
              radius={RADIUS.pill}
              accessibilityLabel={searchOpen ? tr("收起搜索") : tr("搜索频道")}
              style={{
                width: 44,
                height: 44,
                borderRadius: RADIUS.pill,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons
                name={searchOpen ? 'chevron-up' : 'search-outline'}
                size={21}
                color={searchOpen ? theme.colors.primary : theme.colors.text}
              />
            </Pressable>
            <Pressable
              onPress={() => setManageMode((value) => !value)}
              hitSlop={10}
              accessibilityLabel={manageMode ? tr("退出批量管理") : tr("批量管理")}
              disabled={!subscriptions.length}
              style={{
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: subscriptions.length ? 1 : 0.35,
              }}
            >
              {manageMode ? (
                <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '800' }}>
                  {tr("完成")}</Text>
              ) : (
                <Ionicons name="options-outline" size={22} color={theme.colors.text} />
              )}
            </Pressable>
          </View>
        </View>

        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: 11.5,
            textAlign: 'center',
            marginTop: -2,
          }}
        >
          {manageMode
            ? tr("已选择 {selected} / {total}", {
        selected: selected.size,
        total: filteredSubscriptions.length,
      })
            : searchActive
              ? tr("找到 {found} / {total} 个频道", {
              found: filteredSubscriptions.length,
              total: subscriptions.length,
            })
              : tr("{count} 个频道 · 右上角管理", { count: subscriptions.length })}
        </Text>

        <Reanimated.View
          pointerEvents={searchOpen ? 'auto' : 'none'}
          style={[{ overflow: 'hidden' }, searchAnimStyle]}
        >
          <View
            style={{
              height: 42,
              marginTop: 6,
              borderRadius: RADIUS.pill,
              backgroundColor: theme.colors.surfaceAlt,
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12,
              gap: 8,
            }}
          >
            <Ionicons name="search" size={17} color={theme.colors.textTertiary} />
            <TextInput
              ref={searchInputRef}
              value={query}
              onChangeText={setQuery}
              placeholder={tr("搜索频道名称、Handle 或 ID")}
              placeholderTextColor={theme.colors.textTertiary}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[
                {
                  flex: 1,
                  color: theme.colors.text,
                  fontSize: 13.5,
                  paddingVertical: 0,
                },
                Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null,
              ]}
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
        </Reanimated.View>

        </View>

      <Reanimated.FlatList
        ref={listRef}
        data={listReady ? domSubscriptions : []}
        keyExtractor={subscriptionKeyExtractor}
        // 拖动时关闭列表自身滚动，边缘自动滚动改用 UI 线程 scrollTo 驱动。
        // 否则 iOS 的 ScrollView 会和拖动手势抢 responder，表现为整页滑动、
        // 拖动断触、被拖行回弹。
        scrollEnabled={dragIndex === null}
        // iOS 在列表顶/底被拖到边缘时会产生回弹偏移，和拖拽补偿叠加就会
        // 造成被拖行上下弹跳。拖动期间关掉回弹，松手后再恢复。
        bounces={dragIndex === null}
        alwaysBounceVertical={dragIndex === null}
        overScrollMode={
          Platform.OS === 'android' ? (dragIndex === null ? 'always' : 'never') : undefined
        }
        extraData={listExtraData}
        CellRendererComponentStyle={DRAG_CELL_STYLE}
        // 被拖行已经移到列表外的 DragGhost 浮层，不再依赖 FlatList 的
        // cell 裁剪/层级；让位动画在 UI 线程平移，不需要强制多挂载几十行。
        removeClippedSubviews={false}
        getItemLayout={subscriptionItemLayout}
        windowSize={listWindow}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={32}
        onLayout={(event) => {
          dragShared.listTop.value = event.nativeEvent.layout.y;
          dragShared.listHeight.value = event.nativeEvent.layout.height;
        }}
        onScroll={handleListScroll}
        onScrollBeginDrag={() => setSwipeOpenId(null)}
        onContentSizeChange={(_, height) => {
          dragShared.listContentHeight.value = height;
        }}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: manageMode ? 110 : 36,
          flexGrow: 1,
          justifyContent: listReady && filteredSubscriptions.length === 0 ? 'center' : 'flex-start',
        }}
        renderItem={renderSubscription}
          ListEmptyComponent={
            !listReady ? (
              <SubscriptionListSkeleton
                count={Math.min(Math.max(subscriptions.length, 6), 9)}
              />
            ) : subscriptions.length ? (
              <EmptyState
                icon="search-outline"
                title={tr("没有找到频道")}
                desc={tr("没有匹配「{query}」的频道。", { query: query.trim() })}
                action={
                  <PrimaryButton
                    label={tr("清空搜索")}
                    icon="close"
                    onPress={() => setQuery('')}
                    style={{ width: 180 }}
                  />
                }
              />
            ) : (
              <EmptyState
                icon="albums-outline"
                title={tr("还没有订阅")}
                desc={showExplainer ? tr("添加频道，或用 YouTube Takeout 的 CSV 一次性导入。") : ''}
                action={
                  <PrimaryButton
                    label={tr("添加第一个频道")}
                    icon="add"
                    onPress={() => router.push('/add-subscription' as any)}
                    style={{ width: 210 }}
                  />
                }
              />
            )
          }
          ListFooterComponent={
            listReady && subscriptions.length && !searchActive ? (
              <View style={{ alignItems: 'center', paddingTop: 20, gap: 8 }}>
                <Pressable onPress={importCsv} hitSlop={8} radius={RADIUS.pill} style={{ paddingHorizontal: 10, height: 28, borderRadius: RADIUS.pill, justifyContent: 'center' }}>
                  <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5 }}>
                    {tr("从 CSV 导入")}</Text>
                </Pressable>
                <Pressable onPress={exportCsv} hitSlop={8} radius={RADIUS.pill} style={{ paddingHorizontal: 10, height: 28, borderRadius: RADIUS.pill, justifyContent: 'center' }}>
                  <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5 }}>
                    {tr("导出 CSV")}{busy ? tr("（处理中…）") : ''}
                  </Text>
                </Pressable>
              </View>
            ) : undefined
          }
          showsVerticalScrollIndicator={false}
        />
        {dragIndex !== null && filteredSubscriptions[dragIndex] ? (
          <DragGhost
            item={filteredSubscriptions[dragIndex]}
            selected={selected.has(filteredSubscriptions[dragIndex].channelId)}
            ghostY={dragGhostY}
          />
        ) : null}

      {manageMode ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingBottom: Math.max(12, insets.bottom),
            paddingTop: 12,
            paddingHorizontal: 16,
            backgroundColor: theme.colors.bgElevated,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Pressable
            onPress={toggleSelectAll}
            hitSlop={8}
            radius={RADIUS.pill}
            style={{ paddingHorizontal: 10, height: 42, borderRadius: RADIUS.pill, justifyContent: 'center' }}
          >
            <Text style={{ color: theme.colors.primary, fontSize: 13.5, fontWeight: '700' }}>
              {selected.size === filteredSubscriptions.length ? tr("取消全选") : tr("全选")}
            </Text>
          </Pressable>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12, flex: 1 }}>
            {tr("已选")}{selected.size} {tr("个频道")}</Text>
          <RipplePressable
            haptic="medium"
            onPress={confirmBatchRemove}
            disabled={!selected.size}
            accessibilityLabel={tr("批量删除")}
            style={{
              backgroundColor: theme.colors.danger,
              borderRadius: RADIUS.control,
              ...CONTINUOUS_CORNER,
              paddingHorizontal: 20,
              height: 42,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: selected.size ? 1 : 0.35,
            }}
          >
            <Text style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '800' }}>{tr("批量删除")}</Text>
          </RipplePressable>
        </View>
      ) : null}
    </View>
  );
}

