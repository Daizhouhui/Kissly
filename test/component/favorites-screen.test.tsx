import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok, type Result } from '@/src/core/foundation';
import type { FavoriteItem, SentenceFavorite } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';

let mockRouteParams: Record<string, string | undefined> = {};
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
  learning: {
    favorites: { list: jest.fn(), removeMany: jest.fn(), remove: jest.fn() },
    sentences: { list: jest.fn(), removeMany: jest.fn() },
    history: { list: jest.fn(), remove: jest.fn() },
  },
}));

jest.mock('@/src/app/files/shareVideo', () => ({
  shareVideoLink: jest.fn(async () => true),
  copyVideoLink: jest.fn(async () => true),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

import { learning } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import FavoritesScreen from '@/src/app/screens/learning/FavoritesScreen';

const { favorites, sentences } = learning as unknown as {
  favorites: { list: jest.Mock; removeMany: jest.Mock; remove: jest.Mock };
  sentences: { list: jest.Mock; removeMany: jest.Mock };
};

const t = (key: string, vars?: Record<string, unknown>) => translateApp('zh-CN', key as never, vars as never);

const videoItem: FavoriteItem = {
  videoId: 'vid-1',
  title: '喜欢的视频',
  author: '频道 A',
  thumbnail: 'https://example.com/thumb.jpg',
  savedAt: 1_700_000_000_000,
  duration: 300,
  progress: 0.4,
};

const sentenceItem: SentenceFavorite = {
  id: 'sent-1',
  videoId: 'vid-1',
  videoTitle: '喜欢的视频',
  videoAuthor: '频道 A',
  start: 12,
  end: 16,
  text: 'Hello world',
  translation: '你好世界',
  savedAt: 1_700_000_000_000,
};

async function renderFavorites(data?: { videos?: FavoriteItem[]; sentences?: SentenceFavorite[] }) {
  favorites.list.mockResolvedValue(ok(data?.videos ?? []));
  sentences.list.mockResolvedValue(ok(data?.sentences ?? []));
  await act(async () => {
    render(<FavoritesScreen />);
  });
}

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
function hasVideoThumbBar() {
  return hiddenBars().some((bar) => {
    const style = styleOf(bar as never);
    return style.width === 168 && style.height === 94;
  });
}

async function renderPendingFavorites() {
  favorites.list.mockImplementation(() => new Promise(() => {}));
  sentences.list.mockImplementation(() => new Promise(() => {}));
  await act(async () => {
    render(<FavoritesScreen />);
  });
}

describe('FavoritesScreen（B8 收藏管理页）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {};
  });

  it('首屏加载显示骨架屏（progressbar），不显示整页转圈文案', async () => {
    await renderPendingFavorites();
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
    expect(screen.queryByText(t('favorites.counts', { videos: 0, sentences: 0 }))).toBeNull();
  });

  it('视频 Tab 首屏骨架为视频行（含 168×94 缩略位）', async () => {
    await renderPendingFavorites();
    expect(hasVideoThumbBar()).toBe(true);
  });

  it('句子 Tab（?tab=sentence 深链）首屏骨架为纯文本卡，无视频缩略位', async () => {
    mockRouteParams = { tab: 'sentence' };
    await renderPendingFavorites();
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(hasVideoThumbBar()).toBe(false);
    expect(hiddenBars().length).toBeGreaterThan(0);
  });

  it('渲染标题、计数与视频/句子两个 tab', async () => {
    await renderFavorites({ videos: [videoItem], sentences: [sentenceItem] });
    expect(screen.getByText(t('favorites.title'))).toBeTruthy();
    expect(screen.getByText(t('favorites.counts', { videos: 1, sentences: 1 }))).toBeTruthy();
    const videoTab = screen.getByRole('tab', { name: t('favorites.tabVideo') });
    const sentenceTab = screen.getByRole('tab', { name: t('favorites.tabSentence') });
    expect(videoTab).toBeTruthy();
    expect(sentenceTab).toBeTruthy();
    expect(screen.getByText(t('favorites.manage'))).toBeTruthy();
    expect(screen.getByText('喜欢的视频')).toBeTruthy();
  });

  it('空态时显示对应空态文案，不显示管理入口', async () => {
    await renderFavorites({ videos: [], sentences: [] });
    expect(screen.getByText(t('favorites.emptyVideoTitle'))).toBeTruthy();
    expect(screen.queryByText(t('favorites.manage'))).toBeNull();
  });

  it('切换到句子 tab 展示句子收藏卡', async () => {
    await renderFavorites({ videos: [], sentences: [sentenceItem] });
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('favorites.tabSentence') }));
    });
    expect(screen.getByText('Hello world')).toBeTruthy();
    expect(screen.getByText('你好世界')).toBeTruthy();
    expect(screen.getByText(/喜欢的视频/)).toBeTruthy();
  });

  it('句子收藏行：普通态为 button，可读标签含原文/译文/视频标题/收藏时间', async () => {
    await renderFavorites({ videos: [], sentences: [sentenceItem] });
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('favorites.tabSentence') }));
    });
    const row = screen.getByRole('button', { name: /Hello world/ });
    const label = String(row.props.accessibilityLabel);
    expect(label).toContain('Hello world');
    expect(label).toContain('你好世界');
    expect(label).toContain('喜欢的视频');
    expect(label).toContain(t('favorites.savedAt', { time: '' }));
  });

  it('句子收藏行：管理态角色为 checkbox 并暴露 checked 态', async () => {
    await renderFavorites({ videos: [], sentences: [sentenceItem] });
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('favorites.tabSentence') }));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    const row = screen.getByRole('checkbox');
    expect(row.props.accessibilityState).toEqual({ checked: false });
    await act(async () => {
      fireEvent.press(row);
    });
    expect(row.props.accessibilityState).toEqual({ checked: true });
  });

  it('管理流程：进入管理 → 全选 → 删除确认 → 调用 removeMany', async () => {
    favorites.removeMany.mockResolvedValue(ok([] as FavoriteItem[]));
    await renderFavorites({ videos: [videoItem], sentences: [] });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    expect(screen.getByText(t('favorites.selected', { count: 0 }))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.selectAllButton')));
    });
    expect(screen.getByText(t('favorites.selected', { count: 1 }))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.batchDeleteButton')));
    });
    expect(screen.getByText(t('favorites.deleteVideoTitle'))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('common.delete')));
    });
    expect(favorites.removeMany).toHaveBeenCalledWith(['vid-1']);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(t('favorites.selected', { count: 0 }))).toBeNull();
  });

  it('管理态勾选行只切换选中，不打开播放器', async () => {
    await renderFavorites({ videos: [videoItem], sentences: [] });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    const row = screen.getByLabelText(t('a11y.selectItem', { label: '喜欢的视频' }));
    await act(async () => {
      fireEvent.press(row);
    });
    expect(screen.getByText(t('favorites.selected', { count: 1 }))).toBeTruthy();
  });
});

