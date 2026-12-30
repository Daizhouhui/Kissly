import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FlatList } from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { MemorySubtitleFileSystem } from '../../../core/captions';
import { createManualClock, createMemoryKeyValueStore } from '../../../core/foundation';
import { DEFAULT_SETTINGS } from '../../../core/settings';
import type { RawCue } from '../../../core/youtube/types';
import type { TranslationService } from '../../../core/translate/translation';
import type { TranslationSession } from '../../../core/translate/session/index';
import type { BridgeEvent } from '../../bridge/types';
import { createPlayerController, type PlayerController } from '../../state/controller';
import { playerT } from '../../i18n';
import { formatTime } from '../format';
import { TranscriptList } from '../TranscriptList';
import { DEFAULT_PLAYER_THEME } from '../theme';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-audio', () => {
  const player = { pause: jest.fn(), replace: jest.fn(), play: jest.fn() };
  return {
    RecordingPresets: { HIGH_QUALITY: {} },
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: false })),
    setAudioModeAsync: jest.fn(async () => {}),
    useAudioPlayer: () => player,
    useAudioPlayerStatus: () => ({ playing: false }),
    useAudioRecorder: () => ({
      isRecording: false,
      prepareToRecordAsync: jest.fn(async () => {}),
      record: jest.fn(async () => {}),
      stop: jest.fn(async () => {}),
      uri: null,
    }),
    __audioPlayer: player,
  };
});

jest.mock('expo-speech', () => ({
  speak: jest.fn(),
  stop: jest.fn(async () => undefined),
}));

jest.mock('../../../app/a11y/liveRegion', () => ({
  announce: jest.fn(),
}));

jest.mock('../../bridge/webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockWebView = React.forwardRef(function MockWebView(
    _props: { onMessage?: (event: { nativeEvent: { data: string; url: string } }) => void },
    ref: React.Ref<{ injectJavaScript: (script: string) => void; reload: () => void }>,
  ) {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: () => undefined,
      reload: () => undefined,
    }));
    return React.createElement(View);
  });
  return { PlayerWebView: MockWebView };
});

jest.mock('expo-linear-gradient', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    LinearGradient: (props: Record<string, unknown>) => React.createElement(View, props),
  };
});

const WATCH_URL = 'https://www.youtube.com/watch?v=vid';
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const CUES: RawCue[] = [
  { start: 0, end: 2, text: 'Hello world', translation: '你好世界' } as RawCue,
  { start: 2.5, end: 4, text: 'Second line', translation: '第二行' } as RawCue,
];

function tickEvent(overrides: Partial<Extract<BridgeEvent, { kind: 'tick' }>> = {}) {
  return {
    v: 1 as const,
    kind: 'tick' as const,
    timeSec: 0.5,
    durationSec: 100,
    bufferedStart: 0,
    bufferedEnd: 30,
    playing: false,
    ended: false,
    ready: true,
    buffering: false,
    rate: 1,
    adPlaying: false,
    quality: 'hd720',
    qualityPref: 'auto' as const,
    qualitySwitching: false,
    ...overrides,
  };
}

function makePlatform() {
  return {
    lockOrientation: jest.fn(async () => true),
    setSystemBarsHidden: jest.fn(async () => {}),
    setKeepAwake: jest.fn(async () => {}),
    probeNetwork: jest.fn(async () => 'offline' as const),
    shareVideo: jest.fn(async () => true),
    shareTextFile: jest.fn(async () => true),
    openExternal: jest.fn(async () => {}),
    openExternalSettings: jest.fn(async () => {}),
    exportPdf: jest.fn(async () => true),
    confirmPaidFallback: jest.fn(async () => true),
    loadResumeAt: jest.fn(async () => 0),
    isFavorite: jest.fn(async () => false),
    toggleFavorite: jest.fn(async () => true),
    isCueFavorite: jest.fn(async () => false),
    toggleCueFavorite: jest.fn(async () => 'added' as const),
    record: jest.fn(async () => {}),
    loadVocabularyWords: jest.fn(async () => []),
    lookupWord: jest.fn(async () => ({
      ok: true as const,
      value: { word: 'hello', lemma: 'hello', meaning: '你好', fromCache: false },
    })),
    toggleVocabularyWord: jest.fn(async () => ({
      ok: true as const,
      value: 'added' as 'added' | 'removed' | 'limit',
    })),
  };
}

