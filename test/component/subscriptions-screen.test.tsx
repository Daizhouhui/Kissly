import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok, type Result } from '@/src/core/foundation';
import type { Subscription } from '@/src/core/library';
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
  subscriptions: {
    list: jest.fn(),
    removeMany: jest.fn(),
    reorder: jest.fn(),
    addMany: jest.fn(),
  },
}));

jest.mock('@/src/app/files/fileTransfer', () => ({
  pickTextFile: jest.fn(),
  shareTextFile: jest.fn(),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

import { subscriptions } from '@/src/app/runtime/services';
import SubscriptionsScreen from '@/src/app/screens/subscriptions/SubscriptionsScreen';

const subs = subscriptions as unknown as {
  list: jest.Mock;
  removeMany: jest.Mock;
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const subscription: Subscription = {
  channelId: 'ch-ted',
  title: 'TED',
  handle: '@TED',
  subscriberCount: '120万',
  videoCount: '350',
  avatar: 'https://example.com/avatar.jpg',
  addedAt: 1_700_000_000_000,
};

const rowLabel = [
  t('a11y.openChannelButton', { title: 'TED' }),
  '@TED · 120万 · 350',
].join('，');

type TestNode = { props?: Record<string, unknown>; children?: TestNode[]; instance?: TestNode };
function walk(node: unknown, out: TestNode[]): TestNode[] {
  if (!node || typeof node !== 'object') return out;
  const current = (node as TestNode).props
    ? (node as TestNode)
    : ((node as TestNode).instance ?? (node as TestNode));
  if (current.props) out.push(current);
  (current.children ?? []).forEach((child: TestNode) => walk(child, out));
  return out;
}
function dividerRows(): TestNode[] {
  return walk(screen.root, []).filter((n) => {
    const style = StyleSheet.flatten((n.props?.style ?? {}) as never) as Record<string, unknown>;
    return 'borderBottomWidth' in style;
  });
}

async function renderScreen(items: Subscription[]) {
  subs.list.mockResolvedValue(ok(items) as Result<Subscription[]>);
  await act(async () => {
    render(<SubscriptionsScreen />);
  });
}

describe('SubscriptionsScreen（订阅管理页）a11y 回归', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏加载显示圆形头像行骨架，不出现频道行假文本或空态', async () => {
    subs.list.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<SubscriptionsScreen />);
    });

    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
    expect(screen.queryByLabelText(rowLabel)).toBeNull();
    expect(screen.queryByText(t('subscriptions.emptyTitle'))).toBeNull();
  });

  it('行按钮标签合并频道标题、句柄、订阅数与视频数', async () => {
    await renderScreen([subscription]);
    const row = screen.getByLabelText(rowLabel);
    const label = row.props.accessibilityLabel as string;
    expect(label).toContain('@TED');
    expect(label).toContain('120万');
    expect(label).toContain('350');
  });

  it('批量管理模式下提供复选框，初始未选中，勾选后状态为已选', async () => {
    await renderScreen([subscription]);
    await fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    const checkbox = screen.getByRole('checkbox', {
      name: t('a11y.selectItem', { label: 'TED' }),
    });
    expect(checkbox.props.accessibilityState.checked).toBe(false);
    await fireEvent.press(checkbox);
    expect(
      screen.getByRole('checkbox', { name: t('a11y.selectItem', { label: 'TED' }) })
        .props.accessibilityState.checked,
    ).toBe(true);
  });

  it('末行不渲染底部分隔线，其余行保留 hairline 分隔线', async () => {
    const second: Subscription = {
      ...subscription,
      channelId: 'ch-ted-2',
      title: 'TED Two',
      handle: '@TED2',
    };
    await renderScreen([subscription, second]);
    const rows = dividerRows();
    expect(rows).toHaveLength(2);
    const widths = rows.map((row) => {
      const style = StyleSheet.flatten((row.props?.style ?? {}) as never) as Record<string, number>;
      return style.borderBottomWidth;
    });
    expect(widths[0]).toBeGreaterThan(0);
    expect(widths[1]).toBe(0);
  });
});
