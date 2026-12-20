import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HISTORY_LIMIT, useAppStore } from '../src/core/store';
import { historyToVideoItem } from '../src/core/videoAdapters';
import { resumeTarget } from '../src/core/watchProgress';
import { RADIUS } from '../src/tokens';
import { appAlert as Alert } from '../src/ui/app-alert';
import { AppPressable } from '../src/ui/app-pressable';
import { ManageBar, NavHeader, SelectionCircle } from '../src/ui/components';
import { useShowExplainerCopy } from '../src/ui/explainer-copy';
import { useAppTheme } from '../src/ui/theme';
import { VideoListCard } from '../src/ui/VideoListCard';
import { useTranslatedTitles } from '../src/hooks/useTranslatedTitles';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


const Pressable = AppPressable;

export default function HistoryScreen() {
  useI18n();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const showExplainer = useShowExplainerCopy();
  const history = useAppStore((state) => state.history);
  const removeHistory = useAppStore((state) => state.removeHistory);
  const [manage, setManage] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const videoItems = useMemo(() => history.map(historyToVideoItem), [history]);
  const translatedItems = useTranslatedTitles(videoItems);
  const historyById = useMemo(
    () => new Map(history.map((item) => [item.videoId, item])),
    [history]
  );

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

  const toggleSelection = (videoId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  };

  const allSelected = history.length > 0 && selectedIds.size === history.length;

  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(history.map((item) => item.videoId)));
  };

  const confirmDelete = () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    Alert.alert(tr("删除历史记录"), tr("确定删除选中的 {count} 条观看记录吗？", { count: ids.length }), [
      { text: tr("取消"), style: 'cancel' },
      {
        text: tr("删除"),
        style: 'destructive',
        onPress: () => {
          removeHistory(ids);
          exitManage();
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader
        title={tr("历史记录")}
        subtitle={
          manage
            ? tr("已选 {count} 项", { count: selectedIds.size })
            : showExplainer
              ? history.length >= HISTORY_LIMIT
                ? tr("最近 {limit} 个视频 · 更早的记录会自动清理", { limit: HISTORY_LIMIT })
                : tr("{count} 个最近打开的视频", { count: history.length })
              : undefined
        }
        right={
          history.length ? (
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
      <FlatList
        style={{ flex: 1 }}
        data={translatedItems}
        keyExtractor={(item) => item.videoId}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: manage ? 100 + insets.bottom : 40,
          flexGrow: 1,
        }}
        renderItem={({ item }) => {
          const selected = selectedIds.has(item.videoId);
          const original = historyById.get(item.videoId);
          return (
            <VideoListCard
              item={item}
              bleed={20}
              menuEnabled={!manage}
              showRemoveHistory
              accessory={manage ? <SelectionCircle selected={selected} /> : undefined}
              onPress={() => {
                if (manage) {
                  toggleSelection(item.videoId);
                  return;
                }
                const startAt = original ? resumeTarget(original) : 0;
                router.push({
                  pathname: '/player',
                  params: {
                    videoId: item.videoId,
                    title: item.title,
                    author: item.channelTitle,
                    ...(startAt > 0 ? { startAt: String(startAt) } : {}),
                  },
                } as any);
              }}
            />
          );
        }}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', paddingTop: 80, paddingHorizontal: 30 }}>
            <Ionicons name="time-outline" size={40} color={theme.colors.textTertiary} />
            <Text style={{ color: theme.colors.text, fontSize: 16, fontWeight: '800', marginTop: 12 }}>
              {tr("还没有观看记录")}</Text>
            {showExplainer ? (
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 6, textAlign: 'center' }}>
                {tr("打开过的视频会自动出现在这里，方便继续学习。")}</Text>
            ) : null}
          </View>
        }
        showsVerticalScrollIndicator={false}
      />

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