import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok } from '@/src/core/foundation';
import { DEFAULT_SETTINGS } from '@/src/core/settings';
import type { Subscription, VideoItem } from '@/src/core/library';
import { translateApp } from '@/src/app/i18n/i18nFacade';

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
  useSafeAreaInsets: () => ({ top: 12, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

jest.mock('@/src/app/i18n/useI18n', () => {
  const { translateApp: translate } = jest.requireActual('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translate('zh-CN', key as never, vars as never),
    }),
  };
});

const mockSettings = { ...DEFAULT_SETTINGS };

jest.mock('@/src/app/runtime/services', () => ({
  useSetting: (key: string) => (mockSettings as Record<string, unknown>)[key],
  learning: {
    favorites: { list: jest.fn() },
    history: { list: jest.fn() },
  },
  subscriptions: { list: jest.fn() },
  feed: {
    loadHomeFeed: jest.fn(),
    loadMoreHome: jest.fn(),
    watchingItems: jest.fn(() => []),
  },
  settingsStore: { patch: jest.fn() },
}));

jest.mock('@/src/app/hooks/useTranslatedTitles', () => ({
  useTranslatedTitles: () => ({ map: {}, mode: 'none' }),
  displayTitle: (title: string) => ({ primary: title }),
}));

jest.mock('@/src/app/nav/tabScrollToTop', () => ({ useScrollToTopEvent: () => {} }));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

jest.mock('expo-image', () => ({ Image: 'Image' }));

jest.mock('@/src/ui/root-background', () => ({
  RootBackground: () => null,
  DEFAULT_AMBIENT_FADE_DISTANCE: 200,
}));

import { learning, subscriptions, feed } from '@/src/app/runtime/services';
import { buildAppTheme } from '@/src/ui/theme/useTheme';
import FeedScreen from '@/src/app/screens/feed/FeedScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const videoItem: VideoItem = {
  videoId: 'vid-1',
  title: '测试视频标题',
  channelId: 'ch-a',
  channelTitle: 'TED',
  published: 1_700_000_000_000,
  thumbnail: 'https://example.com/thumb.jpg',
  duration: 600,
};

const sub: Subscription = { channelId: 'ch-a', title: 'TED', addedAt: 1 };

async function renderFeed(options?: { subscriptions?: Subscription[] }) {
  (subscriptions.list as jest.Mock).mockResolvedValue(ok(options?.subscriptions ?? [sub]));
  (learning.history.list as jest.Mock).mockResolvedValue(ok([]));
  (learning.favorites.list as jest.Mock).mockResolvedValue(ok([]));
  (feed.loadHomeFeed as jest.Mock).mockResolvedValue(
    ok({
      items: [videoItem],
      pool: [videoItem],
      visibleCount: 1,
      hasMore: false,
      footer: 'end' as const,
      fromCache: false,
      updatedAt: 0,
    }),
  );
  await act(async () => {
    render(<FeedScreen />);
    await Promise.resolve();
  });
}

type HostNode = {
  type?: unknown;
  props?: Record<string, unknown>;
  children?: unknown;
  instance?: HostNode;
};

function unwrap(node: unknown): HostNode | null {
  if (!node || typeof node !== 'object') return null;
  const inner = node as HostNode;
  return (inner.instance ?? inner) as HostNode;
}

function walk(node: unknown, visit: (node: HostNode) => void): void {
  const host = unwrap(node);
  if (!host) return;
  visit(host);
  const kids = Array.isArray(host.children) ? host.children : [];
  kids.forEach((kid) => walk(kid, visit));
}

function findAll(node: unknown, pred: (node: HostNode) => boolean): HostNode[] {
  const hits: HostNode[] = [];
  walk(node, (host) => {
    if (pred(host)) hits.push(host);
  });
  return hits;
}

function subtreeText(node: HostNode): string {
  let text = '';
  walk(node, (host) => {
    const child = host.props?.children;
    if (typeof child === 'string') text += child;
  });
  return text;
}

