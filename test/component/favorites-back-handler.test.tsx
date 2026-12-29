import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void | (() => void)) => {
      useEffect(() => callback(), [callback]);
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
  },
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('expo-image', () => ({ Image: 'Image' }));

import { BackHandler, Platform } from 'react-native';
import { ok } from '@/src/core/foundation';
import type { FavoriteItem } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { learning } from '@/src/app/runtime/services';
import FavoritesScreen from '@/src/app/screens/learning/FavoritesScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const video: FavoriteItem = {
  videoId: 'vid-1',
  title: '收藏视频',
  author: '频道 A',
  savedAt: 1_700_000_000_000,
};

describe('FavoritesScreen 返回键优先级（管理态先退出，不直接退页）', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const lists = learning as unknown as {
      favorites: { list: jest.Mock };
      sentences: { list: jest.Mock };
    };
    lists.favorites.list.mockResolvedValue(ok([video]));
    lists.sentences.list.mockResolvedValue(ok([]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('管理态按物理返回键先退出管理态并消费事件', async () => {
    const remove = jest.fn();
    let captured: (() => boolean) | null = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      captured = handler as () => boolean;
      return { remove } as ReturnType<typeof BackHandler.addEventListener>;
    });
    await act(async () => {
      render(<FavoritesScreen />);
    });
    await waitFor(() => expect(screen.getByText('收藏视频')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.manageButton')));
    });
    expect(screen.getByText(t('favorites.selected', { count: 0 }))).toBeTruthy();
    expect(captured).toBeTruthy();
    let consumed = false;
    await act(async () => {
      consumed = captured?.() ?? false;
    });
    expect(consumed).toBe(true);
    expect(screen.queryByText(t('favorites.selected', { count: 0 }))).toBeNull();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});