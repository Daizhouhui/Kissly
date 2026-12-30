import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { DEFAULT_SETTINGS } from '@/src/core/settings';
import type { Subscription } from '@/src/core/library';
import { buildAppTheme } from '@/src/ui/theme/useTheme';

const mockSettings = { ...DEFAULT_SETTINGS };

jest.mock('@/src/app/runtime/services', () => ({
  useSetting: (key: string) => (mockSettings as Record<string, unknown>)[key],
}));

import { FeedChannelChips } from '@/src/app/screens/feed/FeedChannelChips';

const subscriptions: Subscription[] = [
  { channelId: 'ch-a', title: 'TED', addedAt: 1 },
  {
    channelId: 'ch-b',
    title: 'Learn English with TV Series',
    avatar: 'https://example.com/b.png',
    addedAt: 2,
  },
];

jest.setTimeout(20000);

describe('FeedChannelChips', () => {
  it('renders the all-chip, channel nicknames and the add button', async () => {
    await render(
      <FeedChannelChips
        subscriptions={subscriptions}
        selected={null}
        onSelect={() => {}}
        onAdd={() => {}}
      />,
    );
    expect(screen.getByText('全部频道')).toBeTruthy();
    expect(screen.getByText('TED')).toBeTruthy();
    expect(screen.getByText('Learn English with TV Series')).toBeTruthy();
    expect(screen.getByLabelText('搜索频道')).toBeTruthy();
  });

  it('pins the strip height with flexGrow 0 / flexShrink 0 so it can never grow into the feed (巨型竖条回归锁)', async () => {
    const view = await render(
      <FeedChannelChips
        subscriptions={subscriptions}
        selected={null}
        onSelect={() => {}}
        onAdd={() => {}}
      />,
    );
    const root = view.root;
    const scroll = [
      ...(root && (root.props.horizontal as unknown) === true ? [root] : []),
      ...(root?.queryAll((node) => node.props.horizontal === true) ?? []),
    ][0];
    expect(scroll).toBeTruthy();
    const style = StyleSheet.flatten(scroll.props.style);
    expect(style.flexGrow).toBe(0);
    expect(style.flexShrink).toBe(0);
  });

  it('renders a 56dp rounded-square add button', async () => {
    await render(
      <FeedChannelChips
        subscriptions={subscriptions}
        selected={null}
        onSelect={() => {}}
        onAdd={() => {}}
      />,
    );
    const add = screen.getByLabelText('搜索频道');
    const style = StyleSheet.flatten(add.props.style);
    expect(style.width).toBe(56);
    expect(style.height).toBe(56);
    expect(style.borderRadius).toBe(14);
  });

  it('selects a channel on tap and toggles back to all', async () => {
    function Harness() {
      const [selected, setSelected] = useState<string | null>(null);
      return (
        <FeedChannelChips
          subscriptions={subscriptions}
          selected={selected}
          onSelect={setSelected}
          onAdd={() => {}}
        />
      );
    }
    await render(<Harness />);
    expect(screen.getByLabelText('显示全部频道').props.accessibilityState?.selected).toBe(true);

    await fireEvent.press(screen.getByLabelText('筛选频道 TED'));
    expect(screen.getByLabelText('筛选频道 TED').props.accessibilityState?.selected).toBe(true);
    expect(screen.getByLabelText('显示全部频道').props.accessibilityState?.selected).toBe(false);

    await fireEvent.press(screen.getByLabelText('筛选频道 TED'));
    expect(screen.getByLabelText('显示全部频道').props.accessibilityState?.selected).toBe(true);
  });

  it('marks only the active channel as selected', async () => {
    await render(
      <FeedChannelChips
        subscriptions={subscriptions}
        selected="ch-b"
        onSelect={() => {}}
        onAdd={() => {}}
      />,
    );
    expect(screen.getByLabelText('筛选频道 TED').props.accessibilityState?.selected).toBe(false);
    expect(
      screen.getByLabelText('筛选频道 Learn English with TV Series').props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it('renders the all-channel chip and add button even with zero subscriptions', async () => {
    await render(
      <FeedChannelChips subscriptions={[]} selected={null} onSelect={() => {}} onAdd={() => {}} />,
    );
    expect(screen.getByText('全部频道')).toBeTruthy();
    expect(screen.getByLabelText('搜索频道')).toBeTruthy();
  });

  it('highlights the selected channel with a primary ring and primary nickname', async () => {
    const theme = buildAppTheme('light', 'blue', 'subtle');
    await render(
      <FeedChannelChips
        subscriptions={subscriptions}
        selected="ch-b"
        onSelect={() => {}}
        onAdd={() => {}}
      />,
    );
    const item = screen.getByLabelText('筛选频道 Learn English with TV Series');
    const ring = findChildByType(item, 'View');
    const nickname = findChildByType(item, 'Text');
    expect(ring).toBeTruthy();
    expect(nickname).toBeTruthy();
    expect(StyleSheet.flatten(ring?.props?.style as never).borderColor).toBe(theme.colors.primary);
    expect(StyleSheet.flatten(nickname?.props?.style as never).color).toBe(theme.colors.primary);
  });
});

function unwrap(node: unknown): unknown {
  if (!node || typeof node !== 'object') return node;
  const inner = node as { instance?: unknown };
  return inner.instance ?? node;
}

type TestHost = { type?: unknown; props?: Record<string, unknown>; children?: unknown };

function findChildByType(node: unknown, type: 'View' | 'Text'): TestHost | null {
  const walk = (current: unknown): TestHost | null => {
    const host = unwrap(current);
    if (!host || typeof host !== 'object') return null;
    const n = host as TestHost;
    const isMatch =
      String(n.type) === type &&
      (type === 'Text' || !('accessibilityLabel' in (n.props ?? {})));
    if (isMatch) return n;
    const kids = Array.isArray(n.children) ? n.children : [];
    for (const kid of kids) {
      const hit = walk(kid);
      if (hit) return hit;
    }
    return null;
  };
  return walk(unwrap(node));
}
