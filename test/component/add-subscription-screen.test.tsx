import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok, type Result } from '@/src/core/foundation';
import type { ChannelSearchResult } from '@/src/core/youtube';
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
  kv: { get: jest.fn(), set: jest.fn() },
  subscriptions: { list: jest.fn(), add: jest.fn() },
  useSetting: () => 'en',
}));

jest.mock('@/src/app/facades/youtubeFacade', () => ({
  searchChannels: jest.fn(),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

import { kv, subscriptions } from '@/src/app/runtime/services';
import { searchChannels } from '@/src/app/facades/youtubeFacade';
import AddSubscriptionScreen from '@/src/app/screens/subscriptions/AddSubscriptionScreen';

const services = {
  kv: kv as unknown as { get: jest.Mock; set: jest.Mock },
  subscriptions: subscriptions as unknown as { list: jest.Mock; add: jest.Mock },
  searchChannels: searchChannels as jest.Mock,
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const channel: ChannelSearchResult = {
  channelId: 'ch-ted',
  title: 'TED',
  handle: '@TED',
  subscriberCount: '120万',
  videoCount: '350',
  avatar: 'https://example.com/avatar.jpg',
  subscriberCountValue: 1_200_000,
};

const rowLabel = [
  t('a11y.openChannelButton', { title: 'TED' }),
  '@TED · 120万 · 350',
].join('，');
const addLabel = [t('a11y.addSubscriptionButton'), 'TED'].join('，');

const channel2: ChannelSearchResult = {
  ...channel,
  channelId: 'ch-ted-2',
  title: 'TED Two',
  handle: '@TED2',
};

async function renderScreen() {
  services.kv.get.mockResolvedValue(null);
  services.kv.set.mockResolvedValue(undefined);
  services.subscriptions.list.mockResolvedValue(ok([]) as Result<unknown[]>);
  services.searchChannels.mockResolvedValue([channel]);
  await act(async () => {
    render(<AddSubscriptionScreen />);
  });
}

async function renderWith(channels: ChannelSearchResult[], subscribed: ChannelSearchResult[] = []) {
  services.kv.get.mockResolvedValue(null);
  services.kv.set.mockResolvedValue(undefined);
  services.subscriptions.list.mockResolvedValue(ok(subscribed) as Result<unknown[]>);
  services.searchChannels.mockResolvedValue(channels);
  await act(async () => {
    render(<AddSubscriptionScreen />);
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
function styleOf(bar: { props?: { style?: Record<string, unknown> } }) {
  return StyleSheet.flatten(bar.props?.style ?? {}) as Record<string, unknown>;
}
function dividerRows(): TestNode[] {
  return walk(screen.root, []).filter((n) => {
    const style = styleOf(n as never);
    return 'borderBottomWidth' in style;
  });
}

describe('AddSubscriptionScreen（添加订阅页）a11y 回归', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('推荐行按钮标签合并频道标题、句柄、订阅数与视频数', async () => {
    await renderScreen();
    const row = await screen.findByLabelText(rowLabel);
    const label = row.props.accessibilityLabel as string;
    expect(label).toContain('@TED');
    expect(label).toContain('120万');
    expect(label).toContain('350');
  });

  it('添加按钮标签包含订阅动作与频道标题', async () => {
    await renderScreen();
    const addButton = await screen.findByLabelText(addLabel);
    expect(addButton).toBeTruthy();
  });

  it('首屏加载骨架为圆形头像行（48 圆头像 + 右侧按钮位），无矩形视频缩略位', async () => {
    services.kv.get.mockResolvedValue(null);
    services.kv.set.mockResolvedValue(undefined);
    services.subscriptions.list.mockResolvedValue(ok([]) as Result<unknown[]>);
    services.searchChannels.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<AddSubscriptionScreen />);
    });
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    const bars = hiddenBars();
    const avatar = bars.find((bar) => {
      const style = styleOf(bar as never);
      return style.width === 48 && style.height === 48 && style.borderRadius === 999;
    });
    expect(avatar).toBeTruthy();
    expect(
      bars.some((bar) => {
        const style = styleOf(bar as never);
        return style.width === 168 && style.height === 94;
      }),
    ).toBe(false);
  });

  it('末行不渲染底部分隔线，其余行保留 hairline 分隔线', async () => {
    await renderWith([channel, channel2]);
    const rows = dividerRows();
    expect(rows).toHaveLength(2);
    const widths = rows.map((row) => styleOf(row as never).borderBottomWidth as number);
    expect(widths[0]).toBeGreaterThan(0);
    expect(widths[1]).toBe(0);
  });

  it('已订阅频道显示「已订阅」徽章，徽章文案单行截断', async () => {
    await renderWith([channel], [channel]);
    const badge = await screen.findByText(t('addSub.subscribedBadge'));
    expect(badge.props.numberOfLines).toBe(1);
    expect(screen.queryByLabelText(addLabel)).toBeNull();
  });

  it('推荐为空时使用中立空态文案，不复用错误态 recommendFailed', async () => {
    await renderWith([]);
    expect(await screen.findByText(t('addSub.recommendEmpty'))).toBeTruthy();
    expect(screen.queryByText(t('addSub.recommendFailed'))).toBeNull();
  });
});
