import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { err, ok, toAppError } from '@/src/core/foundation';
import type { HistoryItem, SentenceFavorite, WordEntry } from '@/src/core/learning';
import { translateApp } from '@/src/app/i18n/i18nFacade';

const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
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

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '9.9.9' } },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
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

jest.mock('@/src/app/runtime/services', () => {
  const { DEFAULT_SETTINGS } = jest.requireActual('@/src/core/settings');
  return {
    learning: {
      vocabulary: { list: jest.fn() },
      sentences: { list: jest.fn() },
      history: { list: jest.fn() },
    },
    settingsStore: { patch: jest.fn().mockResolvedValue({ ok: true }) },
    sync: { syncNow: jest.fn().mockResolvedValue({ ok: true }) },
    translation: { providerDisplayName: () => 'Google' },
    useSettings: (selector: (value: typeof DEFAULT_SETTINGS) => unknown) =>
      selector(DEFAULT_SETTINGS),
    useSyncStatus: () => ({ state: 'idle', lastSyncAt: 0 }),
    kv: {},
  };
});

jest.mock('@/src/app/runtime/youtubeStatusStore', () => ({
  useYoutubeStatus: () => ({ status: 'loggedOut', checkedAt: 0, avatar: '' }),
}));

jest.mock('@/src/app/facades/qualityFacade', () => ({
  loadQualityPref: jest.fn().mockResolvedValue('auto'),
  QUALITY_FIXED_OPTIONS: [],
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), show: jest.fn() },
}));

jest.mock('@/src/app/facades/youtubeProbe', () => ({
  upgradeYoutubeAvatarUrl: (url: string) => url,
}));

jest.mock('@/src/app/a11y/focus', () => ({
  focusView: jest.fn(),
}));

import { focusView } from '@/src/app/a11y/focus';
import { learning } from '@/src/app/runtime/services';
import MeScreen from '@/src/app/screens/me/MeScreen';

jest.setTimeout(20000);

