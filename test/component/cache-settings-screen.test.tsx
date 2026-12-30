import { act, render, screen } from '@testing-library/react-native';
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
  const { translateApp: translate } = jest.requireActual('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translate('zh-CN', key as never, vars as never),
    }),
  };
});

jest.mock('@/src/app/runtime/services', () => ({
  getCacheStats: jest.fn(),
  clearAllCache: jest.fn(),
  clearCacheCategory: jest.fn(),
}));

jest.mock('expo-image', () => ({
  Image: { clearMemoryCache: jest.fn(), clearDiskCache: jest.fn() },
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn() },
}));

import { getCacheStats } from '@/src/app/runtime/services';
import CacheSettingsScreen from '@/src/app/screens/settings/CacheSettingsScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const emptyStats = {
  totalBytes: 0,
  cachedCueLines: 0,
  estimatedSavedCalls: 0,
  categories: [],
};

async function renderScreen() {
  await act(async () => {
    render(<CacheSettingsScreen />);
  });
}

describe('CacheSettingsScreen（缓存设置页）骨架接入', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏加载显示总览卡 + 行卡骨架，不先露缓存统计假文本', async () => {
    (getCacheStats as jest.Mock).mockImplementation(() => new Promise(() => {}));

    await renderScreen();

    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
    expect(screen.queryByText(t('settings.cacheTotal'))).toBeNull();
  });

  it('数据返回后渲染缓存设置标题与总览卡，不崩溃', async () => {
    (getCacheStats as jest.Mock).mockResolvedValue(emptyStats);

    await renderScreen();

    expect(screen.getByText(t('settings.cacheTitle'))).toBeTruthy();
    expect(screen.getByText(t('settings.cacheTotal'))).toBeTruthy();
  });
});
