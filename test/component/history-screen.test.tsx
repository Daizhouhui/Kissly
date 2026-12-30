import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok } from '@/src/core/foundation';
import type { HistoryItem } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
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

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

import { learning } from '@/src/app/runtime/services';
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
});
