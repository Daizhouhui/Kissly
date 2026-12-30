import { render, screen, fireEvent, act, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ok } from '@/src/core/foundation';
import type { WordEntry } from '@/src/core/learning';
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
  learning: {
    vocabulary: {
      list: jest.fn(),
      listBooks: jest.fn(),
      update: jest.fn(),
      addBook: jest.fn(),
      remove: jest.fn(),
      review: jest.fn(),
    },
  },
  settingsStore: { getSnapshot: () => ({ settings: {} }) },
  speech: { speak: jest.fn() },
}));

jest.mock('@/src/app/files/fileTransfer', () => ({
  shareTextFile: jest.fn(),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}));

import { learning } from '@/src/app/runtime/services';
import VocabularyScreen from '@/src/app/screens/learning/VocabularyScreen';

const vocabulary = learning as unknown as {
  vocabulary: {
    list: jest.Mock;
    listBooks: jest.Mock;
    update: jest.Mock;
    addBook: jest.Mock;
    remove: jest.Mock;
    review: jest.Mock;
  };
};

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const now = Date.now();
const base: Omit<WordEntry, 'id' | 'word' | 'mastery' | 'dueAt'> = {
  meaning: '释义',
  sentence: 'Example sentence.',
  videoId: 'vid-1',
  createdAt: now - 10_000,
  reviewCount: 0,
};

const newWord: WordEntry = {
  ...base,
  id: 'w-new',
  word: 'alpha',
  mastery: 'new',
  dueAt: now + 86_400_000,
};
const dueWord: WordEntry = {
  ...base,
  id: 'w-due',
  word: 'bravo',
  mastery: 'new',
  dueAt: now - 1_000,
};
const learningWord: WordEntry = {
  ...base,
  id: 'w-learning',
  word: 'charlie',
  mastery: 'learning',
  dueAt: now + 86_400_000,
};
const knownWord: WordEntry = {
  ...base,
  id: 'w-known',
  word: 'delta',
  mastery: 'known',
  dueAt: now + 86_400_000,
};
const reviewingWord: WordEntry = {
  ...base,
  id: 'w-reviewing',
  word: 'echo',
  mastery: 'reviewing',
  dueAt: now + 86_400_000,
};
const familiarWord: WordEntry = {
  ...base,
  id: 'w-familiar',
  word: 'foxtrot',
  mastery: 'familiar',
  dueAt: now + 86_400_000,
};

