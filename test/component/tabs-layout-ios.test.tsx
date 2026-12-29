import { render } from '@testing-library/react-native';

const pathnameState = { pathname: '/me' };
const mockReplace = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { replace: mockReplace },
    usePathname: () => pathnameState.pathname,
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        callback();
      }, [callback]);
    },
    Tabs: { Screen: 'TabsScreen' },
  };
});

type TriggerProps = {
  name: string;
  listeners?: Record<string, () => void>;
  children?: unknown;
};
const triggerProps: TriggerProps[] = [];

jest.mock('expo-router/native-tabs', () => {
  const Trigger = (props: TriggerProps) => {
    triggerProps.push(props);
    return null;
  };
  Trigger.Icon = 'Icon';
  Trigger.Label = 'Label';
  const NativeTabs = (props: { children?: unknown }) => props.children;
  NativeTabs.Trigger = Trigger;
  return { NativeTabs };
});

jest.mock('@/src/app/nav/tabScrollToTop', () => ({
  requestScrollToTop: jest.fn(),
}));

jest.mock('@/src/app/runtime/services', () => {
  const { DEFAULT_SETTINGS } = jest.requireActual('@/src/core/settings');
  return {
    useSetting: (key: keyof typeof DEFAULT_SETTINGS) => DEFAULT_SETTINGS[key],
    useSettingsHydrated: () => true,
  };
});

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

import { Platform } from 'react-native';
import { TabsLayout } from '@/src/app/nav/TabsLayout';
import { requestScrollToTop } from '@/src/app/nav/tabScrollToTop';

describe('TabsLayout（iOS 原生底栏双击回顶，D-12）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    triggerProps.length = 0;
    pathnameState.pathname = '/me';
  });

  it('活跃 tab 再次按下时经现有事件机制回顶', async () => {
    await render(<TabsLayout />);
    expect(Platform.OS).toBe('ios');
    const me = triggerProps.find((trigger) => trigger.name === 'me');
    expect(me?.listeners?.tabPress).toBeTruthy();
    me?.listeners?.tabPress();
    expect(requestScrollToTop).toHaveBeenCalledWith('me');
  });

  it('非活跃 tab 按下不触发回顶', async () => {
    await render(<TabsLayout />);
    const index = triggerProps.find((trigger) => trigger.name === 'index');
    index?.listeners?.tabPress();
    expect(requestScrollToTop).not.toHaveBeenCalled();
  });

  it('切换到 podcast 为活跃 tab 时回顶 podcast', async () => {
    pathnameState.pathname = '/podcast';
    await render(<TabsLayout />);
    const podcast = triggerProps.find((trigger) => trigger.name === 'podcast');
    podcast?.listeners?.tabPress();
    expect(requestScrollToTop).toHaveBeenCalledWith('podcast');
  });
});
