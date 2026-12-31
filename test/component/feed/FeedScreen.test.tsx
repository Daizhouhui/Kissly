import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ok } from '@/src/core/foundation';
import { DEFAULT_SETTINGS } from '@/src/core/settings';
import type { Subscription, VideoItem } from '@/src/core/library';
import type { HistoryItem } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';

const mockPush = jest.fn();

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn().mockResolvedValue(undefined) }));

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
    favorites: { list: jest.fn(), toggle: jest.fn(), remove: jest.fn() },
    history: { list: jest.fn(), record: jest.fn(), remove: jest.fn() },
  },
  subscriptions: { list: jest.fn() },
  feed: {
    loadHomeFeed: jest.fn(),
    loadMoreHome: jest.fn(),
    watchingItems: jest.fn(() => []),
  },
  settingsStore: { patch: jest.fn().mockResolvedValue({ ok: true }) },
}));

jest.mock('@/src/app/files/shareVideo', () => ({
  shareVideoLink: jest.fn(async () => true),
  copyVideoLink: jest.fn(async () => true),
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

jest.mock('expo-linear-gradient', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { LinearGradient: (props: Record<string, unknown>) => React.createElement(View, props) };
});

jest.mock('@/src/ui/root-background', () => ({
  RootBackground: () => null,
  DEFAULT_AMBIENT_FADE_DISTANCE: 200,
}));

import { learning, settingsStore, subscriptions, feed } from '@/src/app/runtime/services';
import { copyVideoLink, shareVideoLink } from '@/src/app/files/shareVideo';
import { buildAppTheme, withAlpha } from '@/src/ui/theme/useTheme';
import FeedScreen from '@/src/app/screens/feed/FeedScreen';
import {
  FEED_TOPBAR,
  FeedTopBar,
  feedTopBarExpandedHeight,
} from '@/src/app/screens/feed/FeedTopBar';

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

const videoItemB: VideoItem = {
  videoId: 'vid-2',
  title: '另一频道视频',
  channelId: 'ch-b',
  channelTitle: 'Sydney',
  published: 1_700_000_000_000,
  thumbnail: 'https://example.com/thumb-b.jpg',
  duration: 420,
};

const sub: Subscription = { channelId: 'ch-a', title: 'TED', addedAt: 1 };
const subB: Subscription = { channelId: 'ch-b', title: 'Sydney', addedAt: 2 };

async function renderFeed(options?: {
  subscriptions?: Subscription[];
  watching?: VideoItem[];
  historyEntry?: HistoryItem;
  historyEntries?: HistoryItem[];
  items?: VideoItem[];
}) {
  mockSettings.discoverLayout = 'list';
  (subscriptions.list as jest.Mock).mockResolvedValue(ok(options?.subscriptions ?? [sub]));
  (learning.history.list as jest.Mock).mockResolvedValue(
    ok(options?.historyEntries ?? (options?.historyEntry ? [options.historyEntry] : [])),
  );
  (learning.favorites.list as jest.Mock).mockResolvedValue(ok([]));
  (feed.watchingItems as jest.Mock).mockReturnValue(options?.watching ?? []);
  const items = options?.items ?? [videoItem];
  (feed.loadHomeFeed as jest.Mock).mockResolvedValue(
    ok({
      items,
      pool: items,
      visibleCount: items.length,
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

/** 按 testID 在原始宿主树查找（绕过 RTL 默认对读屏隐藏节点的过滤）。 */
function getByTestIdRaw(testID: string): HostNode {
  const hits = findAll(screen.root, (n) => n.props?.testID === testID);
  expect(hits.length).toBe(1);
  return hits[0];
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

  it('loaded 列表态：头部透明叠在 RootBackground 氛围底上、全宽无横向内边距，收藏/历史入口可达', async () => {
    await renderFeed();

    const bar = getByTestIdRaw('feed-topbar');
    const barStyle = StyleSheet.flatten((bar.props?.style ?? {}) as never) as Record<
      string,
      unknown
    >;
    // 头部不带实色背景块：根层透明，RootBackground 氛围渐变连续透出
    expect(barStyle.backgroundColor).toBeUndefined();
    expect(barStyle.paddingHorizontal).toBeUndefined();
    expect(barStyle.paddingLeft).toBeUndefined();
    expect(barStyle.paddingRight).toBeUndefined();
    expect(barStyle.paddingTop).toBe(12 + 8);
    expect(screen.getAllByLabelText(t('a11y.openFavorites')).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText(t('a11y.openHistory')).length).toBeGreaterThan(0);
    // 头部不再作为列表 sticky 行：列表本身不挂 stickyHeaderIndices（空数组/未挂载）
    const lists = findAll(screen.root, (n) => n.props?.stickyHeaderIndices !== undefined);
    expect(lists.length).toBeGreaterThan(0);
    expect(lists[0].props?.stickyHeaderIndices ?? []).toEqual([]);
  });

  it('展开态：完整搜索 pill 显示占位文案并跳转添加订阅页；展开标题行只留收藏/历史，不含搜索钮', async () => {
    await renderFeed();
    const expanded = getByTestIdRaw('feed-topbar-expanded');
    const compact = getByTestIdRaw('feed-topbar-compact');

    // 双态读屏互斥：展开态紧凑条整组隐藏，展开组可达
    expect(expanded.props?.accessibilityElementsHidden).toBe(false);
    expect(expanded.props?.importantForAccessibility).toBe('auto');
    expect(compact.props?.accessibilityElementsHidden).toBe(true);
    expect(compact.props?.importantForAccessibility).toBe('no-hide-descendants');
    // 隐藏层不截获点击：展开态紧凑层 pointerEvents 关闭，展开层开启
    expect(expanded.props?.pointerEvents).toBe('auto');
    expect(compact.props?.pointerEvents).toBe('none');

    const pillRaw = getByTestIdRaw('feed-search-pill');
    expect(subtreeText(pillRaw)).toContain(t('feed.search'));

    const expandedLabels = findAll(expanded, (n) => n.props?.accessibilityRole === 'button').map(
      (n) => n.props?.accessibilityLabel,
    );
    expect(expandedLabels).toContain(t('a11y.openFavorites'));
    expect(expandedLabels).toContain(t('a11y.openHistory'));
    // 展开组内搜索 pill 播报统一的搜索频道文案
    expect(expandedLabels).toContain(t('a11y.searchChannel'));

    const pill = screen.getByTestId('feed-search-pill');
    await act(async () => {
      fireEvent.press(pill);
    });
    expect(mockPush).toHaveBeenCalledWith('/add-subscription');
  });

  it('零订阅时仍渲染全部频道与尾部「+」入口', async () => {
    await renderFeed({ subscriptions: [] });
    expect(screen.getByText(t('feed.channelFilterAll'))).toBeTruthy();
    expect(screen.getAllByLabelText(t('a11y.searchChannel')).length).toBeGreaterThan(0);
  });
});

describe('FeedScreen 首页壳层（W9-01）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('继续观看区块不再渲染「继续观看」标题，叠放主卡保留', async () => {
    await renderFeed({ watching: [videoItem] });
    expect(screen.queryByText(t('feed.continueWatching'))).toBeNull();
    expect(screen.getByTestId('watching-main-card')).toBeTruthy();
  });

  it('继续观看叠放卡只取最近 5 条，并按最后观看时间倒序', async () => {
    const entries: HistoryItem[] = [];
    const videos: VideoItem[] = [];
    for (let i = 1; i <= 7; i += 1) {
      const id = `vid-${i}`;
      videos.push({
        videoId: id,
        title: `视频 ${i}`,
        channelId: 'ch-a',
        channelTitle: 'TED',
        published: 1_700_000_000_000,
        thumbnail: 'https://example.com/thumb.jpg',
        duration: 600,
      });
      entries.push({
        videoId: id,
        title: `视频 ${i}`,
        author: 'TED',
        savedAt: 1_700_000_000_000,
        lastWatchedAt: 1_700_000_000_000 + i,
        progress: 0.3,
        resumeAt: 10,
        duration: 600,
      });
    }
    // 逆序传入，验证排序依据来自 history 的 lastWatchedAt 而非入参顺序
    await renderFeed({
      watching: [...videos].reverse(),
      historyEntries: entries,
      items: videos,
    });

    const deckPages = findAll(screen.root, (n) => {
      const testID = String(n.props?.testID ?? '');
      return testID === 'watching-main-card' || testID.startsWith('watching-card-page');
    });
    expect(deckPages).toHaveLength(5);
    expect(screen.getByTestId('watching-main-card')).toBeTruthy();
    expect(screen.getByText('视频 7')).toBeTruthy();
    expect(screen.queryByText('视频 6')).toBeNull();
  });

  it('筛选行渲染「全部」「观看中」两枚 Chip；观看中筛选只列出在看集合', async () => {
    await renderFeed({
      subscriptions: [sub, subB],
      items: [videoItem, videoItemB],
      watching: [videoItem],
    });
    expect(screen.getByText(t('feed.filterAll'))).toBeTruthy();
    expect(screen.getByText(t('feed.filterWatching'))).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /测试视频标题/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /另一频道视频/ }).length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.press(screen.getByText(t('feed.filterWatching')));
    });
    expect(screen.getAllByRole('button', { name: /测试视频标题/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /另一频道视频/ })).toBeNull();
  });

  it('观看中筛选与频道筛选叠加：无结果走既有 noMatch 空态', async () => {
    await renderFeed({
      subscriptions: [sub, subB],
      items: [videoItem, videoItemB],
      watching: [videoItem],
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.channelChip', { title: 'Sydney' })));
    });
    await act(async () => {
      fireEvent.press(screen.getByText(t('feed.filterWatching')));
    });
    expect(screen.getByText(t('feed.noMatch'))).toBeTruthy();
  });

  it('布局按钮浮出锚定面板：当前项 soft 高亮 + ✓，点选直接持久化不循环，先触觉后关闭', async () => {
    await renderFeed();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('feed.layoutSwitch')));
    });

    const theme = buildAppTheme('light', 'blue', 'subtle');
    const listRow = screen.getByLabelText(t('feed.layoutList'));
    const gridRow = screen.getByLabelText(t('feed.layoutGrid'));
    const largeRow = screen.getByLabelText(t('feed.layoutLarge'));
    expect(listRow.props.accessibilityState?.selected).toBe(true);
    expect(gridRow.props.accessibilityState?.selected).toBe(false);
    expect(largeRow.props.accessibilityState?.selected).toBe(false);
    const listStyle = StyleSheet.flatten(listRow.props?.style ?? {});
    expect(listStyle.backgroundColor).toBe(theme.colors.primarySoft);

    // 仅当前布局行渲染 ✓，未选中行不渲染 checkmark（Android transparent 图标曾渲染成黑色）
    expect(screen.getAllByTestId('feed-layout-menu-check')).toHaveLength(1);
    expect(findAll(listRow, (n) => n.props?.testID === 'feed-layout-menu-check')).toHaveLength(1);
    expect(findAll(gridRow, (n) => n.props?.testID === 'feed-layout-menu-check')).toHaveLength(0);
    expect(findAll(largeRow, (n) => n.props?.testID === 'feed-layout-menu-check')).toHaveLength(0);

    await act(async () => {
      fireEvent.press(gridRow);
    });
    expect(settingsStore.patch).toHaveBeenCalledTimes(1);
    expect(settingsStore.patch).toHaveBeenCalledWith({ discoverLayout: 'grid' });
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText(t('feed.layoutGrid'))).toBeNull();
  });

  it('点按遮罩关闭布局面板，不触发持久化', async () => {
    await renderFeed();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('feed.layoutSwitch')));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('feed-layout-menu-backdrop'));
    });
    expect(screen.queryByLabelText(t('feed.layoutGrid'))).toBeNull();
    expect(settingsStore.patch).not.toHaveBeenCalled();
  });

  it('视频卡片文本不绑定滚动动画缩放（transform 仅为静态数值）', async () => {
    await renderFeed();
    const card = screen.getByRole('button', { name: /测试视频标题/ });
    const cardStyle = StyleSheet.flatten(card.props?.style ?? {});
    const transforms = Array.isArray(cardStyle.transform) ? cardStyle.transform : [];
    for (const entry of transforms) {
      expect(typeof entry?.scale).toBe('number');
    }
  });
});

