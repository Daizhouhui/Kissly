import { act, renderHook, waitFor } from '@testing-library/react-native';
import { err, ok } from '@/src/core/foundation';
import type { FavoriteItem, HistoryItem } from '@/src/core/learning';
import type { VideoItem } from '@/src/core/library';

jest.mock('@/src/app/runtime/services', () => ({
  learning: {
    favorites: { toggle: jest.fn(), remove: jest.fn() },
    history: { record: jest.fn(), remove: jest.fn() },
  },
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('@/src/app/files/shareVideo', () => ({
  shareVideoLink: jest.fn(async () => true),
  copyVideoLink: jest.fn(async () => true),
}));

jest.mock('@/src/app/i18n/useI18n', () => {
  const { translateApp } = jest.requireActual('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translateApp('zh-CN', key as never, vars as never),
    }),
  };
});

import { learning } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import { copyVideoLink, shareVideoLink } from '@/src/app/files/shareVideo';
import { useVideoActions } from '@/src/app/screens/shared/useVideoActions';
import type { VideoPanelEntity } from '@/src/app/screens/shared/videoActions';

const favorites = learning.favorites as unknown as {
  toggle: jest.Mock;
  remove: jest.Mock;
};
const history = learning.history as unknown as {
  record: jest.Mock;
  remove: jest.Mock;
};
const mockedCopy = copyVideoLink as jest.Mock;
const mockedShare = shareVideoLink as jest.Mock;

const videoItem: VideoItem = {
  videoId: 'v1',
  title: '视频 A',
  channelTitle: '频道 A',
  channelId: 'UC-channel',
  published: 1_700_000_000_000,
  thumbnail: 'https://example.com/thumb.jpg',
};
const videoEntity: VideoPanelEntity = { kind: 'video', video: videoItem, isFavorite: false };

const favoriteItem: FavoriteItem = {
  videoId: 'v2',
  title: '收藏视频',
  author: '频道 B',
  thumbnail: undefined,
  savedAt: 1_700_000_000_000,
  duration: 120,
  progress: 0.2,
};
const favoriteEntity: VideoPanelEntity = { kind: 'favorite', video: favoriteItem };

const historyItem: HistoryItem = {
  videoId: 'v3',
  title: '历史视频',
  author: '频道 C',
  thumbnail: undefined,
  savedAt: 1_700_000_000_000,
  lastWatchedAt: 1_700_000_001_000,
  progress: 0.5,
  resumeAt: 10,
  duration: 60,
};
const historyEntity: VideoPanelEntity = { kind: 'history', video: historyItem };

describe('useVideoActions（W8-05-1 动作集裁剪与分发）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('video 实体：未收藏时出收藏/标已看/移除继续看/查看频道/分享/复制链接', async () => {
    const { result } = await renderHook(() => useVideoActions({ entity: videoEntity }));
    expect(result.current.actions.map((a) => a.id)).toEqual([
      'favorite',
      'markWatched',
      'removeWatching',
      'openChannel',
      'share',
      'copyLink',
    ]);
  });

  it('video 实体：无 channelId 时隐藏查看频道；已收藏时首动作为取消收藏', async () => {
    const noChannel: VideoPanelEntity = {
      kind: 'video',
      video: { ...videoItem, channelId: '' },
      isFavorite: true,
    };
    const { result } = await renderHook(() => useVideoActions({ entity: noChannel }));
    expect(result.current.actions.map((a) => a.id)).toEqual([
      'unfavorite',
      'markWatched',
      'removeWatching',
      'share',
      'copyLink',
    ]);
  });

  it('favorite 实体：取消收藏（danger）+ 分享 + 复制链接，不出查看频道', async () => {
    const { result } = await renderHook(() => useVideoActions({ entity: favoriteEntity }));
    expect(result.current.actions.map((a) => a.id)).toEqual(['removeFavorite', 'share', 'copyLink']);
    expect(result.current.actions[0].tone).toBe('danger');
  });

  it('history 实体：删除历史（danger）+ 分享 + 复制链接', async () => {
    const { result } = await renderHook(() => useVideoActions({ entity: historyEntity }));
    expect(result.current.actions.map((a) => a.id)).toEqual(['removeHistory', 'share', 'copyLink']);
    expect(result.current.actions[0].tone).toBe('danger');
  });

  it('收藏动作调用 toggle，成功后回写新增并 toast 收藏成功', async () => {
    favorites.toggle.mockResolvedValue(ok({ added: true, items: [favoriteItem] }));
    const onFavoriteChanged = jest.fn();
    const { result } = await renderHook(() =>
      useVideoActions({ entity: videoEntity, onFavoriteChanged }),
    );

    await act(async () => {
      result.current.dispatch('favorite', videoEntity);
    });

    expect(favorites.toggle).toHaveBeenCalledWith(
      expect.objectContaining({ videoId: 'v1', title: '视频 A', author: '频道 A' }),
    );
    await waitFor(() => expect(onFavoriteChanged).toHaveBeenCalledWith(true));
    expect(toast.success).toHaveBeenCalledWith(expect.any(String));
  });

  it('收藏失败时 toast 错误提示，不回写页面', async () => {
    favorites.toggle.mockResolvedValue(err({ message: '存储失败' }));
    const onFavoriteChanged = jest.fn();
    const { result } = await renderHook(() =>
      useVideoActions({ entity: videoEntity, onFavoriteChanged }),
    );

    await act(async () => {
      result.current.dispatch('favorite', videoEntity);
    });

    expect(onFavoriteChanged).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.any(String));
  });

  it('favorite 实体取消收藏调用 favorites.remove 并回写移除', async () => {
    favorites.remove.mockResolvedValue(ok([] as FavoriteItem[]));
    const onFavoriteChanged = jest.fn();
    const { result } = await renderHook(() =>
      useVideoActions({ entity: favoriteEntity, onFavoriteChanged }),
    );

    await act(async () => {
      result.current.dispatch('removeFavorite', favoriteEntity);
    });

    expect(favorites.remove).toHaveBeenCalledWith('v2');
    await waitFor(() => expect(onFavoriteChanged).toHaveBeenCalledWith(false));
  });

  it('history 实体删除历史调用 history.remove 并回写历史变更', async () => {
    history.remove.mockResolvedValue(ok([] as HistoryItem[]));
    const onHistoryChanged = jest.fn();
    const { result } = await renderHook(() =>
      useVideoActions({ entity: historyEntity, onHistoryChanged }),
    );

    await act(async () => {
      result.current.dispatch('removeHistory', historyEntity);
    });

    expect(history.remove).toHaveBeenCalledWith(['v3']);
    await waitFor(() => expect(onHistoryChanged).toHaveBeenCalledTimes(1));
  });

  it('复制链接成功 toast 已复制；失败 toast 错误', async () => {
    mockedCopy.mockResolvedValueOnce(true);
    const { result } = await renderHook(() => useVideoActions({ entity: historyEntity }));
    await act(async () => {
      result.current.dispatch('copyLink', historyEntity);
    });
    expect(mockedCopy).toHaveBeenCalledWith('v3');
    expect(toast.success).toHaveBeenCalledWith(expect.any(String));

    mockedCopy.mockResolvedValueOnce(false);
    const { result: result2 } = await renderHook(() => useVideoActions({ entity: historyEntity }));
    await act(async () => {
      result2.current.dispatch('copyLink', historyEntity);
    });
    expect(toast.error).toHaveBeenCalledWith(expect.any(String));
  });

  it('分享不可用回落 toast 分享不可用', async () => {
    mockedShare.mockResolvedValue(false);
    const { result } = await renderHook(() => useVideoActions({ entity: historyEntity }));
    await act(async () => {
      result.current.dispatch('share', historyEntity);
    });
    expect(toast.error).toHaveBeenCalledWith(expect.any(String));
  });

  it('查看频道回调给页面处理，hook 不持有 router', async () => {
    const onOpenChannel = jest.fn();
    const { result } = await renderHook(() =>
      useVideoActions({ entity: videoEntity, onOpenChannel }),
    );
    result.current.dispatch('openChannel', videoEntity);
    expect(onOpenChannel).toHaveBeenCalledWith(videoEntity);
  });

  it('busy 防重入：首个动作未完成时第二次分发被忽略', async () => {
    let resolveToggle: (value: unknown) => void = () => undefined;
    favorites.toggle.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveToggle = resolve;
        }),
    );
    const { result } = await renderHook(() => useVideoActions({ entity: videoEntity }));

    await act(async () => {
      result.current.dispatch('favorite', videoEntity);
      result.current.dispatch('favorite', videoEntity);
    });
    expect(favorites.toggle).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveToggle(ok({ added: true, items: [favoriteItem] }));
    });
  });
});
