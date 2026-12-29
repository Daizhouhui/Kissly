import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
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

jest.mock('@/src/app/files/fileTransfer', () => ({ shareTextFile: jest.fn() }));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}));

import { BackHandler, Platform } from 'react-native';
import { AppError, err, ok } from '@/src/core/foundation';
import type { WordEntry } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { learning } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import VocabularyScreen from '@/src/app/screens/learning/VocabularyScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const dueWord: WordEntry = {
  id: 'w-due',
  word: 'bravo',
  meaning: '释义',
  sentence: 'Example sentence.',
  videoId: 'vid-1',
  createdAt: Date.now() - 10_000,
  reviewCount: 0,
  mastery: 'new',
  dueAt: Date.now() - 1000,
};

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

describe('VocabularyScreen 交互闭环（连点评分防重 + 复习态返回）', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    vocabulary.vocabulary.list.mockResolvedValue(ok([dueWord]));
    vocabulary.vocabulary.listBooks.mockResolvedValue(ok([]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  async function openReview() {
    await act(async () => {
      render(<VocabularyScreen />);
    });
    await waitFor(() => expect(screen.getByText('bravo')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.startReviewButton')));
    });
  }

  it('复习评分连点只提交一次，按钮在提交期间禁用', async () => {
    let resolveReview: (value: ReturnType<typeof ok<WordEntry>>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof ok<WordEntry>>>((resolve) => {
      resolveReview = resolve;
    });
    vocabulary.vocabulary.review.mockReturnValue(pending);

    await act(async () => {
      render(<VocabularyScreen />);
    });
    await waitFor(() => expect(screen.getByText('bravo')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.startReviewButton')));
    });
    expect(screen.getByText('bravo')).toBeTruthy();
    const known = screen.getByText(t('vocabulary.gradeKnown'));
    await act(async () => {
      fireEvent.press(known);
      fireEvent.press(known);
    });
    expect(vocabulary.vocabulary.review).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: t('vocabulary.gradeKnown') }).props.accessibilityState
        .disabled,
    ).toBe(true);
    await act(async () => {
      resolveReview(ok({ ...dueWord, mastery: 'known', reviewCount: 1 }));
    });
  });

  it('跨评分按钮连点只采信第一次提交，第二次被守卫吞掉', async () => {
    let resolveReview: (value: ReturnType<typeof ok<WordEntry>>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof ok<WordEntry>>>((resolve) => {
      resolveReview = resolve;
    });
    vocabulary.vocabulary.review.mockReturnValue(pending);

    await openReview();

    await act(async () => {
      fireEvent.press(screen.getByText(t('vocabulary.gradeUnknown')));
    });
    await act(async () => {
      fireEvent.press(screen.getByText(t('vocabulary.gradeKnown')));
    });

    expect(vocabulary.vocabulary.review).toHaveBeenCalledTimes(1);
    expect(vocabulary.vocabulary.review).toHaveBeenCalledWith('w-due', 'unknown');

    await act(async () => {
      resolveReview(ok({ ...dueWord, mastery: 'new', reviewCount: 1 }));
    });
  });

  it('评分在途期间评分按钮进入 busy 禁用态并展示加载反馈', async () => {
    let resolveReview: (value: ReturnType<typeof ok<WordEntry>>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof ok<WordEntry>>>((resolve) => {
      resolveReview = resolve;
    });
    vocabulary.vocabulary.review.mockReturnValue(pending);

    await openReview();

    const known = screen.getByRole('button', { name: t('vocabulary.gradeKnown') });
    await act(async () => {
      fireEvent.press(known);
    });

    expect(known.props.accessibilityState.disabled).toBe(true);
    expect(known.props.accessibilityState.busy).toBe(true);
    expect(
      screen.getByRole('button', { name: t('vocabulary.gradeUnknown') }).props.accessibilityState
        .disabled,
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: t('vocabulary.gradeFuzzy') }).props.accessibilityState
        .disabled,
    ).toBe(true);

    await act(async () => {
      resolveReview(ok({ ...dueWord, mastery: 'known', reviewCount: 1 }));
    });
  });

  it('评分失败后守卫复位、按钮恢复可点，可再次提交', async () => {
    let resolveFail: (value: ReturnType<typeof err<AppError>>) => void = () => undefined;
    const failPending = new Promise<ReturnType<typeof err<AppError>>>((resolve) => {
      resolveFail = resolve;
    });
    vocabulary.vocabulary.review.mockReturnValue(failPending);

    await openReview();

    const known = screen.getByRole('button', { name: t('vocabulary.gradeKnown') });
    await act(async () => {
      fireEvent.press(known);
    });
    expect(known.props.accessibilityState.disabled).toBe(true);

    await act(async () => {
      resolveFail(err(AppError.storage('review failed')));
    });

    expect(toast.error).toHaveBeenCalledTimes(1);
    const knownAgain = screen.getByRole('button', { name: t('vocabulary.gradeKnown') });
    expect(knownAgain.props.accessibilityState.disabled).toBe(false);
    expect(knownAgain.props.accessibilityState.busy).toBe(false);

    let resolveOk: (value: ReturnType<typeof ok<WordEntry>>) => void = () => undefined;
    const okPending = new Promise<ReturnType<typeof ok<WordEntry>>>((resolve) => {
      resolveOk = resolve;
    });
    vocabulary.vocabulary.review.mockReturnValue(okPending);
    await act(async () => {
      fireEvent.press(knownAgain);
    });
    expect(vocabulary.vocabulary.review).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveOk(ok({ ...dueWord, mastery: 'known', reviewCount: 1 }));
    });
  });

  it('复习态按物理返回键先退出复习而不是直接退页', async () => {
    let captured: (() => boolean) | null = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      captured = handler as () => boolean;
      return { remove: jest.fn() } as ReturnType<typeof BackHandler.addEventListener>;
    });
    await act(async () => {
      render(<VocabularyScreen />);
    });
    await waitFor(() => expect(screen.getByText('bravo')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.startReviewButton')));
    });
    expect(screen.getByText(t('vocabulary.exitReview'))).toBeTruthy();
    let consumed = false;
    await act(async () => {
      consumed = captured?.() ?? false;
    });
    expect(consumed).toBe(true);
    expect(screen.queryByText(t('vocabulary.exitReview'))).toBeNull();
  });
});