import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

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

jest.mock('@/src/app/a11y/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

import { FeedTopBar } from '@/src/app/screens/feed/FeedTopBar';

jest.setTimeout(20000);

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

function findAll(node: unknown, pred: (n: HostNode) => boolean): HostNode[] {
  const hits: HostNode[] = [];
  const walk = (current: unknown) => {
    const host = unwrap(current);
    if (!host) return;
    if (pred(host)) hits.push(host);
    const kids = Array.isArray(host.children) ? host.children : [];
    kids.forEach((kid) => walk(kid));
  };
  walk(node);
  return hits;
}

function getByTestIdRaw(testID: string): HostNode {
  const hits = findAll(screen.root, (n) => n.props?.testID === testID);
  return hits[0];
}

function styleOpacity(node: HostNode): number | undefined {
  const style = StyleSheet.flatten(node.props?.style as never);
  return style.opacity as number | undefined;
}

async function renderTopBar(collapsed: boolean) {
  const collapse = { value: collapsed ? 1 : 0 } as unknown as SharedValue<number>;
  await act(async () => {
    render(
      <FeedTopBar
        collapse={collapse}
        collapsed={collapsed}
        onOpenFavorites={jest.fn()}
        onOpenHistory={jest.fn()}
        onOpenSearch={jest.fn()}
      />,
    );
    await Promise.resolve();
  });
}

describe('FeedTopBar 减弱动效（A10）', () => {
  it('减弱动效时折叠态直接显隐，不残留 opacity 插值（紧凑层 1、展开层 0）', async () => {
    await renderTopBar(true);
    expect(styleOpacity(getByTestIdRaw('feed-topbar-expanded'))).toBe(0);
    expect(styleOpacity(getByTestIdRaw('feed-topbar-compact'))).toBe(1);
  });

  it('减弱动效时展开态直接显隐（展开层 1、紧凑层 0）', async () => {
    await renderTopBar(false);
    expect(styleOpacity(getByTestIdRaw('feed-topbar-expanded'))).toBe(1);
    expect(styleOpacity(getByTestIdRaw('feed-topbar-compact'))).toBe(0);
  });
});
