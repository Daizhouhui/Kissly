import { useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { GestureResponderEvent } from 'react-native';

import { useAppStore } from '../core/store';
import { VideoItem } from '../core/types';
import { toast } from './app-toast';
import { triggerHaptic } from './app-pressable';
import {
  VideoActionMenu,
  type VideoMenuAnchor,
} from './VideoActionMenu';
import { VideoCard, type VideoCardVariant } from './VideoCard';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


/**
 * Shared video list card used outside the home feed: mirrors the home
 * VideoCard layout and long-press action menu, with context-specific actions
 * (cancel favorite, remove from history, etc.).
 */
export function VideoListCard({
  item,
  onPress,
  bleed = 20,
  variant = 'list',
  accessory,
  menuEnabled = true,
  showChannel = true,
  showFavorite = true,
  showMarkWatched = true,
  showRemoveHistory = false,
}: {
  item: VideoItem;
  onPress: () => void;
  bleed?: number;
  variant?: VideoCardVariant;
  accessory?: ReactNode;
  menuEnabled?: boolean;
  showChannel?: boolean;
  showFavorite?: boolean;
  showMarkWatched?: boolean;
  showRemoveHistory?: boolean;
}) {
  const router = useRouter();
  const subscriptions = useAppStore((state) => state.subscriptions);
  const favorited = useAppStore((state) =>
    state.favorites.some((entry) => entry.videoId === item.videoId)
  );
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const recordHistory = useAppStore((state) => state.recordHistory);
  const removeHistory = useAppStore((state) => state.removeHistory);
  const [anchor, setAnchor] = useState<VideoMenuAnchor | null>(null);

  const channelSource = useMemo(() => {
    if (item.channelId) {
      const byId = subscriptions.find((sub) => sub.channelId === item.channelId);
      if (byId) return { channelId: byId.channelId, title: byId.title, avatar: byId.avatar };
      return { channelId: item.channelId, title: item.channelTitle, avatar: item.channelAvatar };
    }
    const byTitle = subscriptions.find((sub) => sub.title === item.channelTitle);
    if (byTitle) {
      return { channelId: byTitle.channelId, title: byTitle.title, avatar: byTitle.avatar };
    }
    return null;
  }, [item.channelAvatar, item.channelId, item.channelTitle, subscriptions]);

  const close = () => setAnchor(null);

  const handleLongPress = (event: GestureResponderEvent) => {
    if (!menuEnabled) return;
    setAnchor({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
    triggerHaptic('tiny');
  };

  return (
    <>
      <VideoCard
        item={item}
        variant={variant}
        bleed={bleed}
        accessory={accessory}
        onPress={onPress}
        onLongPress={handleLongPress}
      />
      <VideoActionMenu
        anchor={anchor}
        favorited={favorited}
        onClose={close}
        showPlay
        showMarkWatched={showMarkWatched}
        showChannel={showChannel && Boolean(channelSource)}
        showFavorite={showFavorite}
        onPlay={() => {
          close();
          onPress();
        }}
        onMarkWatched={() => {
          close();
          const resumeAt = item.duration && item.duration > 0.5 ? item.duration : undefined;
          recordHistory({
            videoId: item.videoId,
            title: item.title,
            author: item.channelTitle,
            thumbnail: item.thumbnail,
            progress: 1,
            ...(resumeAt ? { resumeAt } : {}),
            ...(item.duration ? { duration: item.duration } : {}),
            lastWatchedAt: Date.now(),
          });
          toast.success(tr("已标为已看"));
        }}
        onChannel={() => {
          close();
          if (!channelSource) return;
          router.push({
            pathname: '/channel',
            params: {
              channelId: channelSource.channelId,
              title: channelSource.title,
              avatar: channelSource.avatar ?? '',
            },
          } as any);
        }}
        onFavorite={() => {
          close();
          const added = toggleFavorite({
            videoId: item.videoId,
            title: item.title,
            author: item.channelTitle,
            thumbnail: item.thumbnail,
            savedAt: Date.now(),
          });
          if (added) toast.success(tr("已收藏视频"));
          else toast.info(tr("已取消视频收藏"));
        }}
        extraItems={
          showRemoveHistory
            ? [
                {
                  key: 'remove-history',
                  icon: 'trash-outline',
                  label: tr("从历史记录中删除"),
                  danger: true,
                  onPress: () => {
                    close();
                    removeHistory([item.videoId]);
                    toast.info(tr("已从历史记录中删除"));
                  },
                },
              ]
            : []
        }
      />
    </>
  );
}