import { render, screen, fireEvent, act, waitFor } from '@testing-library/react-native';
import { ok } from '@/src/core/foundation';
import type { HistoryItem, SentenceFavorite, WordEntry } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';

const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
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
    vocabulary: { list: jest.fn() },
    sentences: { list: jest.fn() },
    history: { list: jest.fn() },
  },
  useSetting: (key: string) => (key === 'dailyWordGoal' ? 10 : 5),
}));

import { learning } from '@/src/app/runtime/services';
import LearningHomeScreen from '@/src/app/screens/learning/LearningHomeScreen';

const repositories = learning as unknown as {
  vocabulary: { list: jest.Mock };
  sentences: { list: jest.Mock };
  history: { list: jest.Mock };
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const now = Date.now();

function todayWord(id: string): WordEntry {
  return {
    id,
    word: `word-${id}`,
    meaning: '释义',
    sentence: 'example sentence',
    videoId: 'vid-1',
    createdAt: now,
    mastery: 'new',
    reviewCount: 0,
    dueAt: now,
  } as WordEntry;
}

function todaySentence(id: string): SentenceFavorite {
  return {
    id,
    videoId: 'vid-1',
    videoTitle: '示例视频',
    videoAuthor: '频道',
    start: 0,
    end: 2,
    text: 'example sentence',
    savedAt: now,
  };
}

const historyItem: HistoryItem = {
  videoId: 'vid-1',
  title: '看过的视频',
  author: '频道 A',
  thumbnail: 'https://example.com/h.jpg',
  savedAt: now,
  lastWatchedAt: now,
  duration: 600,
  progress: 0.5,
  resumeAt: 300,
};

function mockData(words: WordEntry[], sentences: SentenceFavorite[], history: HistoryItem[]) {
  repositories.vocabulary.list.mockResolvedValue(ok(words));
  repositories.sentences.list.mockResolvedValue(ok(sentences));
  repositories.history.list.mockResolvedValue(ok(history));
}

async function renderLoaded() {
  mockData([todayWord('w1'), todayWord('w2')], [todaySentence('s1')], [historyItem]);
  await act(async () => {
    render(<LearningHomeScreen />);
  });
}

describe('LearningHomeScreen（W5-11a 学习首页）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏加载渲染骨架屏，不使用整页转圈', async () => {
    let resolveWords: (value: unknown) => void = () => {};
    repositories.vocabulary.list.mockReturnValue(
      new Promise((resolve) => {
        resolveWords = resolve;
      }),
    );
    repositories.sentences.list.mockResolvedValue(ok([]));
    repositories.history.list.mockResolvedValue(ok([]));

    await act(async () => {
      render(<LearningHomeScreen />);
    });
    expect(screen.getByTestId('learning-home-skeleton', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText(t('learning.goalCard'))).toBeNull();

    await act(async () => {
      resolveWords(ok([]));
    });
    await waitFor(() => {
      expect(screen.queryByTestId('learning-home-skeleton', { includeHiddenElements: true })).toBeNull();
    });
  });

  it('英雄卡显示圆环进度、24/700 剩余量文案与 44dp 学习计划入口', async () => {
    await renderLoaded();

    const bars = screen.getAllByRole('progressbar');
    expect(bars.some((node) => node.props.accessibilityValue?.now === 20)).toBe(true);
    expect(screen.getAllByText('20%').length).toBeGreaterThan(0);
    expect(screen.getByText('还差 8 个生词、4 条句子')).toBeTruthy();
    expect(screen.getByText(t('learning.goalProgress', {
      words: 2,
      wordGoal: 10,
      sentences: 1,
      sentenceGoal: 5,
    }))).toBeTruthy();

    const settingsButton = screen.getByLabelText(t('a11y.openStudyPlan'));
    fireEvent.press(settingsButton);
    expect(mockPush).toHaveBeenCalledWith('/settings/study-plan');
  });

  it('tile 行用 IconTile 呈现现有四个入口，不新增 AI Talk/跟读假入口', async () => {
    await renderLoaded();

    expect(screen.getByLabelText(t('learning.vocabulary'))).toBeTruthy();
    expect(screen.getByLabelText(t('learning.sentenceFavorites'))).toBeTruthy();
    expect(screen.getByLabelText(t('learning.myFavorites'))).toBeTruthy();
    expect(screen.getByLabelText(t('learning.stats'))).toBeTruthy();
    expect(screen.queryByText(/AI Talk/)).toBeNull();
    expect(screen.queryByText('跟读')).toBeNull();
    // 页面标题「学习」只出现一次：旧的重复分区标题已移除
    expect(screen.getAllByText(t('learning.title'))).toHaveLength(1);
  });
});