async function renderVocabulary(words: WordEntry[]) {
  vocabulary.vocabulary.list.mockResolvedValue(ok(words));
  await act(async () => {
    render(<VocabularyScreen />);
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
function styleOf(bar: { props: { style: Record<string, unknown> } }) {
  return StyleSheet.flatten(bar.props.style) as Record<string, unknown>;
}

describe('VocabularyScreen（W5-12a 生词本界面/布局对齐）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    vocabulary.vocabulary.listBooks.mockResolvedValue(ok([]));
  });

  it('首屏加载骨架为纯文本卡（无视频缩略位），并保留汇总卡/搜索框/Tab 占位', async () => {
    vocabulary.vocabulary.list.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<VocabularyScreen />);
    });
    expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
    const bars = hiddenBars();
    expect(bars.length).toBeGreaterThan(0);
    expect(
      bars.some((bar) => {
        const style = styleOf(bar as never);
        return style.width === 168 && style.height === 94;
      }),
    ).toBe(false);
  });

  it('使用下划线 tab 展示四态过滤，并在工具行显示当前词数', async () => {
    await renderVocabulary([newWord, dueWord, learningWord, knownWord]);
    expect(screen.getByText(t('vocabulary.title'))).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('vocabulary.filterAll') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('vocabulary.filterDue') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('vocabulary.filterLearning') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('vocabulary.filterReviewing') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('vocabulary.filterFamiliar') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('vocabulary.filterKnown') })).toBeTruthy();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 4 }))).toBeTruthy();
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.getByText('bravo')).toBeTruthy();
    expect(screen.getByText('charlie')).toBeTruthy();
    expect(screen.getByText('delta')).toBeTruthy();
  });

  it('切换到「学习中」仅保留 mastery=learning 的词并同步计数', async () => {
    await renderVocabulary([newWord, dueWord, learningWord, knownWord]);
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('vocabulary.filterLearning') }));
    });
    expect(screen.getByText('charlie')).toBeTruthy();
    expect(screen.queryByText('alpha')).toBeNull();
    expect(screen.queryByText('bravo')).toBeNull();
    expect(screen.queryByText('delta')).toBeNull();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 1 }))).toBeTruthy();
  });

  it('保留「待复习」按到期时间、「已掌握」按 mastery 的既有过滤语义', async () => {
    await renderVocabulary([newWord, dueWord, learningWord, knownWord]);
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('vocabulary.filterDue') }));
    });
    expect(screen.getByText('bravo')).toBeTruthy();
    expect(screen.queryByText('alpha')).toBeNull();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 1 }))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('vocabulary.filterKnown') }));
    });
    expect(screen.getByText('delta')).toBeTruthy();
    expect(screen.queryByText('bravo')).toBeNull();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 1 }))).toBeTruthy();
  });

  it('空态仍显示 tab 与 0 词工具行，并显示空态说明', async () => {
    await renderVocabulary([]);
    expect(screen.getByRole('tab', { name: t('vocabulary.filterAll') })).toBeTruthy();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 0 }))).toBeTruthy();
    expect(screen.getByText(t('vocabulary.emptyTitle'))).toBeTruthy();
    expect(screen.getByText(t('vocabulary.emptyBody'))).toBeTruthy();
  });

  it('新建生词本 Modal：面板隔离背景并挂 header 标题（W7-15）', async () => {
    await renderVocabulary([]);
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('vocabulary.bookNew')));
    });
    const header = screen.getByRole('header', { name: t('vocabulary.bookNewTitle') });
    expect(header.parent?.props.accessibilityViewIsModal).toBe(true);
    // 默认未开启减弱动效：Modal 以 fade 进场；reduced motion 下由 hook 切到 none
    const modal = walk(screen.root, []).find((n) => typeof n.props?.animationType === 'string');
    expect(modal).toBeTruthy();
    expect(modal?.props.animationType).toBe('fade');
  });

  it('词元信息行单行截断（numberOfLines=1），不挤压右侧操作区', async () => {
    await renderVocabulary([newWord, dueWord]);
    const metaNodes = walk(screen.root, []).filter((n) => {
      const text = String(n.props?.children ?? '');
      return text.includes(t('vocabulary.reviewCount', { count: 0 }));
    });
    expect(metaNodes.length).toBeGreaterThan(0);
    for (const node of metaNodes) expect(node.props.numberOfLines).toBe(1);
  });

  it('筛选后无匹配时展示无结果空态并可清除筛选', async () => {
    await renderVocabulary([learningWord]);
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('vocabulary.filterKnown') }));
    });
    expect(screen.getByText(t('vocabulary.noMatchTitle'))).toBeTruthy();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 0 }))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText(t('common.clear')));
    });
    expect(screen.getByText('charlie')).toBeTruthy();
    expect(screen.getByText(t('vocabulary.listTitle', { count: 1 }))).toBeTruthy();
  });

  it('选中词书后仅显示归属该词书的生词', async () => {
    const inBook: WordEntry = { ...newWord, bookId: 'b1' };
    vocabulary.vocabulary.listBooks.mockResolvedValue(
      ok([{ id: 'b1', name: 'Phrases', createdAt: 1, updatedAt: 1, sortOrder: 0 }]),
    );
    await renderVocabulary([inBook, dueWord]);
    await waitFor(() => expect(screen.getByLabelText('Phrases')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Phrases'));
    });
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.queryByText('bravo')).toBeNull();
  });

  it('从词书单把生词移到默认词书', async () => {
    const inBook: WordEntry = { ...newWord, bookId: 'b1' };
    vocabulary.vocabulary.listBooks.mockResolvedValue(
      ok([{ id: 'b1', name: 'Phrases', createdAt: 1, updatedAt: 1, sortOrder: 0 }]),
    );
    vocabulary.vocabulary.update.mockResolvedValue(ok([inBook]));
    await renderVocabulary([inBook]);
    await waitFor(() =>
      expect(
        screen.getByLabelText(t('vocabulary.bookMoveLabel', { word: 'alpha' })),
      ).toBeTruthy(),
    );
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('vocabulary.bookMoveLabel', { word: 'alpha' })));
    });
    await act(async () => {
      fireEvent.press(screen.getByText(t('vocabulary.bookDefault')));
    });
    expect(vocabulary.vocabulary.update).toHaveBeenCalledWith('w-new', { bookId: undefined });
  });

  it('切换到「复习中」「熟练」仅保留对应 mastery 的词', async () => {
    await renderVocabulary([learningWord, reviewingWord, familiarWord, knownWord]);
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('vocabulary.filterReviewing') }));
    });
    expect(screen.getByText('echo')).toBeTruthy();
    expect(screen.queryByText('foxtrot')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('vocabulary.filterFamiliar') }));
    });
    expect(screen.getByText('foxtrot')).toBeTruthy();
    expect(screen.queryByText('echo')).toBeNull();
  });

  it('新态徽章显示对应掌握度文案', async () => {
    await renderVocabulary([reviewingWord, familiarWord]);
    expect(screen.getAllByText(t('vocabulary.masteryReviewing')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(t('vocabulary.masteryFamiliar')).length).toBeGreaterThan(0);
  });

  it('通过掌握度弹层把词条改为熟练并调用 update', async () => {
    vocabulary.vocabulary.update.mockResolvedValue(ok([reviewingWord]));
    await renderVocabulary([reviewingWord]);
    await waitFor(() =>
      expect(
        screen.getByLabelText(t('vocabulary.masteryChangeLabel', { word: 'echo' })),
      ).toBeTruthy(),
    );
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('vocabulary.masteryChangeLabel', { word: 'echo' })));
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('radio', { name: t('vocabulary.masteryFamiliar') }));
    });
    expect(vocabulary.vocabulary.update).toHaveBeenCalledWith('w-reviewing', {
      mastery: 'familiar',
    });
  });
});