import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok } from '@/src/core/foundation';
import type { VideoItem } from '@/src/core/library';
import { translateApp } from '@/src/app/i18n/i18nFacade';

let mockRouteParams: Record<string, string | undefined> = {
  channelId: 'ch-ted',
  title: 'TED',
  avatar: 'https://example.com/avatar.jpg',
  handle: '@TED',
  subscribers: '120万',
  videos: '350',
};

const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
    useLocalSearchParams: () => mockRouteParams,
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        callback();
      }, [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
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
  feed: { loadChannelFeed: jest.fn(), loadMoreChannel: jest.fn() },
  learning: {
    favorites: { list: jest.fn(), toggle: jest.fn(), remove: jest.fn() },
    history: { list: jest.fn(), remove: jest.fn() },
  },
  subscriptions: { get: jest.fn(), add: jest.fn(), remove: jest.fn() },
  useSetting: () => undefined,
  settingsStore: { getSnapshot: () => ({ settings: {} }) },
  titleTranslation: { translateTitles: jest.fn() },
}));

jest.mock('@/src/app/files/shareVideo', () => ({
  shareVideoLink: jest.fn(async () => true),
  copyVideoLink: jest.fn(async () => true),
}));

jest.mock('@/src/app/facades/youtubeFacade', () => ({
  fetchChannelPlaylistsPage: jest.fn(),
  fetchPlaylistVideosPage: jest.fn(),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

import { feed, learning, subscriptions } from '@/src/app/runtime/services';
import {
  fetchChannelPlaylistsPage,
  fetchPlaylistVideosPage,
} from '@/src/app/facades/youtubeFacade';
import ChannelScreen from '@/src/app/screens/channel/ChannelScreen';

const services = {
  feed: feed as unknown as {
    loadChannelFeed: jest.Mock;
    loadMoreChannel: jest.Mock;
  },
  history: learning.history as unknown as { list: jest.Mock; remove: jest.Mock },
  favorites: learning.favorites as unknown as {
    list: jest.Mock;
    toggle: jest.Mock;
    remove: jest.Mock;
  },
  subscriptions: subscriptions as unknown as {
    get: jest.Mock;
    add: jest.Mock;
    remove: jest.Mock;
  },
  playlists: fetchChannelPlaylistsPage as jest.Mock,
  playlistVideos: fetchPlaylistVideosPage as jest.Mock,
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const videoItem: VideoItem = {
  videoId: 'vid-1',
  title: 'Demo video',
  channelId: 'ch-ted',
  channelTitle: 'TED',
  thumbnail: 'https://example.com/thumb.jpg',
  published: 1_700_000_000_000,
  duration: 300,
  viewCount: 1000,
};

type TestNode = { props: Record<string, unknown>; children: TestNode[] };
function walk(node: unknown, out: TestNode[]): TestNode[] {
  if (!node || typeof node !== 'object') return out;
  const current = node as TestNode;
  if (current.props) out.push(current);
  (current.children ?? []).forEach((child) => walk(child, out));
  return out;
}
function hiddenBars() {
  return walk(screen.root as unknown as TestNode, []).filter(
    (n) => n.props.accessibilityElementsHidden === true,
  );
}
function styleOf(bar: { props: { style: Record<string, unknown> } }) {
  return StyleSheet.flatten(bar.props.style) as Record<string, unknown>;
}
function hasThumbBar() {
  return hiddenBars().some((bar) => {
    const style = styleOf(bar as never);
    return style.width === 168 && style.height === 94;
  });
}

async function renderChannel(options?: { favoritedVideoIds?: string[] }) {
  services.history.list.mockResolvedValue(ok([]));
  services.favorites.list.mockResolvedValue(
    ok((options?.favoritedVideoIds ?? []).map((videoId) => ({ videoId, savedAt: 1 }))),
  );
  services.subscriptions.get.mockResolvedValue(ok({ subscribed: false }));
  services.favorites.toggle.mockResolvedValue(ok({ added: true, items: [] }));
  await act(async () => {
    render(<ChannelScreen />);
  });
}

describe('ChannelScreen（频道页）骨架接入', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {
      channelId: 'ch-ted',
      title: 'TED',
      avatar: 'https://example.com/avatar.jpg',
      handle: '@TED',
      subscribers: '120万',
      videos: '350',
    };
  });

  it('视频 tab 首屏：档案头占位（92 圆头像）+ 视频行骨架（168×94 缩略位）', async () => {
    services.feed.loadChannelFeed.mockImplementation(() => new Promise(() => {}));
    await renderChannel();
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    const bars = hiddenBars();
    const avatar = bars.find((bar) => {
      const style = styleOf(bar as never);
      return style.width === 92 && style.height === 92 && style.borderRadius === 999;
    });
    expect(avatar).toBeTruthy();
    expect(hasThumbBar()).toBe(true);
  });

  it('播放列表 tab 骨架为纯文本卡（无缩略位 + 右侧图标位）', async () => {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    services.playlists.mockImplementation(() => new Promise(() => {}));
    await renderChannel();
    await screen.findByText('Demo video');
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('channel.playlists') }));
    });
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(hasThumbBar()).toBe(false);
    const bars = hiddenBars();
    const iconSlot = bars.find((bar) => {
      const style = styleOf(bar as never);
      return style.width === 24 && style.height === 24;
    });
    expect(iconSlot).toBeTruthy();
  });

  it('档案头标题两行截断、元信息单行截断，且全文通过无障碍标签保留', async () => {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    await renderChannel();
    await screen.findByText('Demo video');

    const titleNode = walk(screen.root as unknown as TestNode, []).find(
      (n) => n.props.accessibilityLabel === 'TED',
    );
    expect(titleNode).toBeTruthy();
    expect(titleNode?.props.numberOfLines).toBe(2);

    const metaNode = walk(screen.root as unknown as TestNode, []).find(
      (n) =>
        typeof n.props.accessibilityLabel === 'string' &&
        n.props.accessibilityLabel.includes('@TED'),
    );
    expect(metaNode).toBeTruthy();
    expect(metaNode?.props.numberOfLines).toBe(1);
  });

  it('播放列表视频弹窗骨架为视频行（168×94 缩略位）', async () => {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    services.playlists.mockResolvedValue({
      items: [{ playlistId: 'pl-1', title: 'Talks', videoCount: 12 }],
      continuation: undefined,
    });
    services.playlistVideos.mockImplementation(() => new Promise(() => {}));
    await renderChannel();
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('channel.playlists') }));
    });
    await screen.findByText('Talks');
    const row = walk(screen.root as unknown as TestNode, []).find(
      (n) =>
        typeof n.props.accessibilityLabel === 'string' &&
        n.props.accessibilityLabel.includes('Talks'),
    );
    expect(row).toBeTruthy();
    await act(async () => {
      fireEvent.press(row as never);
    });
    expect(await screen.findByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(hasThumbBar()).toBe(true);
  });
});

