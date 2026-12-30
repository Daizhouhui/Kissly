import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok } from '@/src/core/foundation';
import { buildAppTheme } from '@/src/ui/theme/useTheme';
import type {
  HistoryItem,
  SentenceFavorite,
  VocabularyMastery,
  WordEntry,
} from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
    history: { list: jest.fn(), remove: jest.fn() },
  },
}));

jest.mock('@/src/app/files/shareVideo', () => ({
  shareVideoLink: jest.fn(async () => true),
  copyVideoLink: jest.fn(async () => true),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

import { learning } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import LearningHomeScreen from '@/src/app/screens/learning/LearningHomeScreen';

const repositories = learning as unknown as {
  vocabulary: { list: jest.Mock };
  sentences: { list: jest.Mock };
  history: { list: jest.Mock; remove: jest.Mock };
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

type TestNode = { props?: Record<string, unknown>; children?: TestNode[]; instance?: TestNode };

function walk(node: unknown, out: TestNode[]): TestNode[] {
  if (!node || typeof node !== 'object') return out;
  const current = (node as TestNode).instance ?? (node as TestNode);
  if (current.props) out.push(current);
  (current.children ?? []).forEach((child) => walk(child, out));
  return out;
}

function hiddenBars(): TestNode[] {
  return walk(screen.root, []).filter((n) => n.props?.accessibilityElementsHidden === true);
}

function barSize(node: TestNode): { width?: number; height?: number } {
  const style = StyleSheet.flatten((node.props?.style ?? {}) as never) as Record<string, number>;
  return { width: style.width, height: style.height };
}

const lightTheme = buildAppTheme('light', 'blue', 'subtle');

const now = Date.now();
const DAY_MS = 24 * 60 * 60 * 1000;

function word(id: string, mastery: VocabularyMastery, dueAt: number): WordEntry {
  return {
    id,
    word: `word-${id}`,
    meaning: '释义',
    sentence: 'example sentence',
    videoId: 'vid-1',
    createdAt: now,
    mastery,
    reviewCount: 1,
    dueAt,
    updatedAt: now,
  } as WordEntry;
}

const sentence: SentenceFavorite = {
  id: 's1',
  videoId: 'vid-1',
  videoTitle: '示例视频',
  videoAuthor: '频道',
  start: 0,
  end: 2,
  text: 'example sentence',
  savedAt: now,
};

const historyItem: HistoryItem = {
  videoId: 'vid-1',
  title: '看过的视频',
  author: '频道 A',
  thumbnail: 'https://example.com/h.jpg',
  savedAt: now - 60_000,
  lastWatchedAt: now,
  duration: 600,
  progress: 0.5,
  resumeAt: 300,
};

const historyItem2: HistoryItem = {
  videoId: 'vid-2',
  title: '第二条历史记录',
  author: '频道 B',
  thumbnail: 'https://example.com/h2.jpg',
  savedAt: now - 120_000,
  lastWatchedAt: now - 60_000,
  duration: 420,
  progress: 0.25,
  resumeAt: 100,
};

function mockData(words: WordEntry[], sentences: SentenceFavorite[], history: HistoryItem[]) {
  repositories.vocabulary.list.mockResolvedValue(ok(words));
  repositories.sentences.list.mockResolvedValue(ok(sentences));
  repositories.history.list.mockResolvedValue(ok(history));
}

async function renderLoaded(
  words: WordEntry[],
  sentences: SentenceFavorite[],
  history: HistoryItem[],
) {
  mockData(words, sentences, history);
  await render(<LearningHomeScreen />);
}

describe('LearningHomeScreen（W5-11b SRS 今日学习卡）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏加载渲染骨架屏，不使用整页转圈', async () => {
    repositories.vocabulary.list.mockImplementation(() => new Promise(() => {}));
    repositories.sentences.list.mockImplementation(() => new Promise(() => {}));
    repositories.history.list.mockImplementation(() => new Promise(() => {}));

    await render(<LearningHomeScreen />);
    expect(
      screen.getByTestId('learning-home-skeleton', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByTestId('learning-home-header')).toBeTruthy();
    expect(screen.queryByText(t('learning.queueTitle'))).toBeNull();
    expect(screen.queryByText(t('common.loading'))).toBeNull();
  });

  it('四个链接行骨架各带 56×56 图标块占位 + 右侧文本条', async () => {
    repositories.vocabulary.list.mockImplementation(() => new Promise(() => {}));
    repositories.sentences.list.mockImplementation(() => new Promise(() => {}));
    repositories.history.list.mockImplementation(() => new Promise(() => {}));

    await render(<LearningHomeScreen />);
    const iconBlocks = hiddenBars().filter((bar) => {
      const { width, height } = barSize(bar);
      return width === 56 && height === 56;
    });
    expect(iconBlocks).toHaveLength(4);
  });

  it('due>0 时展示真实 SRS 计数、开始复习 CTA 与 7 天活动条', async () => {
    await renderLoaded(
      [
        word('w-due', 'new', now - 60_000),
        word('w-learning', 'learning', now + DAY_MS),
        word('w-known', 'known', now + 2 * DAY_MS),
      ],
      [sentence],
      [historyItem],
    );

    expect(screen.getByText(t('learning.queueTitle'))).toBeTruthy();
    expect(screen.getByText('待复习 1 个词')).toBeTruthy();
    expect(screen.getByLabelText(`${t('vocabulary.summaryDue')} 1`)).toBeTruthy();
    expect(screen.getByLabelText(`${t('vocabulary.summaryLearning')} 1`)).toBeTruthy();
    expect(screen.getByLabelText(`${t('vocabulary.summaryKnown')} 1`)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(t('vocabulary.startReview')));
    expect(mockPush).toHaveBeenCalledWith('/vocabulary');

    await fireEvent.press(screen.getByLabelText(t('a11y.openStudyPlan')));
    expect(mockPush).toHaveBeenCalledWith('/settings/study-plan');

    // 7 天活动条 + 连续天数（来自 computeLearningStats 真实数据）
    expect(screen.getByText('连续 1 天')).toBeTruthy();
    // 周活跃色块是纯展示元素：整体隐藏于无障碍树，不产生可聚焦/可播报的独立标签
    const hiddenPills = walk(screen.root, []).filter((n) => {
      const style = StyleSheet.flatten((n.props?.style ?? {}) as never) as Record<string, number>;
      return (
        n.props?.accessibilityElementsHidden === true &&
        n.props?.importantForAccessibility === 'no-hide-descendants' &&
        style.minHeight === 54
      );
    });
    expect(hiddenPills).toHaveLength(7);
    expect(screen.queryAllByLabelText(/学习 \d+ 项/)).toHaveLength(0);

    // 旧「今日目标」UI 与文案不再出现
    expect(screen.queryByText('今日目标')).toBeNull();
    expect(screen.queryByText(t('learning.goalCard'))).toBeNull();
    expect(screen.queryByText(t('learning.studyPlanLink'))).toBeNull();
    expect(screen.queryByText(/还差/)).toBeNull();
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0);
    expect(screen.queryByText(/每日目标/)).toBeNull();
  });

  it('due=0 时展示今日复习已完成空态，不出现开始复习按钮', async () => {
    await renderLoaded(
      [word('w-learning', 'learning', now + DAY_MS), word('w-known', 'known', now + 2 * DAY_MS)],
      [],
      [],
    );

    expect(screen.getByText('今日复习已完成')).toBeTruthy();
    expect(screen.getByText(t('vocabulary.noDue'))).toBeTruthy();
    // 两处空态走共享 EmptyState（图标 + 中性标题），不再是裸 Text
    expect(screen.getByText(t('learning.noLastWatched'))).toBeTruthy();
    expect(screen.getByText(t('learning.historyEmpty'))).toBeTruthy();
    expect(screen.queryByText(t('vocabulary.startReview'))).toBeNull();
    expect(screen.getByLabelText(`${t('vocabulary.summaryDue')} 0`)).toBeTruthy();
    expect(screen.getByLabelText(`${t('vocabulary.summaryLearning')} 1`)).toBeTruthy();
    expect(screen.getByLabelText(`${t('vocabulary.summaryKnown')} 1`)).toBeTruthy();
    expect(screen.queryByText(t('learning.goalCard'))).toBeNull();
    expect(screen.queryByText(/还差/)).toBeNull();
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0);
  });

  it('保留四个入口 tile、最近观看卡与 44dp 学习计划圆钮，不新增 AI Talk/跟读假入口', async () => {
    await renderLoaded([word('w-learning', 'learning', now + DAY_MS)], [], [historyItem]);

    // W7-15：入口 tile 标签在标题后拼接了副标题；继续观看卡在标题/进度后拼接作者与时间，
    // 断言改为按标题子串匹配，保留原「四个入口 + 最近观看卡」的意图。
    expect(screen.getByLabelText(new RegExp(escapeRegex(t('learning.vocabulary'))))).toBeTruthy();
    expect(
      screen.getByLabelText(new RegExp(escapeRegex(t('learning.sentenceFavorites')))),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(new RegExp(escapeRegex(t('learning.myFavorites')))),
    ).toBeTruthy();
    expect(screen.getByLabelText(new RegExp(escapeRegex(t('learning.stats'))))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.openStudyPlan'))).toBeTruthy();
    const expectedContinue = t('a11y.continueWatchingCard', {
      title: historyItem.title,
      percent: 50,
    });
    expect(
      screen.getByLabelText(new RegExp(escapeRegex(expectedContinue))),
    ).toBeTruthy();
    expect(screen.queryByText(/AI Talk/)).toBeNull();
    expect(screen.queryByText('跟读')).toBeNull();
    // 页面标题「学习」只出现一次：不保留重复的旧分区标题
    expect(screen.getAllByText(t('learning.title'))).toHaveLength(1);
  });

  it('标题行作为 ScrollView 首行吸顶：不透明底色、安全区顶部留白，ScrollView 声明 stickyHeaderIndices', async () => {
    await renderLoaded([word('w-learning', 'learning', now + DAY_MS)], [], [historyItem]);

    const scroll = screen.getByTestId('learning-home-scroll');
    expect(scroll.props.stickyHeaderIndices).toEqual([0]);

    const header = screen.getByTestId('learning-home-header');
    const headerStyle = StyleSheet.flatten(header.props.style);
    expect(headerStyle.backgroundColor).toBe(lightTheme.colors.background);
    expect(headerStyle.borderBottomColor).toBeTruthy();
    expect(headerStyle.paddingTop).toBeGreaterThanOrEqual(8);

    // 标题文字仍只渲染一次，标题行位于滚动内容首行
    expect(screen.getAllByText(t('learning.title'))).toHaveLength(1);
  });
});

describe('LearningHomeScreen 最近观看/历史行长按面板（W8-05-4）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('长按最近观看卡弹出面板，单行删除历史后卡片与对应历史行消失', async () => {
    repositories.history.remove.mockResolvedValue(ok([] as HistoryItem[]));
    await renderLoaded([], [], [historyItem, historyItem2]);
    const card = screen.getByLabelText(
      new RegExp(escapeRegex(t('a11y.continueWatchingCard', { title: historyItem.title, percent: 50 }))),
    );
    await act(async () => {
      fireEvent(card, 'longPress');
    });
    expect(screen.getByRole('header', { name: historyItem.title })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionRemoveHistory') })).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: t('feed.actionRemoveHistory') }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(repositories.history.remove).toHaveBeenCalledWith(['vid-1']);
    expect(toast.success).toHaveBeenCalledWith(t('common.deleted'));
    expect(screen.queryByText(historyItem.title)).toBeNull();
  });

  it('长按最近历史行弹出面板，删除该历史行，保留其余条目', async () => {
    repositories.history.remove.mockResolvedValue(ok([] as HistoryItem[]));
    await renderLoaded([], [], [historyItem, historyItem2]);
    const row = screen.getByLabelText(
      new RegExp(escapeRegex(t('a11y.historyRow', { title: historyItem2.title, percent: 25 }))),
    );
    await act(async () => {
      fireEvent(row, 'longPress');
    });
    expect(screen.getByRole('header', { name: historyItem2.title })).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: t('feed.actionRemoveHistory') }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(repositories.history.remove).toHaveBeenCalledWith(['vid-2']);
    expect(screen.queryByText(historyItem2.title)).toBeNull();
    expect(screen.getAllByText(historyItem.title).length).toBeGreaterThan(0);
  });

  it('最近观看卡与历史行均暴露 longPress 无障碍动作', async () => {
    await renderLoaded([], [], [historyItem, historyItem2]);
    const card = screen.getByLabelText(
      new RegExp(escapeRegex(t('a11y.continueWatchingCard', { title: historyItem.title, percent: 50 }))),
    );
    const row = screen.getByLabelText(
      new RegExp(escapeRegex(t('a11y.historyRow', { title: historyItem2.title, percent: 25 }))),
    );
    for (const node of [card, row]) {
      const actions = node.props.accessibilityActions as Array<{ name: string }>;
      expect(actions).toHaveLength(1);
      expect(actions[0].name).toBe('longPress');
    }
  });

  it('点按最近观看卡仍跳转播放器', async () => {
    await renderLoaded([], [], [historyItem]);
    fireEvent.press(
      screen.getByLabelText(
        new RegExp(escapeRegex(t('a11y.continueWatchingCard', { title: historyItem.title, percent: 50 }))),
      ),
    );
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/player'));
  });
});