function makeTranslation(): TranslationService {
  const session: TranslationSession = {
    start: jest.fn(),
    setAnchor: jest.fn(),
    setPlaybackState: jest.fn(),
    stop: jest.fn(async () => {}),
    translateAll: jest.fn(async () => {}),
    getProgress: jest.fn() as never,
  };
  return {
    translateCues: jest.fn(() => session),
    consumeFallbackNotice: jest.fn(() => null),
    providerDisplayName: jest.fn((provider: string) => provider),
  } as unknown as TranslationService;
}

async function makeController() {
  const clock = createManualClock(1_000_000);
  const platform = makePlatform();
  const controller = createPlayerController({
    videoId: 'vid',
    title: 'Title',
    author: 'Author',
    startAt: 0,
    window: { width: 400, height: 800 },
    qualityPref: 'auto',
    kv: createMemoryKeyValueStore(),
    files: new MemorySubtitleFileSystem(),
    translation: makeTranslation(),
    platform,
    loadRemote: async () => ({ ok: true, cues: CUES, trackKey: 'k', origin: 'provider' }),
    clock,
    logger: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      log: jest.fn(),
    } as never,
    initialSettings: DEFAULT_SETTINGS,
  });
  await controller.start();
  await flush();
  await flush();
  return { controller, clock, platform };
}

function send(controller: PlayerController, event: BridgeEvent) {
  controller.handleBridgeMessage(JSON.stringify(event), WATCH_URL);
}

/** 扁平化 RN 数组/对象样式，便于读取内层 color / fontWeight / flex。 */
function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return style as Record<string, unknown>;
}

function findInstance(
  node: ReactTestInstance,
  predicate: (node: ReactTestInstance) => boolean,
): ReactTestInstance | null {
  if (node.props && predicate(node)) return node;
  for (const child of node.children ?? []) {
    if (typeof child === 'string') continue;
    const hit = findInstance(child, predicate);
    if (hit) return hit;
  }
  return null;
}

function findAncestor(
  node: ReactTestInstance | null,
  predicate: (node: ReactTestInstance) => boolean,
): ReactTestInstance | null {
  let current: ReactTestInstance | null = node;
  while (current) {
    if (predicate(current)) return current;
    current = current.parent;
  }
  return null;
}

describe('TranscriptList Trancy 化', () => {
  it('header 左侧显示当前句时间戳，右侧收藏按钮保留可用', async () => {
    const { controller, platform } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    const headerTime = screen.getByTestId('transcript-header-time');
    expect(headerTime.props.children).toBe(formatTime(0));

    const favorite = screen.getByTestId('action-cue-favorite');
    expect(favorite).toBeTruthy();
    expect(screen.getByLabelText(playerT('actions.favoriteCue'))).toBeTruthy();

    await fireEvent.press(favorite);
    expect(platform.toggleCueFavorite).toHaveBeenCalled();
  });

  it('手动离开跟随态后出现悬浮回当前句按钮，点击恢复跟随', async () => {
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    expect(controller.getState().followingTranscript).toBe(true);
    expect(screen.queryByTestId('transcript-follow')).toBeNull();

    await fireEvent.press(screen.getByTestId('transcript-row-0'));
    expect(controller.getState().followingTranscript).toBe(false);

    const fab = screen.getByTestId('transcript-follow');
    expect(fab).toBeTruthy();
    expect(screen.getByLabelText(playerT('transcript.backToCurrent'))).toBeTruthy();

    await fireEvent.press(fab);
    expect(controller.getState().followingTranscript).toBe(true);
    expect(screen.queryByTestId('transcript-follow')).toBeNull();
  });

  it('容器与列表保持 flex:1，中间滚动区可滚动', async () => {
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    const container = screen.getByTestId('transcript-list');
    expect(flattenStyle(container.props.style).flex).toBe(1);
    const scrollList = screen.getByTestId('transcript-scroll-list');
    expect(flattenStyle(scrollList.props.style).flex).toBe(1);
  });

  it('S8 行样式保留：当前句紫 700、非激活句主题文字 500，译文默认次级文本色', async () => {
    const { controller } = await makeController();
    await act(async () => {
      controller.act({
        kind: 'patchSettings',
        patch: { subtitle: { ...controller.getState().settings.subtitle, sentenceMode: 'whole' } },
      });
    });
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-row-0')).toBeTruthy());
    const theme = DEFAULT_PLAYER_THEME;

    const activeRow = screen.getByTestId('transcript-row-0') as unknown as ReactTestInstance;
    const activeText = findInstance(activeRow, (n) => n.props.testID === 'cue-tokens');
    const activeStyle = flattenStyle(activeText?.props.style);
    expect(activeStyle.fontWeight).toBe('700');
    expect(activeStyle.color).toBe(theme.colors.ai);

    const inactiveRow = screen.getByTestId('transcript-row-1') as unknown as ReactTestInstance;
    const inactiveText = findInstance(inactiveRow, (n) => n.props.testID === 'cue-tokens');
    const inactiveStyle = flattenStyle(inactiveText?.props.style);
    expect(inactiveStyle.color).toBe(theme.colors.text);
    expect(inactiveStyle.fontWeight).toBe('500');

    const translation = findInstance(
      activeRow,
      (n) => typeof n.props.children === 'string' && n.props.children === '你好世界',
    );
    const translationStyle = flattenStyle(translation?.props.style);
    expect(translationStyle.color).toBe(theme.colors.textSecondary);
  });
});

