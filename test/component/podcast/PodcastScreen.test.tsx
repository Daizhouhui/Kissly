import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok, err, AppError } from '@/src/core/foundation';
import type { HistoryItem } from '@/src/core/learning';
import type { VideoItem } from '@/src/core/library';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { buildAppTheme } from '@/src/ui/theme/useTheme';

const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        callback();
      }, [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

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

jest.mock('@/src/app/runtime/services', () => ({
  subscriptions: { list: jest.fn() },
  learning: {
    favorites: { list: jest.fn(), toggle: jest.fn(), remove: jest.fn() },
    history: { list: jest.fn(), remove: jest.fn() },
  },
  feed: { loadPodcastFeed: jest.fn() },
}));

jest.mock('@/src/app/files/shareVideo', () => ({
  shareVideoLink: jest.fn(async () => true),
  copyVideoLink: jest.fn(async () => true),
}));

jest.mock('@/src/app/hooks/useTranslatedTitles', () => {
  const actual = jest.requireActual('@/src/app/hooks/useTranslatedTitles');
  return { ...actual, useTranslatedTitles: () => ({ map: {}, mode: 'none' as const }) };
});

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({ Image: 'Image' }));

import { feed, learning, subscriptions } from '@/src/app/runtime/services';
import PodcastScreen from '@/src/app/screens/podcast/PodcastScreen';

const subs = subscriptions as unknown as { list: jest.Mock };
const history = learning as unknown as { history: { list: jest.Mock; remove: jest.Mock } };
const favorites = learning as unknown as {
  favorites: { list: jest.Mock; toggle: jest.Mock; remove: jest.Mock };
};
const feedRepo = feed as unknown as { loadPodcastFeed: jest.Mock };

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const channelId = 'ch-1';
const subscription = { channelId, title: '频道 A', addedAt: 1_700_000_000_000 };

const episode: VideoItem = {
  videoId: 'vid-1',
  title: '长访谈节目',
  channelId,
  channelTitle: '频道 A',
  published: 1_700_000_000_000,
  thumbnail: 'https://example.com/e.jpg',
  duration: 1_200,
};

const historyItem: HistoryItem = {
  videoId: 'vid-1',
  title: '长访谈节目',
  author: '频道 A',
  thumbnail: 'https://example.com/h.jpg',
  savedAt: 1_700_000_000_000,
  lastWatchedAt: 1_700_000_000_000,
  duration: 1_200,
  progress: 0.5,
  resumeAt: 300,
};

const light = buildAppTheme('light', 'blue', 'subtle');

async function renderPodcast(options?: { favoritedVideoIds?: string[] }) {
  subs.list.mockResolvedValue(ok([subscription]));
  history.history.list.mockResolvedValue(ok([historyItem]));
  favorites.favorites.list.mockResolvedValue(
    ok((options?.favoritedVideoIds ?? []).map((videoId) => ({ videoId, savedAt: 1 }))),
  );
  feedRepo.loadPodcastFeed.mockResolvedValue(ok([episode]));
  await act(async () => {
    render(<PodcastScreen />);
  });
}