const repositories = learning as unknown as {
  vocabulary: { list: jest.Mock };
  sentences: { list: jest.Mock };
  history: { list: jest.Mock };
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

const now = Date.now();

function word(id: string): WordEntry {
  return {
    id,
    word: `word-${id}`,
    meaning: '释义',
    sentence: 'example sentence',
    videoId: 'vid-1',
    createdAt: now,
    mastery: 'learning',
    reviewCount: 1,
    dueAt: now + 24 * 60 * 60 * 1000,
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

async function mockData(
  words: WordEntry[],
  sentences: SentenceFavorite[],
  history: HistoryItem[],
) {
  repositories.vocabulary.list.mockResolvedValue(ok(words));
  repositories.sentences.list.mockResolvedValue(ok(sentences));
  repositories.history.list.mockResolvedValue(ok(history));
}

describe('MeScreen（W5-13a 我的页视觉与统计卡）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('首屏统计区显示骨架屏，不先闪假 0 值', async () => {
    repositories.vocabulary.list.mockImplementation(() => new Promise(() => {}));
    repositories.sentences.list.mockImplementation(() => new Promise(() => {}));
    repositories.history.list.mockImplementation(() => new Promise(() => {}));

    await render(<MeScreen />);
    expect(screen.getByTestId('me-stats-skeleton')).toBeTruthy();
    expect(screen.queryByText(t('me.statStreak'))).toBeNull();
    expect(screen.getByText(t('me.title'))).toBeTruthy();
  });

  it('学习总览加载失败时显示错误说明与重试入口，重试后重新拉取', async () => {
    const overviewError = toAppError(new Error('boom'), 'network');
    repositories.vocabulary.list.mockResolvedValue(err(overviewError));
    repositories.sentences.list.mockResolvedValue(ok([]));
    repositories.history.list.mockResolvedValue(ok([]));

    await render(<MeScreen />);

    expect(await screen.findByText(t('errors.network'))).toBeTruthy();
    expect(screen.getByTestId('me-stats-row')).toBeTruthy();
    expect(screen.queryByTestId('me-stats-skeleton')).toBeNull();

    const callsBefore = repositories.vocabulary.list.mock.calls.length;
    await fireEvent.press(screen.getByText(t('common.retry')));
    expect(repositories.vocabulary.list.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('统计骨架并入共享 statCard 变体：3 张卡各带 24×24 图标占位', async () => {
    repositories.vocabulary.list.mockImplementation(() => new Promise(() => {}));
    repositories.sentences.list.mockImplementation(() => new Promise(() => {}));
    repositories.history.list.mockImplementation(() => new Promise(() => {}));

    await render(<MeScreen />);
    const iconBars = hiddenBars().filter((bar) => {
      const { width, height } = barSize(bar);
      return width === 24 && height === 24;
    });
    expect(iconBars).toHaveLength(3);
  });

  it('统计卡使用真实学习数据（连续天数/生词总数/句收藏总数）', async () => {
    await mockData([word('w1'), word('w2')], [sentence], [historyItem]);
    await render(<MeScreen />);

    expect(screen.getByTestId('me-stats-row')).toBeTruthy();
    expect(screen.getByLabelText('连续学习 1 天')).toBeTruthy();
    expect(screen.getByLabelText('生词本 2 个')).toBeTruthy();
    expect(screen.getByLabelText('句收藏 1 条')).toBeTruthy();
    expect(screen.getByLabelText(/^历史记录，当前 1 条/)).toBeTruthy();
  });

  it('无学习数据时统计卡显示 0 状态，不造假数据', async () => {
    await mockData([], [], []);
    await render(<MeScreen />);

    expect(screen.getByLabelText('连续学习 0 天')).toBeTruthy();
    expect(screen.getByLabelText('生词本 0 个')).toBeTruthy();
    expect(screen.getByLabelText('句收藏 0 条')).toBeTruthy();
    expect(screen.getByLabelText(/^历史记录，当前 0 条/)).toBeTruthy();
  });

  it('保留全部既有设置入口与路由', async () => {
    await mockData([], [], [historyItem]);
    await render(<MeScreen />);

    for (const label of [
      t('me.account'),
      t('me.history'),
      t('me.language'),
      t('me.translation'),
      t('me.voice'),
      t('me.appearance'),
      t('me.subtitle'),
      t('me.playback'),
      t('me.titleTranslation'),
      t('me.defaultTab'),
      t('me.webdav'),
      t('me.more'),
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    await fireEvent.press(screen.getByLabelText(t('a11y.settingsSearchEntry')));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/search');

    await fireEvent.press(screen.getByLabelText(/^账号，/));
    expect(mockPush).toHaveBeenLastCalledWith('/youtube-account');

    await fireEvent.press(screen.getByLabelText(/^历史记录，当前/));
    expect(mockPush).toHaveBeenLastCalledWith('/history');

    await fireEvent.press(screen.getByLabelText(/^语言设置，当前/));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/language');

    await fireEvent.press(screen.getByLabelText(/^外观，当前/));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/appearance');

    await fireEvent.press(screen.getByLabelText(/^WebDAV 同步，/));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/webdav');

    await fireEvent.press(screen.getByLabelText(new RegExp(`^${t('me.more')}，`)));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/more');
  });

  it('A2 标题翻译弹层关闭后焦点回落触发行', async () => {
    await mockData([], [], [historyItem]);
    await render(<MeScreen />);
    (focusView as jest.Mock).mockClear();

    await fireEvent.press(
      screen.getByLabelText(new RegExp(`^${t('me.titleTranslation')}，`)),
    );
    expect(focusView).toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: t('common.cancel') }));
    const lastCall = (focusView as jest.Mock).mock.lastCall?.[0];
    expect(lastCall).toBeTruthy();
    expect(lastCall.current).toBeTruthy();
  });
});