describe('ChannelScreen 视频行长按操作面板（W8-05-3）', () => {
  const playlistItem: VideoItem = {
    videoId: 'vid-2',
    title: 'Playlist video',
    channelId: 'ch-ted',
    channelTitle: 'TED',
    thumbnail: 'https://example.com/playlist.jpg',
    published: 1_700_000_000_000,
    duration: 240,
    viewCount: 500,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {
      channelId: 'ch-ted',
      title: 'TED',
      avatar: 'https://example.com/avatar.jpg',
      handle: '@TED',
      subscribers: '120万',
      videos: '350',
    };
  });

  async function openPlaylistModal() {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    services.playlists.mockResolvedValue({
      items: [{ playlistId: 'pl-1', title: 'Talks', videoCount: 12 }],
      continuation: undefined,
    });
    services.playlistVideos.mockResolvedValue({
      items: [playlistItem],
      continuation: undefined,
    });
    await renderChannel();
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('channel.playlists') }));
    });
    await screen.findByText('Talks');
    const row = walk(screen.root as unknown as TestNode, []).find(
      (n) =>
        typeof n.props.accessibilityLabel === 'string' &&
        n.props.accessibilityLabel.includes('Talks'),
    );
    await act(async () => {
      fireEvent.press(row as never);
    });
    await screen.findByText('Playlist video');
  }

  it('V5 最新/热门视频行长按弹出 video 面板，且不出现「查看频道」', async () => {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    await renderChannel();
    await screen.findByText('Demo video');

    const card = screen.getByRole('button', { name: /Demo video/ });
    await act(async () => {
      await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });

    expect(screen.getByRole('button', { name: t('feed.actionFavorite') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionMarkWatched') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionRemoveWatching') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionShare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionCopyLink') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
  });

  it('V6 播放列表弹窗内视频行长按弹出面板，弹窗保持打开且不跳转播放器', async () => {
    await openPlaylistModal();

    const card = screen.getByRole('button', { name: /Playlist video/ });
    await act(async () => {
      await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });

    expect(screen.getByRole('button', { name: t('feed.actionFavorite') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
    // 播放列表弹窗未被关闭
    expect(screen.getAllByText('Talks').length).toBeGreaterThan(0);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('点选收藏动作调用 favorites.toggle 并关闭面板', async () => {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    await renderChannel();
    await screen.findByText('Demo video');

    const card = screen.getByRole('button', { name: /Demo video/ });
    await act(async () => {
      await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: t('feed.actionFavorite') }));
    });

    expect(services.favorites.toggle).toHaveBeenCalledWith(
      expect.objectContaining({ videoId: videoItem.videoId }),
    );
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
  });

  it('长按不触发打开视频跳转', async () => {
    services.feed.loadChannelFeed.mockResolvedValue(ok({ items: [videoItem], exhausted: true }));
    await renderChannel();
    await screen.findByText('Demo video');

    const card = screen.getByRole('button', { name: /Demo video/ });
    await act(async () => {
      await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });

    expect(mockPush).not.toHaveBeenCalled();
  });
});