describe('PodcastScreen（W8-06c 播客标题行 sticky 吸顶）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('已加载：标题+副标题作为列表首行吸顶，带不透明底色并保留顶部安全区', async () => {
    await renderPodcast();

    const list = screen.getByTestId('podcast-episode-list');
    expect(list).toBeTruthy();

    const header = screen.getByTestId('podcast-sticky-header');
    const style = StyleSheet.flatten(header.props.style);
    // 不透明底色：沿用 RootBackground 的 background 体系，不透出列表内容
    expect(style.backgroundColor).toBe(light.colors.background);
    // 保留顶部 safe area inset（mock top=20，加原有 8dp 间距）
    expect(style.paddingTop).toBe(28);

    expect(screen.getByText(t('podcast.title'))).toBeTruthy();
    expect(screen.getByText(t('podcast.subtitle'))).toBeTruthy();
    // 继续收听卡与节目卡都会显示该标题，至少出现一处
    expect(screen.getAllByText(episode.title).length).toBeGreaterThan(0);
  });

  it('横滚行与 SectionTitle 左右基线对齐：行内仅 4dp 对称内边距，不叠加第二层 20dp', async () => {
    const episode2: VideoItem = {
      ...episode,
      videoId: 'vid-2',
      channelId: 'ch-2',
      channelTitle: '频道 B',
    };
    subs.list.mockResolvedValue(
      ok([subscription, { channelId: 'ch-2', title: '频道 B', addedAt: 1_700_000_000_000 }]),
    );
    history.history.list.mockResolvedValue(ok([historyItem]));
    favorites.favorites.list.mockResolvedValue(ok([]));
    feedRepo.loadPodcastFeed.mockResolvedValue(ok([episode, episode2]));
    await act(async () => {
      render(<PodcastScreen />);
    });

    const rows = [screen.getByTestId('podcast-continue-row'), screen.getByTestId('podcast-chips-row')];
    for (const row of rows) {
      const style = StyleSheet.flatten(row.props.contentContainerStyle) as Record<string, number>;
      expect(style.paddingHorizontal).not.toBe(20);
      expect(style.paddingLeft).toBe(4);
      expect(style.paddingRight).toBe(4);
    }
  });

  it('首屏加载显示方形缩略行骨架，保留标题副标题且不挂载列表', async () => {
    subs.list.mockImplementation(() => new Promise(() => {}));
    history.history.list.mockResolvedValue(ok([]));
    feedRepo.loadPodcastFeed.mockResolvedValue(ok([]));
    await act(async () => {
      render(<PodcastScreen />);
    });

    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
    expect(screen.queryByTestId('podcast-episode-list')).toBeNull();
    // plain 标题行在加载期保留
    expect(screen.getByText(t('podcast.title'))).toBeTruthy();
    expect(screen.getByText(t('podcast.subtitle'))).toBeTruthy();
  });

  it('空态：不挂载列表与 sticky 行，标题按原设计保留在空态上方', async () => {
    subs.list.mockResolvedValue(ok([]));
    history.history.list.mockResolvedValue(ok([]));
    await act(async () => {
      render(<PodcastScreen />);
    });

    expect(screen.queryByTestId('podcast-episode-list')).toBeNull();
    expect(feedRepo.loadPodcastFeed).not.toHaveBeenCalled();

    expect(screen.getByText(t('podcast.emptyTitle'))).toBeTruthy();
    // 原设计：空态仍保留页面标题 + 副标题
    expect(screen.getByText(t('podcast.title'))).toBeTruthy();
    expect(screen.getByText(t('podcast.subtitle'))).toBeTruthy();
  });

  it('订阅加载失败：错误态不崩、不挂载列表', async () => {
    subs.list.mockResolvedValue(err(new AppError('network', '订阅加载失败')));
    history.history.list.mockResolvedValue(ok([]));
    await act(async () => {
      render(<PodcastScreen />);
    });

    expect(screen.queryByTestId('podcast-episode-list')).toBeNull();
    expect(screen.getByText(t('common.error'))).toBeTruthy();
  });
});

describe('PodcastScreen 视频行长按操作面板（W8-05-3）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    favorites.favorites.toggle.mockResolvedValue(ok({ added: true, items: [] }));
    history.history.remove.mockResolvedValue(ok(undefined));
  });

  async function longPressEpisodeCard() {
    const card = screen.getByRole('button', { name: /长访谈节目，频道 A/ });
    await act(async () => {
      await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });
  }

  async function longPressContinueCard() {
    const card = screen.getByRole('button', { name: /继续观看/ });
    await act(async () => {
      await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });
  }

  it('V3 集数行长按弹出 video 实体面板：收藏/标已看/移除继续看/查看频道/分享/复制链接', async () => {
    await renderPodcast();

    await longPressEpisodeCard();

    expect(screen.getAllByText(episode.title).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: t('feed.actionFavorite') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionMarkWatched') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionRemoveWatching') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionOpenChannel') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionShare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionCopyLink') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionUnfavorite') })).toBeNull();
  });

  it('已收藏的集数行长按：面板首动作为取消收藏', async () => {
    await renderPodcast({ favoritedVideoIds: [episode.videoId] });

    await longPressEpisodeCard();

    expect(screen.getByRole('button', { name: t('feed.actionUnfavorite') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
  });

  it('V4 继续收听横卡长按弹出 history 实体面板：删除历史/分享/复制链接，无收藏与查看频道', async () => {
    await renderPodcast();

    await longPressContinueCard();

    expect(screen.getByRole('button', { name: t('feed.actionRemoveHistory') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionShare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionCopyLink') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
  });

  it('点选收藏动作调用 favorites.toggle 并关闭面板', async () => {
    await renderPodcast();
    await longPressEpisodeCard();

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: t('feed.actionFavorite') }));
    });

    expect(favorites.favorites.toggle).toHaveBeenCalledWith(
      expect.objectContaining({ videoId: episode.videoId }),
    );
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
  });

  it('V4 点选删除历史记录调用 history.remove 并关闭面板', async () => {
    await renderPodcast();
    await longPressContinueCard();

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: t('feed.actionRemoveHistory') }));
    });

    expect(history.history.remove).toHaveBeenCalledWith([historyItem.videoId]);
    expect(screen.queryByRole('button', { name: t('feed.actionRemoveHistory') })).toBeNull();
  });

  it('点取消按钮关闭面板', async () => {
    await renderPodcast();
    await longPressEpisodeCard();

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: t('common.cancel') }));
    });

    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
  });

  it('长按不触发打开视频跳转', async () => {
    await renderPodcast();
    await longPressEpisodeCard();

    expect(mockPush).not.toHaveBeenCalled();
  });
});