describe('FavoritesScreen 视频行长按面板（W8-05-4）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {};
  });

  it('非管理态长按视频行弹出面板，动作为取消收藏/分享/复制链接，无查看频道', async () => {
    await renderFavorites({ videos: [videoItem], sentences: [] });
    const card = screen.getByRole('button', { name: /喜欢的视频/ });
    await act(async () => {
      fireEvent(card, 'longPress');
    });
    expect(screen.getByRole('header', { name: videoItem.title })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionUnfavorite') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionShare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionCopyLink') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
  });

  it('卡片暴露 longPress 无障碍动作，触发后同样打开面板', async () => {
    await renderFavorites({ videos: [videoItem], sentences: [] });
    const card = screen.getByRole('button', { name: /喜欢的视频/ });
    const actions = card.props.accessibilityActions as Array<{ name: string; label: string }>;
    expect(actions).toHaveLength(1);
    expect(actions[0].name).toBe('longPress');
    await act(async () => {
      fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });
    expect(screen.getByRole('button', { name: t('feed.actionUnfavorite') })).toBeTruthy();
  });

  it('单行取消收藏：直接执行、关闭面板并从列表移除，走 favorites.remove 不触发批量删除', async () => {
    favorites.remove.mockResolvedValue(ok([] as FavoriteItem[]));
    await renderFavorites({ videos: [videoItem], sentences: [] });
    await act(async () => {
      fireEvent(screen.getByRole('button', { name: /喜欢的视频/ }), 'longPress');
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: t('feed.actionUnfavorite') }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(favorites.remove).toHaveBeenCalledWith('vid-1');
    expect(favorites.removeMany).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(t('feed.favoriteRemoved'));
    expect(screen.queryByText('喜欢的视频')).toBeNull();
    expect(screen.queryByRole('button', { name: t('feed.actionShare') })).toBeNull();
  });

  it('管理态长按不弹面板，不干扰勾选', async () => {
    await renderFavorites({ videos: [videoItem], sentences: [] });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    const card = screen.getByRole('button', { name: /喜欢的视频/ });
    await act(async () => {
      fireEvent(card, 'longPress');
    });
    expect(screen.queryByRole('header', { name: t('feed.videoActions') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('feed.actionUnfavorite') })).toBeNull();
  });

  it('点按视频行仍跳转播放器', async () => {
    await renderFavorites({ videos: [videoItem], sentences: [] });
    fireEvent.press(screen.getByRole('button', { name: /喜欢的视频/ }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/player'));
  });
});

describe('Result 助手', () => {
  it('ok 包装', () => {
    const value: Result<number> = ok(1);
    expect(value.ok).toBe(true);
  });
});