async function renderFeedLoading(layout: 'list' | 'grid' | 'large') {
  mockSettings.discoverLayout = layout;
  (subscriptions.list as jest.Mock).mockResolvedValue(ok([sub]));
  (learning.history.list as jest.Mock).mockResolvedValue(ok([]));
  (learning.favorites.list as jest.Mock).mockResolvedValue(ok([]));
  (feed.loadHomeFeed as jest.Mock).mockImplementation(() => new Promise(() => {}));
  await act(async () => {
    render(<FeedScreen />);
    await Promise.resolve();
  });
}

function aspectRatioThumbs(root: unknown): number {
  return findAll(root, (n) => {
    const style = StyleSheet.flatten((n.props?.style ?? {}) as never);
    return style?.aspectRatio === 16 / 9;
  }).length;
}

describe('FeedScreen 首页加载骨架（W8-10d）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('list 布局：6 条 videoRow 行骨架', async () => {
    await renderFeedLoading('list');
    const list = screen.getByTestId('feed-skeleton-list');
    const thumbs = findAll(list, (n) => {
      const style = StyleSheet.flatten((n.props?.style ?? {}) as never);
      return style?.width === 168;
    });
    expect(thumbs).toHaveLength(6);
  });

  it('grid 布局：双列 6 格 16:9 缩略骨架', async () => {
    await renderFeedLoading('grid');
    const grid = screen.getByTestId('feed-skeleton-grid');
    expect(aspectRatioThumbs(grid)).toBe(6);
  });

  it('large 布局：3 张全宽 16:9 大卡骨架', async () => {
    await renderFeedLoading('large');
    const large = screen.getByTestId('feed-skeleton-large');
    expect(aspectRatioThumbs(large)).toBe(3);
  });
});

describe('FeedScreen 首页顶部层级（W8-06a）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loaded 列表态：标题行吸顶配置仅作用于首行，且标题行有不透明底色与安全区留白', async () => {
    await renderFeed();
    const theme = buildAppTheme('light', 'blue', 'subtle');

    const lists = findAll(screen.root, (n) => n.props?.stickyHeaderIndices !== undefined);
    expect(lists.length).toBeGreaterThan(0);
    expect(lists[0].props?.stickyHeaderIndices).toEqual([0]);

    const bars = findAll(screen.root, (n) => {
      const style = StyleSheet.flatten((n.props?.style ?? {}) as never);
      return style?.backgroundColor === theme.colors.background && style?.paddingTop !== undefined;
    });
    const bar = bars.find((b) => subtreeText(b).includes(t('feed.title')));
    expect(bar).toBeTruthy();
    const barStyle = StyleSheet.flatten((bar?.props?.style ?? {}) as never);
    expect(barStyle.backgroundColor).toBe(theme.colors.background);
    expect(barStyle.paddingTop).toBe(12 + 8);
  });

  it('标题行右侧「搜索频道」图标钮跳转添加订阅页，且不渲染整宽搜索 pill', async () => {
    await renderFeed();
    expect(screen.queryByText(t('feed.search'))).toBeNull();

    const channelButtons = screen.getAllByLabelText(t('feed.emptyAction'));
    expect(channelButtons.length).toBeGreaterThanOrEqual(2);
    // 标题行 IconButton 为 44dp，chips 尾部「+」方块为 56dp。
    const titleButton = channelButtons.find((node) => {
      const style = StyleSheet.flatten((unwrap(node)?.props?.style ?? {}) as never);
      return style.width === 44;
    });
    expect(titleButton).toBeTruthy();
    await act(async () => {
      fireEvent.press(titleButton!);
    });
    expect(mockPush).toHaveBeenCalledWith('/add-subscription');
  });

  it('零订阅时仍渲染全部频道与尾部「+」入口', async () => {
    await renderFeed({ subscriptions: [] });
    expect(screen.getByText(t('feed.channelFilterAll'))).toBeTruthy();
    expect(screen.getAllByLabelText(t('feed.emptyAction')).length).toBeGreaterThan(0);
  });
});