describe('FeedScreen 长按操作面板（W8-05-2）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const historyEntry: HistoryItem = {
    videoId: 'vid-1',
    title: '测试视频标题',
    author: 'TED',
    savedAt: 1_700_000_000_000,
    lastWatchedAt: 1_700_000_000_000,
    progress: 0.4,
    resumeAt: 120,
    duration: 600,
  };

  async function longPressCard(name: RegExp) {
    await act(async () => {
      fireEvent(screen.getByRole('button', { name }), 'longPress');
    });
  }

  async function pressPanelAction(label: string) {
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: label }));
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  it('长按整卡打开底部面板：出收藏/标已看/移除继续看/查看频道/分享/复制链接；旧 ⋮ 入口移除，卡片保留 longPress 读屏动作', async () => {
    await renderFeed();
    // 旧右侧 ⋮ 菜单的无障碍标签不再渲染
    expect(
      screen.queryByLabelText(t('a11y.videoMenuButton', { title: videoItem.title })),
    ).toBeNull();

    const card = screen.getByRole('button', { name: /测试视频标题/ });
    const cardActions = card.props.accessibilityActions as Array<{ name: string }>;
    expect(cardActions.some((action) => action.name === 'longPress')).toBe(true);

    await longPressCard(/测试视频标题/);
    expect(screen.getByRole('header', { name: videoItem.title })).toBeTruthy();
    for (const key of [
      'feed.actionFavorite',
      'feed.actionMarkWatched',
      'feed.actionRemoveWatching',
      'feed.actionOpenChannel',
      'feed.actionShare',
      'feed.actionCopyLink',
    ]) {
      expect(screen.getByRole('button', { name: t(key) })).toBeTruthy();
    }
  });

  it('点选「收藏」调用 toggle、面板关闭；收藏态回写后再次打开为取消收藏', async () => {
    (learning.favorites.toggle as jest.Mock).mockResolvedValue(
      ok({
        added: true,
        items: [
          {
            videoId: videoItem.videoId,
            title: videoItem.title,
            author: videoItem.channelTitle,
            thumbnail: videoItem.thumbnail,
            savedAt: 1,
          },
        ],
      }),
    );
    await renderFeed();
    await longPressCard(/测试视频标题/);

    await pressPanelAction(t('feed.actionFavorite'));
    expect(learning.favorites.toggle).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId: 'vid-1',
        title: '测试视频标题',
        author: 'TED',
      }),
    );
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();

    // 收藏态已回写，再次长按首动作为「取消收藏」
    await longPressCard(/测试视频标题/);
    expect(screen.getByRole('button', { name: t('feed.actionUnfavorite') })).toBeTruthy();
  });

  it('点选「查看频道」跳频道页并关闭面板', async () => {
    await renderFeed();
    await longPressCard(/测试视频标题/);
    await pressPanelAction(t('feed.actionOpenChannel'));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/channel?channelId=ch-a'));
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
  });

  it('点选「分享」调起系统分享 helper，点选「复制链接」写入剪贴板 helper', async () => {
    await renderFeed();
    await longPressCard(/测试视频标题/);
    await pressPanelAction(t('feed.actionShare'));
    expect(shareVideoLink).toHaveBeenCalledWith({
      videoId: 'vid-1',
      title: '测试视频标题',
    });
    expect(screen.queryByRole('button', { name: t('feed.actionShare') })).toBeNull();

    await longPressCard(/测试视频标题/);
    await pressPanelAction(t('feed.actionCopyLink'));
    expect(copyVideoLink).toHaveBeenCalledWith('vid-1');
  });

  it('点选「取消」关闭面板，不触发任何仓库动作', async () => {
    await renderFeed();
    await longPressCard(/测试视频标题/);
    await pressPanelAction(t('common.cancel'));
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
    expect(learning.favorites.toggle).not.toHaveBeenCalled();
    expect(learning.history.remove).not.toHaveBeenCalled();
    expect(learning.history.record).not.toHaveBeenCalled();
  });

  it('继续观看叠放主卡长按同样打开面板', async () => {
    await renderFeed({ watching: [videoItem], historyEntry });
    const deckCard = screen.getByTestId('watching-main-card');
    await act(async () => {
      fireEvent(deckCard, 'longPress');
    });
    expect(screen.getByRole('button', { name: t('feed.actionFavorite') })).toBeTruthy();
  });
});

