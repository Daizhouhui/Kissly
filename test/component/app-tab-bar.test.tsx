import { render, fireEvent } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    Tabs: 'Tabs',
    router: { replace: jest.fn() },
    NativeTabs: 'NativeTabs',
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        callback();
      }, [callback]);
    },
  };
});

jest.mock('expo-router/native-tabs', () => ({
  NativeTabs: 'NativeTabs',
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

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { AppTabBar } from '@/src/app/nav/TabsLayout';

const t = (key: string) => translateApp('zh-CN', key as never);

const routes = [
  { key: 'index-route', name: 'index' },
  { key: 'podcast-route', name: 'podcast' },
  { key: 'learning-route', name: 'learning' },
  { key: 'me-route', name: 'me' },
];

async function renderBar(activeIndex = 0) {
  const navigateToTab = jest.fn();
  const utils = await render(
    <AppTabBar state={{ index: activeIndex, routes }} navigateToTab={navigateToTab} />,
  );
  return { navigateToTab, ...utils };
}

describe('AppTabBar（Android 自定义底栏）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('渲染 4 个 tab，活跃 tab 携带选中态', async () => {
    const { getByRole } = await renderBar(0);
    for (const key of ['tab.video', 'tab.podcast', 'tab.learning', 'tab.me'] as const) {
      expect(getByRole('tab', { name: t(key) })).toBeTruthy();
    }
    expect(getByRole('tab', { name: t('tab.video') })).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(getByRole('tab', { name: t('tab.podcast') })).toHaveProp('accessibilityState', {
      selected: false,
    });
  });

  it('点其他 tab 走 navigateToTab', async () => {
    const { navigateToTab, getByRole } = await renderBar(0);
    fireEvent.press(getByRole('tab', { name: t('tab.learning') }));
    expect(navigateToTab).toHaveBeenCalledWith('learning-route');
  });
});
