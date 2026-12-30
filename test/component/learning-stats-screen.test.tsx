import { act, render, screen } from '@testing-library/react-native';
import { ok } from '@/src/core/foundation';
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
  learning: {
    history: { list: jest.fn() },
    vocabulary: { list: jest.fn() },
    sentences: { list: jest.fn() },
  },
  useSetting: () => 0,
}));

import { learning } from '@/src/app/runtime/services';
import LearningStatsScreen from '@/src/app/screens/learning/LearningStatsScreen';

const repos = learning as unknown as {
  history: { list: jest.Mock };
  vocabulary: { list: jest.Mock };
  sentences: { list: jest.Mock };
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

async function renderScreen() {
  await act(async () => {
    render(<LearningStatsScreen />);
  });
}

describe('LearningStatsScreen（学习统计页）骨架接入', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏加载显示卡组骨架（圆环卡 + 2×2 统计卡组），不先露统计假文本', async () => {
    repos.history.list.mockImplementation(() => new Promise(() => {}));
    repos.vocabulary.list.mockImplementation(() => new Promise(() => {}));
    repos.sentences.list.mockImplementation(() => new Promise(() => {}));

    await renderScreen();

    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
    expect(screen.queryByText(t('stats.streakHint'))).toBeNull();
  });

  it('数据返回后渲染统计页标题与统计卡组，不崩溃', async () => {
    repos.history.list.mockResolvedValue(ok([]));
    repos.vocabulary.list.mockResolvedValue(ok([]));
    repos.sentences.list.mockResolvedValue(ok([]));

    await renderScreen();

    expect(screen.getByText(t('stats.title'))).toBeTruthy();
  });
});
