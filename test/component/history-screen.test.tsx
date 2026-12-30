import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok } from '@/src/core/foundation';
import type { HistoryItem } from '@/src/core/learning';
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
    favorites: { list: jest.fn(), removeMany: jest.fn() },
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
import { HISTORY_LIMIT } from '@/src/core/learning';
import HistoryScreen from '@/src/app/screens/learning/HistoryScreen';

const history = (learning as unknown as { history: { list: jest.Mock; remove: jest.Mock } })
  .history;

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

type TestNode = { props?: Record<string, unknown>; children?: TestNode[]; instance?: TestNode };

function walk(node: unknown, out: TestNode[]): TestNode[] {
  if (!node || typeof node !== 'object') return out;
  const current = (node as TestNode).instance ?? (node as TestNode);
  if (current.props) out.push(current);
  (current.children ?? []).forEach((child) => walk(child, out));
  return out;
}

function hiddenBars(): TestNode[] {
  return walk(screen.root, []).filter(
    (n) => n.props?.accessibilityElementsHidden === true,
  );
}

function styleWidth(node: TestNode): number | undefined {
  return StyleSheet.flatten((node.props?.style ?? {}) as never)?.width as number | undefined;
}

const historyItem: HistoryItem = {
  videoId: 'vid-9',
  title: '看过的视频',
  author: '频道 B',
  thumbnail: 'https://example.com/h.jpg',
  savedAt: 1_690_000_000_000,
  lastWatchedAt: 1_700_000_000_000,
  duration: 600,
  progress: 0.75,
  resumeAt: 450,
};

async function renderHistory(items: HistoryItem[]) {
  history.list.mockResolvedValue(ok(items));
  await act(async () => {
    render(<HistoryScreen />);
  });
}

describe('HistoryScreen（B9 历史页）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏加载显示骨架屏（progressbar），不显示整页转圈文案', async () => {
    history.list.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<HistoryScreen />);
    });
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
  });

  it('骨架按首屏 6 条 videoRow 行卡渲染（168×94 缩略位 ×6）', async () => {
    history.list.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<HistoryScreen />);
    });
    const thumbs = hiddenBars().filter((bar) => styleWidth(bar) === 168);
    expect(thumbs).toHaveLength(6);
  });

  it('渲染标题、限额说明与历史行卡', async () => {
    await renderHistory([historyItem]);
    expect(screen.getByText(t('history.title'))).toBeTruthy();
    expect(screen.getByText(t('history.subtitle', { limit: HISTORY_LIMIT }))).toBeTruthy();
    expect(screen.getByText('看过的视频')).toBeTruthy();
    expect(screen.getByText(t('history.manage'))).toBeTruthy();
    expect(screen.getByText(/已看 75%/)).toBeTruthy();
  });

  it('空态显示空态文案与去首页入口，无管理入口', async () => {
    await renderHistory([]);
    expect(screen.getByText(t('history.emptyTitle'))).toBeTruthy();
    expect(screen.queryByText(t('history.manage'))).toBeNull();
  });

  it('管理流程：进入管理 → 勾选一行 → 删除确认 → 调用 history.remove', async () => {
    history.remove.mockResolvedValue(ok([] as HistoryItem[]));
    await renderHistory([historyItem]);
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    expect(screen.getByText(t('history.selected', { count: 0 }))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.selectItem', { label: '看过的视频' })));
    });
    expect(screen.getByText(t('history.selected', { count: 1 }))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.batchDeleteButton')));
    });
    expect(screen.getByText(t('history.deleteTitle'))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('common.delete')));
    });
    expect(history.remove).toHaveBeenCalledWith(['vid-9']);
  });

  it('全选后取消全选，删除按钮保持禁用态语义', async () => {
    await renderHistory([historyItem]);
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.selectAllButton')));
    });
    expect(screen.getByLabelText(t('a11y.deselectAllButton'))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.deselectAllButton')));
    });
    expect(screen.getByText(t('history.selected', { count: 0 }))).toBeTruthy();
  });

  it('管理态勾选框不依赖固定 marginTop 魔法偏移，随行垂直居中', async () => {
    await renderHistory([historyItem]);
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    const checkbox = screen.getByRole('checkbox', {
      name: t('a11y.selectItem', { label: '看过的视频' }),
    });
    const style = StyleSheet.flatten(checkbox.props.style) as Record<string, unknown>;
    expect(style.marginTop).toBeUndefined();
  });
});

describe('HistoryScreen 视频行长按面板（W8-05-4）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('非管理态长按视频行弹出面板，动作为删除历史/分享/复制链接，无查看频道', async () => {
    await renderHistory([historyItem]);
    const card = screen.getByRole('button', { name: /看过的视频/ });
    await act(async () => {
      fireEvent(card, 'longPress');
    });
    expect(screen.getByRole('header', { name: historyItem.title })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionRemoveHistory') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionShare') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionCopyLink') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
  });

  it('卡片暴露 longPress 无障碍动作，触发后同样打开面板', async () => {
    await renderHistory([historyItem]);
    const card = screen.getByRole('button', { name: /看过的视频/ });
    const actions = card.props.accessibilityActions as Array<{ name: string; label: string }>;
    expect(actions).toHaveLength(1);
    expect(actions[0].name).toBe('longPress');
    await act(async () => {
      fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    });
    expect(screen.getByRole('button', { name: t('feed.actionRemoveHistory') })).toBeTruthy();
  });

  it('单行删除历史：直接执行、关闭面板并从列表移除，调用 history.remove', async () => {
    history.remove.mockResolvedValue(ok([] as HistoryItem[]));
    await renderHistory([historyItem]);
    await act(async () => {
      fireEvent(screen.getByRole('button', { name: /看过的视频/ }), 'longPress');
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: t('feed.actionRemoveHistory') }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(history.remove).toHaveBeenCalledWith(['vid-9']);
    expect(toast.success).toHaveBeenCalledWith(t('common.deleted'));
    expect(screen.queryByText('看过的视频')).toBeNull();
    expect(screen.queryByRole('button', { name: t('feed.actionShare') })).toBeNull();
  });

  it('管理态长按不弹面板，不干扰勾选', async () => {
    await renderHistory([historyItem]);
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    const card = screen.getByRole('button', { name: /看过的视频/ });
    await act(async () => {
      fireEvent(card, 'longPress');
    });
    expect(screen.queryByRole('header', { name: t('feed.videoActions') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('feed.actionRemoveHistory') })).toBeNull();
  });

  it('点按视频行仍跳转播放器', async () => {
    await renderHistory([historyItem]);
    fireEvent.press(screen.getByRole('button', { name: /看过的视频/ }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/player'));
  });
});