describe('TranscriptList 首尾安全留白与滚动余量（W10-02）', () => {
  it('列表 contentContainer 保留上下安全留白，首末行不贴 header/进度条', async () => {
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    const list = screen.getByTestId('transcript-scroll-list');
    const contentStyle = flattenStyle(list.props.contentContainerStyle);
    // 顶部留白 ≥ 顶部 fade 高度 + 余量；底部留白 ≥ 底部 fade 高度 + 双语两行末行高度。
    expect(contentStyle.paddingTop).toBeGreaterThanOrEqual(20);
    expect(contentStyle.paddingBottom).toBeGreaterThanOrEqual(56);
    expect(contentStyle.paddingHorizontal).toBeGreaterThanOrEqual(12);
  });

  it('上下渐变淡出遮罩覆盖列表视口边缘，不拦截触摸且颜色走主题背景', async () => {
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    const theme = DEFAULT_PLAYER_THEME;
    const topFade = screen.getByTestId('transcript-fade-top');
    const bottomFade = screen.getByTestId('transcript-fade-bottom');

    expect(topFade.props.pointerEvents).toBe('none');
    expect(bottomFade.props.pointerEvents).toBe('none');

    const topStyle = flattenStyle(topFade.props.style);
    const bottomStyle = flattenStyle(bottomFade.props.style);
    expect(topStyle.position).toBe('absolute');
    expect(bottomStyle.position).toBe('absolute');
    expect(topStyle.height).toBeGreaterThanOrEqual(12);
    expect(bottomStyle.height).toBeGreaterThanOrEqual(20);

    expect(topFade.props.colors).toEqual([theme.colors.background, 'transparent']);
    expect(bottomFade.props.colors).toEqual(['transparent', theme.colors.background]);
  });

  it('top 跟随定位为活跃句保留顶部余量', async () => {
    const scrollSpy = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    // 默认 scrollMode='top'：活跃句不能贴 header 行被切半行，viewPosition 需带正余量。
    const topViewPositions = scrollSpy.mock.calls.map(([params]) => params.viewPosition);
    expect(topViewPositions.some((v) => typeof v === 'number' && v > 0.01)).toBe(true);
    scrollSpy.mockRestore();
  });

  it('page 模式跟随定位比例保持既有 0.35 口径', async () => {
    const scrollSpy = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    const { controller } = await makeController();
    await act(async () => {
      controller.act({
        kind: 'patchSettings',
        patch: {
          subtitle: {
            ...controller.getState().settings.subtitle,
            scrollMode: 'page',
            sentenceMode: 'whole',
          },
        },
      });
    });
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 3.2 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-row-1')).toBeTruthy());

    const pageViewPositions = scrollSpy.mock.calls.map(([params]) => params.viewPosition);
    expect(pageViewPositions.some((v) => v === 0.35)).toBe(true);
    scrollSpy.mockRestore();
  });

  it('header 是列表上方的兄弟行，不绝对定位叠加到列表上', async () => {
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

    const container = screen.getByTestId('transcript-list') as unknown as ReactTestInstance;
    const headerTime = screen.getByTestId('transcript-header-time');
    const headerRow = findAncestor(
      headerTime as unknown as ReactTestInstance,
      (node) => node.parent?.props?.testID === 'transcript-list',
    );
    expect(headerRow).not.toBeNull();
    expect(flattenStyle(headerRow?.props.style).position).not.toBe('absolute');

    const list = screen.getByTestId('transcript-scroll-list');
    expect(flattenStyle(list.props.style).flex).toBe(1);
    // header 行位于列表兄弟节点之前（先 header 后 list）。
    const listInstance = findInstance(
      container,
      (n) => n.props.testID === 'transcript-scroll-list',
    );
    expect(listInstance).not.toBeNull();
  });
});