describe('FeedTopBar 双态与头部占位（W10-01）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  async function renderTopBar(collapsed: boolean) {
    const collapse = { value: collapsed ? 1 : 0 } as unknown as SharedValue<number>;
    const handlers = {
      onOpenFavorites: jest.fn(),
      onOpenHistory: jest.fn(),
      onOpenSearch: jest.fn(),
    };
    await act(async () => {
      render(<FeedTopBar collapse={collapse} collapsed={collapsed} {...handlers} />);
      await Promise.resolve();
    });
    return { collapse, ...handlers };
  }

  function scrimStyleRecord(node: HostNode): Record<string, unknown> {
    return StyleSheet.flatten((node.props?.style ?? {}) as never) as Record<string, unknown>;
  }

  it('折叠态：紧凑条显示收藏/历史/搜索钮，pill 只挂在隐藏的展开组内，双态读屏互斥', async () => {
    await renderTopBar(true);
    const expanded = getByTestIdRaw('feed-topbar-expanded');
    const compact = getByTestIdRaw('feed-topbar-compact');

    expect(expanded.props?.accessibilityElementsHidden).toBe(true);
    expect(expanded.props?.importantForAccessibility).toBe('no-hide-descendants');
    expect(compact.props?.accessibilityElementsHidden).toBe(false);
    expect(compact.props?.importantForAccessibility).toBe('auto');
    // 折叠态反向：展开层关闭指针事件，紧凑层开启
    expect(expanded.props?.pointerEvents).toBe('none');
    expect(compact.props?.pointerEvents).toBe('auto');

    const compactLabels = findAll(compact, (n) => n.props?.accessibilityRole === 'button').map(
      (n) => n.props?.accessibilityLabel,
    );
    expect(compactLabels).toContain(t('a11y.openFavorites'));
    expect(compactLabels).toContain(t('a11y.openHistory'));
    expect(compactLabels).toContain(t('a11y.searchChannel'));

    expect(findAll(expanded, (n) => n.props?.testID === 'feed-search-pill')).toHaveLength(1);
    expect(findAll(compact, (n) => n.props?.testID === 'feed-search-pill')).toHaveLength(0);
  });

  it('折叠背罩：存在且不拦截点击，平台近实底 + 尾段渐隐，同色三段渐变', async () => {
    const theme = buildAppTheme('light', 'blue', 'subtle');
    await renderTopBar(true);
    const scrim = getByTestIdRaw('feed-topbar-scrim');
    expect(scrim.props?.pointerEvents).toBe('none');

    const scrimStyle = scrimStyleRecord(scrim);
    expect(scrimStyle.opacity).toBe(1);
    // 安全区 12 + 顶距 8 + 紧凑行 44 + 渐隐尾段 12
    const plateauHeight = 12 + FEED_TOPBAR.pillGap + FEED_TOPBAR.compactRowHeight;
    const totalHeight = plateauHeight + FEED_TOPBAR.scrimTail;
    expect(scrimStyle.height).toBe(totalHeight);
    const plateauFrac = plateauHeight / totalHeight;

    const gradient = findAll(scrim, (n) => Array.isArray(n.props?.colors))[0];
    expect(gradient).toBeTruthy();
    expect(gradient.props?.colors).toEqual([
      withAlpha(theme.colors.background, 0.98),
      withAlpha(theme.colors.background, 0.96),
      withAlpha(theme.colors.background, 0),
    ]);
    expect(gradient.props?.locations).toEqual([0, plateauFrac, 1]);
  });

  it('展开态背罩透明度为 0（保持透明，不出现底色块/硬线）', async () => {
    await renderTopBar(false);
    const scrim = getByTestIdRaw('feed-topbar-scrim');
    expect(scrim.props?.pointerEvents).toBe('none');
    const scrimStyle = scrimStyleRecord(scrim);
    expect(scrimStyle.opacity).toBe(0);
  });

  it('列表 contentContainerStyle 的 paddingTop 等于展开态头部占位高度', async () => {
    await renderFeed();
    const expected = feedTopBarExpandedHeight(12);
    const lists = findAll(screen.root, (n) => n.props?.onScroll !== undefined);
    expect(lists.length).toBe(1);
    const listStyle = StyleSheet.flatten(
      (lists[0].props?.contentContainerStyle ?? {}) as never,
    ) as Record<string, unknown>;
    expect(listStyle.paddingTop).toBe(expected);
  });

  it('plainBody（骨架/空/错态）外层 paddingTop 等于展开态头部占位高度', async () => {
    await renderFeedLoading('list');
    const expected = feedTopBarExpandedHeight(12);
    const placeholders = findAll(screen.root, (n) => {
      const style = StyleSheet.flatten((n.props?.style ?? {}) as never);
      return style?.paddingTop === expected;
    });
    expect(placeholders.length).toBeGreaterThanOrEqual(1);
  });
});
