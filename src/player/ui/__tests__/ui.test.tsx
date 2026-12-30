import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { ReactTestInstance } from 'react-test-renderer';
import { Pressable } from 'react-native';

import { MemorySubtitleFileSystem } from '../../../core/captions';
import { createManualClock, createMemoryKeyValueStore } from '../../../core/foundation';
import { DEFAULT_SETTINGS, SUBTITLE_OVERLAY_MAX_LINES } from '../../../core/settings';
import type { TranslationService } from '../../../core/translate/translation';
import type { TranslationSession } from '../../../core/translate/session/index';
import type { RawCue } from '../../../core/youtube';
import type { BridgeEvent } from '../../bridge/types';
import { createPlayerController, type PlayerController } from '../../state/controller';
import { BottomActions } from '../BottomActions';
import { CaptionSearch } from '../CaptionSearch';
import { CueTokens } from '../CueTokens';
import { formatRate, formatTime } from '../format';
import { FullscreenChrome } from '../FullscreenChrome';
import { GestureLayer } from '../GestureLayer';
import { ModeMenu } from '../ModeMenu';
import { MorePanel } from '../MorePanel';
import { playerT } from '../../i18n';
import { OverlaySubtitle } from '../OverlaySubtitle';
import { PlayerHeader } from '../PlayerHeader';
import { PrecisionCard } from '../PrecisionCard';
import {
  Chip,
  IconButton,
  NoticeToast,
  OptionRow,
  SectionTitle,
  Sheet,
  StepperRow,
  TextButton,
  ToggleRow,
} from '../primitives';
import { PRESS_FEEDBACK, PRESS_FEEDBACK_MS } from '../pressFeedback';
import { ProgressRail } from '../ProgressRail';
import {
  CHECKBOX_SIZE,
  hexWithAlpha,
  RAIL_HIT_HEIGHT,
  SHEET_MAX_WIDTH,
  SWITCH_KNOB_SIZE,
  TIMERS,
} from '../theme';
import { QualitySheet } from '../QualitySheet';
import { RateSheet } from '../RateSheet';
import { TranscriptList } from '../TranscriptList';
import { DEFAULT_PLAYER_THEME } from '../theme';
import { PlayerThemeScope } from '../themeContext';
import { usePlayerWordLookup, type PlayerWordCardView } from '../useWordLookup';
import { VideoStage } from '../VideoStage';
import { splitSentenceHit, WordPanel } from '../WordPanel';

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
      record: jest.fn(),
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
  const { Pressable, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockWebView = React.forwardRef(function MockWebView(
    props: {
      uri: string;
      onMessage?: (event: { nativeEvent: { data: string; url: string } }) => void;
      onContentProcessDidTerminate?: () => void;
      onRenderProcessGone?: () => void;
    },
    ref: React.Ref<{ injectJavaScript: (script: string) => void; reload: () => void }>,
  ) {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: () => undefined,
      reload: () => undefined,
    }));
    return React.createElement(
      View,
      { testID: 'mock-webview', accessibilityLabel: props.uri },
      React.createElement(Pressable, {
        testID: 'mock-webview-terminate',
        onPress: props.onContentProcessDidTerminate,
      }),
      React.createElement(Pressable, {
        testID: 'mock-webview-render-gone',
        onPress: props.onRenderProcessGone,
      }),
    );
  });
  return { PlayerWebView: MockWebView };
});

const WATCH_URL = 'https://www.youtube.com/watch?v=vid';
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const CUES: RawCue[] = [
  { start: 0, end: 2, text: 'Hello world' },
  { start: 2.5, end: 4, text: 'Second line' },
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

function Wrapper(props: { children: ReactNode }) {
  return <>{props.children}</>;
}

/** 沿测试实例子树查找满足条件的节点，用于读取未挂 accessible 的内层 View/指示器 a11y 属性。 */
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

/** 扁平化 RN 数组/对象样式，便于读取内层 color / fontWeight / textShadowColor。 */
function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return style as Record<string, unknown>;
}

describe('player format helpers', () => {
  it('formats times and rates', async () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(3661)).toBe('1:01:01');
    expect(formatTime(Number.NaN)).toBe('00:00');
    expect(formatTime(-5)).toBe('00:00');
    expect(formatRate(1)).toBe('1.0x');
    expect(formatRate(1.25)).toBe('1.25x');
    expect(formatRate(1.5)).toBe('1.5x');
    expect(formatRate(Number.NaN)).toBe('1.0x');
  });
});

describe('player primitives', () => {
  it('renders and presses buttons, chips and rows', async () => {
    const onPress = jest.fn();
    await render(
      <Wrapper>
        <IconButton icon="play" label="Play" onPress={onPress} testID="icon" active />
        <TextButton label="Retry" onPress={onPress} testID="text" />
        <Chip label="1.5x" onPress={onPress} testID="chip" active />
        <OptionRow label="Option" description="Desc" selected onPress={onPress} testID="option" />
        <ToggleRow label="Toggle" value onToggle={onPress} testID="toggle" />
        <StepperRow
          label="Size"
          valueLabel="20px"
          decreaseLabel="Decrease"
          increaseLabel="Increase"
          onDecrease={onPress}
          onIncrease={onPress}
          testID="stepper"
        />
        <NoticeToast tone="success" messageKey="notices.favorited" onDismiss={onPress} />
      </Wrapper>,
    );
    await fireEvent.press(screen.getByTestId('icon'));
    await fireEvent.press(screen.getByTestId('text'));
    await fireEvent.press(screen.getByTestId('chip'));
    await fireEvent.press(screen.getByTestId('option'));
    await fireEvent.press(screen.getByTestId('toggle'));
    await fireEvent.press(screen.getByLabelText('Decrease'));
    await fireEvent.press(screen.getByLabelText('Increase'));
    await fireEvent.press(screen.getByRole('alert'));
    expect(onPress).toHaveBeenCalledTimes(8);
    expect(screen.getByText('Option')).toBeTruthy();
    expect(screen.getByText('Desc')).toBeTruthy();
    expect(screen.getByText('20px')).toBeTruthy();
  });

  it('renders a sheet with title and close action', async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible title="Sheet title" onClose={onClose} testID="sheet">
        <OptionRow label="Row" onPress={() => undefined} />
      </Sheet>,
    );
    expect(screen.getByText('Sheet title')).toBeTruthy();
    expect(screen.getByText('Row')).toBeTruthy();
    const closeButtons = screen.getAllByLabelText('关闭');
    await fireEvent.press(closeButtons[0]);
    expect(onClose).toHaveBeenCalled();
  });
});

describe('player a11y regression', () => {
  it('combines subtitle and description into readable labels', async () => {
    await render(
      <Wrapper>
        <SectionTitle title="Section" subtitle="Sub" />
        <OptionRow
          label="Option"
          description="Desc"
          selected
          onPress={() => undefined}
          testID="a11y-option"
        />
        <ToggleRow
          label="Toggle"
          description="Switch desc"
          value
          onToggle={() => undefined}
          testID="a11y-toggle"
        />
      </Wrapper>,
    );
    expect(screen.getByRole('header').props.accessibilityLabel).toBe('Section · Sub');
    expect(screen.getByTestId('a11y-option').props.accessibilityLabel).toBe('Option · Desc');
    expect(screen.getByTestId('a11y-toggle').props.accessibilityLabel).toBe('Toggle · Switch desc');
  });

  it('marks the sheet as a modal, hides the scrim and exposes a heading', async () => {
    await render(
      <Sheet visible title="Sheet title" onClose={() => undefined} testID="a11y-sheet">
        <OptionRow label="Row" onPress={() => undefined} />
      </Sheet>,
    );
    expect(screen.getByTestId('a11y-sheet').props.accessibilityViewIsModal).toBe(true);
    expect(
      screen.getByTestId('a11y-sheet-scrim', { includeHiddenElements: true }).props.accessible,
    ).toBe(false);
    expect(screen.getByRole('header').props.accessibilityLabel).toBe('Sheet title');
  });

  it('exposes the loop sentence disabled state', async () => {
    const { controller } = await makeController();
    await render(<BottomActions controller={controller} />);
    const state = screen.getByTestId('action-loop').props.accessibilityState;
    expect(typeof state.disabled).toBe('boolean');
    expect(state.selected).toBe(false);
  });

  it('keeps the gesture responder layer out of the accessibility tree', async () => {
    const { controller } = await makeController();
    await render(
      <Wrapper>
        <GestureLayer controller={controller} enabled />
      </Wrapper>,
    );
    const layer = screen.getByTestId('gesture-layer', { includeHiddenElements: true });
    expect(layer.props.accessibilityElementsHidden).toBe(true);
    expect(layer.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('includes the match field in the caption search row label', async () => {
    const { controller } = await makeController();
    await render(<CaptionSearch controller={controller} onJump={() => undefined} />);
    await fireEvent.changeText(screen.getByTestId('caption-search-input'), 'second');
    await waitFor(() => expect(screen.getByTestId('search-match-1')).toBeTruthy(), {
      timeout: 2000,
    });
    const label = screen.getByTestId('search-match-1').props.accessibilityLabel as string;
    expect(label).toContain('00:02');
    expect(label).toContain('Second line');
    expect(label).toContain(playerT('transcript.searchOriginal'));
  });
});

describe('player header and chrome', () => {
  it('renders title, author and actions', async () => {
    const onBack = jest.fn();
    const onToggleFavorite = jest.fn();
    const onOpenMore = jest.fn();
    await render(
      <PlayerHeader
        title="Video title"
        author="Author"
        favorite={false}
        hideTitle={false}
        onBack={onBack}
        onToggleFavorite={onToggleFavorite}
        onOpenMore={onOpenMore}
      />,
    );
    expect(screen.getByText('Video title')).toBeTruthy();
    expect(screen.getByText('Author')).toBeTruthy();
    expect(screen.queryByTestId('action-rate')).toBeNull();
    expect(screen.queryByTestId('player-share')).toBeNull();
    await fireEvent.press(screen.getByTestId('player-back'));
    await fireEvent.press(screen.getByTestId('player-favorite'));
    await fireEvent.press(screen.getByTestId('player-more'));
    expect(onBack).toHaveBeenCalled();
    expect(onToggleFavorite).toHaveBeenCalled();
    expect(onOpenMore).toHaveBeenCalled();
  });

  it('hides the title block when requested', async () => {
    await render(
      <PlayerHeader
        title="Hidden"
        author="Author"
        favorite
        hideTitle
        onBack={() => undefined}
        onToggleFavorite={() => undefined}
        onOpenMore={() => undefined}
      />,
    );
    expect(screen.queryByText('Hidden')).toBeNull();
  });
});

describe('player stage components', () => {
  it('renders the video stage with loading and error overlays', async () => {
    const { controller } = await makeController();
    await render(<VideoStage controller={controller} fullscreen={false} />);
    expect(screen.getByTestId('video-stage')).toBeTruthy();
    expect(screen.getByTestId('mock-webview')).toBeTruthy();
    expect(screen.getByTestId('stage-loading')).toBeTruthy();
    await act(async () => {
      send(controller, { v: 1, kind: 'ready' });
    });
    expect(screen.queryByTestId('stage-loading')).toBeNull();
    await act(async () => {
      send(controller, { v: 1, kind: 'problem', reason: 'video-error' });
    });
    expect(screen.getByTestId('stage-error')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stage-retry'));
    expect(controller.getState().lifecycle).toEqual({ phase: 'loading' });
  });

  it('recovers from webview process termination by reloading once then offering retry', async () => {
    const { controller, clock } = await makeController();
    const reloads: string[] = [];
    controller.setOnReload((uri) => reloads.push(uri));
    await render(<VideoStage controller={controller} fullscreen={false} />);
    await act(async () => {
      send(controller, { v: 1, kind: 'ready' });
    });
    await fireEvent.press(screen.getByTestId('mock-webview-terminate'));
    expect(controller.getState().webviewCrash).toEqual({
      count: 1,
      lastAt: clock.now(),
      reason: 'content-process',
    });
    expect(controller.getState().lifecycle).toEqual({ phase: 'loading' });
    expect(reloads).toHaveLength(1);
    clock.advance(1000);
    await fireEvent.press(screen.getByTestId('mock-webview-terminate'));
    expect(screen.getByTestId('stage-error')).toBeTruthy();
    expect(controller.getState().problem).toEqual({
      kind: 'crashed',
      retryable: true,
      code: 'content-process',
    });
    expect(reloads).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('stage-retry'));
    expect(controller.getState().lifecycle).toEqual({ phase: 'loading' });
    expect(controller.getState().webviewCrash.count).toBe(0);
    expect(reloads).toHaveLength(2);
  });

  it('wires Android renderProcessGone and hides retry for non-retryable media errors', async () => {
    const { controller, clock } = await makeController();
    await render(<VideoStage controller={controller} fullscreen={false} />);
    await act(async () => {
      send(controller, { v: 1, kind: 'ready' });
    });
    await fireEvent.press(screen.getByTestId('mock-webview-render-gone'));
    expect(controller.getState().webviewCrash).toEqual({
      count: 1,
      lastAt: clock.now(),
      reason: 'render-process',
    });
    clock.advance(1000);
    await act(async () => {
      send(controller, { v: 1, kind: 'problem', reason: 'video-error', code: 150 });
    });
    expect(screen.getByTestId('stage-error')).toBeTruthy();
    expect(controller.getState().lifecycle).toEqual({
      phase: 'error',
      kind: 'restricted',
      canRetry: false,
      code: 150,
    });
    expect(screen.queryByTestId('stage-retry')).toBeNull();
  });

  it('renders gesture layer and fullscreen chrome', async () => {
    const { controller } = await makeController();
    const onBack = jest.fn();
    await render(
      <Wrapper>
        <GestureLayer controller={controller} enabled />
        <FullscreenChrome
          controller={controller}
          onBack={onBack}
          positionAdjusting={false}
          onTogglePositionAdjusting={() => undefined}
        />
      </Wrapper>,
    );
    expect(screen.getByTestId('gesture-layer', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('fullscreen-chrome')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fullscreen-back'));
    expect(onBack).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('fullscreen-position'));
    await fireEvent.press(screen.getByTestId('fullscreen-favorite'));
    await fireEvent.press(screen.getByTestId('fullscreen-more'));
    expect(controller.getState().sheets.main).toBe(true);
  });

  it('renders the progress rail with time and sleep chip', async () => {
    const { controller } = await makeController();
    await render(<ProgressRail controller={controller} />);
    expect(screen.getByTestId('progress-rail')).toBeTruthy();
    await act(async () => {
      send(controller, tickEvent({ timeSec: 65, durationSec: 100 }));
    });
    expect(screen.getByText('01:05')).toBeTruthy();
    expect(screen.getByText('01:40')).toBeTruthy();
    await act(async () => {
      controller.act({ kind: 'startSleep', preset: 5 });
    });
    expect(screen.getByTestId('sleep-remaining')).toBeTruthy();
  });

  it('renders bottom actions and dispatches playback commands', async () => {
    const { controller } = await makeController();
    await render(<BottomActions controller={controller} />);
    expect(screen.getByTestId('bottom-actions')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('action-play'));
    expect(controller.getState().playing).toBe(true);
    await fireEvent.press(screen.getByTestId('action-quality'));
    expect(controller.getState().sheets.quality).toBe(true);
    await fireEvent.press(screen.getByTestId('action-mode'));
    expect(controller.getState().sheets.modeMenu).toBe(true);
    await fireEvent.press(screen.getByTestId('action-translation'));
    await fireEvent.press(screen.getByTestId('action-loop'));
    await fireEvent.press(screen.getByTestId('action-fullscreen'));
    expect(controller.getState().fullscreen).toBe('landscape');
  });
});

describe('player captions UI', () => {
  it('renders transcript rows and jumps on press', async () => {
    const { controller } = await makeController();
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    expect(screen.getByTestId('transcript-row-0')).toBeTruthy();
    expect(screen.getByLabelText('00:00 · Hello world Second line')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('transcript-row-0'));
    expect(controller.getState().pinnedCueIndex).toBe(0);
    expect(controller.getState().followingTranscript).toBe(false);
    await fireEvent.press(screen.getByTestId('transcript-follow'));
    expect(controller.getState().followingTranscript).toBe(true);
  });

  it('keeps one row per cue when sentence mode is whole', async () => {
    const { controller } = await makeController();
    await act(async () => {
      controller.act({
        kind: 'patchSettings',
        patch: {
          subtitle: { ...controller.getState().settings.subtitle, sentenceMode: 'whole' },
        },
      });
    });
    await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    expect(screen.getByTestId('transcript-row-0')).toBeTruthy();
    expect(screen.getByTestId('transcript-row-1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('transcript-row-1'));
    expect(controller.getState().pinnedCueIndex).toBe(1);
  });

  it('renders transcript empty and error states', async () => {
    const { controller } = await makeController();
    const { rerender } = await render(<TranscriptList controller={controller} />);
    await act(async () => {
      controller.dispatch({ type: 'captions', event: { type: 'loadStart', source: 'remote' } });
    });
    await rerender(<TranscriptList controller={controller} />);
    expect(screen.getByTestId('transcript-loading')).toBeTruthy();
    await act(async () => {
      controller.dispatch({ type: 'captions', event: { type: 'error', reason: 'offline' } });
    });
    await rerender(<TranscriptList controller={controller} />);
    expect(screen.getByTestId('transcript-error')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('transcript-retry'));
  });

  it('renders overlay subtitles and precision card', async () => {
    const { controller } = await makeController();
    await render(
      <Wrapper>
        <OverlaySubtitle controller={controller} />
        <PrecisionCard controller={controller} />
      </Wrapper>,
    );
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('overlay-subtitle')).toBeTruthy());
    expect(screen.getByText('Hello world')).toBeTruthy();
    await act(async () => {
      controller.act({ kind: 'precisionEnter', cueIndex: 0, range: { start: 0, end: 2 } });
    });
    expect(screen.getByTestId('precision-card')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('precision-reveal'));
    expect(controller.getState().precision?.revealed).toBe(true);
    await fireEvent.press(screen.getByTestId('precision-toggle-translation'));
    await fireEvent.press(screen.getByTestId('precision-settings'));
    expect(controller.getState().sheets.more).toBe('listening');
    await fireEvent.press(screen.getByTestId('precision-exit'));
    expect(controller.getState().precision).toBeNull();
  });

  it('renders cue tokens with karaoke and vocabulary highlights', async () => {
    await render(
      <CueTokens
        cue={{
          start: 0,
          end: 2,
          text: 'Hello world',
          tokens: [
            { text: 'Hello', start: 0, end: 1 },
            { text: ' world', start: 1, end: 2 },
          ],
        }}
        currentTime={0.5}
        karaokeHighlight
        vocabularyHighlight
        vocabularyWords={new Set(['hello'])}
        fontSize={20}
        color="#fff"
        fontWeight="500"
      />,
    );
    expect(screen.getByTestId('cue-tokens')).toBeTruthy();
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('dims past words and colors the current word while karaoke is on', async () => {
    const cue = {
      start: 0,
      end: 2,
      text: 'Hello world',
      tokens: [
        { text: 'Hello', start: 0, end: 1 },
        { text: ' world', start: 1, end: 2 },
      ],
    };
    const base = {
      cue,
      karaokeHighlight: true,
      vocabularyHighlight: false,
      vocabularyWords: new Set<string>(),
      fontSize: 20,
      color: '#FFFFFF',
      fontWeight: '500' as const,
      currentTokenColor: '#84D0F8',
    };
    await render(<CueTokens {...base} currentTime={0.5} />);
    expect(screen.getByText('Hello').props.style).toEqual(
      expect.objectContaining({ color: '#84D0F8' }),
    );
    expect(screen.getByText('world').props.style).toEqual({});
    await render(<CueTokens {...base} currentTime={1.5} />);
    expect(screen.getByText('Hello').props.style).toEqual({ opacity: 0.6 });
    expect(screen.getByText('world').props.style).toEqual(
      expect.objectContaining({ color: '#84D0F8' }),
    );
  });

  it('falls back to theme ink for the current word', async () => {
    await render(
      <CueTokens
        cue={{
          start: 0,
          end: 2,
          text: 'Hello world',
          tokens: [
            { text: 'Hello', start: 0, end: 1 },
            { text: ' world', start: 1, end: 2 },
          ],
        }}
        currentTime={0.5}
        karaokeHighlight
        vocabularyHighlight={false}
        vocabularyWords={new Set()}
        fontSize={20}
        color="#FFFFFF"
        fontWeight="500"
      />,
    );
    expect(screen.getByText('Hello').props.style).toEqual(
      expect.objectContaining({ color: DEFAULT_PLAYER_THEME.colors.text }),
    );
  });

  it('sizes precision listening lines with the subtitle metrics system', async () => {
    const { controller } = await makeController();
    await render(
      <Wrapper>
        <PrecisionCard controller={controller} />
      </Wrapper>,
    );
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await act(async () => {
      controller.act({ kind: 'precisionEnter', cueIndex: 0, range: { start: 0, end: 2 } });
    });
    await waitFor(() => expect(screen.getByTestId('precision-card')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('precision-reveal'));
    expect(controller.getState().precision?.revealed).toBe(true);
    await waitFor(() => expect(screen.getByTestId('precision-original')).toBeTruthy());
    const raw = screen.getByTestId('precision-original').props.style;
    const flat = Array.isArray(raw) ? Object.assign({}, ...raw) : raw;
    expect(flat.fontSize).toBe(20);
    expect(flat.lineHeight).toBe(28);
  });

  it('shows the time only on the active row, as a line above the sentence', async () => {
    const { controller } = await makeController();
    await act(async () => {
      controller.act({
        kind: 'patchSettings',
        patch: {
          subtitle: { ...controller.getState().settings.subtitle, sentenceMode: 'whole' },
        },
      });
    });
    await render(
      <Wrapper>
        <TranscriptList controller={controller} />
      </Wrapper>,
    );
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-row-1')).toBeTruthy());
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(screen.queryByText('00:02')).toBeNull();
    expect(screen.getByText('Second line')).toBeTruthy();
  });

  it('searches captions and jumps to a match', async () => {
    const { controller } = await makeController();
    const onJump = jest.fn();
    await render(<CaptionSearch controller={controller} onJump={onJump} />);
    await fireEvent.changeText(screen.getByTestId('caption-search-input'), 'second');
    await waitFor(() => expect(screen.getByTestId('search-match-1')).toBeTruthy(), {
      timeout: 2000,
    });
    await fireEvent.press(screen.getByTestId('search-match-1'));
    expect(onJump).toHaveBeenCalled();
    expect(controller.getState().pinnedCueIndex).toBe(1);
  });
});

describe('player word lookup', () => {
  function WordLookupHarness(props: { controller: PlayerController }) {
    const wordLookup = usePlayerWordLookup(props.controller);
    return (
      <>
        <TranscriptList
          controller={props.controller}
          onWordLongPress={(word, cue) => wordLookup.open(word, cue.text)}
        />
        <WordPanel
          card={wordLookup.card}
          onClose={wordLookup.close}
          onToggleSave={wordLookup.toggleSave}
          onRetry={wordLookup.retry}
          onSpeak={wordLookup.speak}
        />
      </>
    );
  }

  it('looks up a long-pressed word and saves it to vocabulary', async () => {
    const { controller, platform } = await makeController();
    await render(<WordLookupHarness controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    await fireEvent(screen.getByText('Hello'), 'longPress');
    await waitFor(() => expect(screen.getByTestId('word-panel-meaning')).toBeTruthy());
    expect(platform.lookupWord).toHaveBeenCalledWith('Hello', 'Hello world', 'zh-CN');
    expect(screen.getByTestId('word-panel-word').props.children).toBe('Hello');
    expect(screen.getByText('你好')).toBeTruthy();
    expect(screen.getByTestId('word-panel-sentence-hit').props.children).toBe('Hello');
    await fireEvent.press(screen.getByTestId('word-panel-save'));
    await waitFor(() => expect(platform.toggleVocabularyWord).toHaveBeenCalled());
    expect(platform.toggleVocabularyWord).toHaveBeenCalledWith(
      expect.objectContaining({
        word: 'Hello',
        meaning: '你好',
        sentence: 'Hello world',
        videoId: 'vid',
        videoTitle: 'Title',
      }),
    );
    await fireEvent.press(screen.getAllByLabelText('关闭')[0]);
    await waitFor(() => expect(screen.queryByTestId('word-panel-meaning')).toBeNull());
  });

  it('shows a lookup error, retries, and ignores non-word tokens', async () => {
    const { controller, platform } = await makeController();
    platform.lookupWord.mockResolvedValueOnce({
      ok: false,
      error: new Error('offline'),
    } as never);
    await render(<WordLookupHarness controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    await fireEvent(screen.getByText('Hello'), 'longPress');
    await waitFor(() => expect(screen.getByTestId('word-panel-error')).toBeTruthy());
    expect(screen.getByTestId('word-panel-save').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('word-panel-save'));
    expect(platform.toggleVocabularyWord).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('word-panel-retry'));
    await waitFor(() => expect(screen.getByTestId('word-panel-meaning')).toBeTruthy());
    expect(platform.lookupWord).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('word-panel-save').props.accessibilityState.disabled).toBe(false);
  });

  it('looks up tokens that carry punctuation and accented words', async () => {
    const { controller, platform } = await makeController();
    function OpenHarness() {
      const wordLookup = usePlayerWordLookup(controller);
      return (
        <>
          <Pressable
            testID="open-punctuated"
            onPress={() => wordLookup.open('Hello!', 'Hello! world')}
          />
          <Pressable
            testID="open-accented"
            onPress={() => wordLookup.open('café', 'café au lait')}
          />
          <WordPanel
            card={wordLookup.card}
            onClose={wordLookup.close}
            onToggleSave={wordLookup.toggleSave}
            onRetry={wordLookup.retry}
            onSpeak={wordLookup.speak}
          />
        </>
      );
    }
    await render(<OpenHarness />);
    await fireEvent.press(screen.getByTestId('open-accented'));
    await waitFor(() => expect(screen.getByTestId('word-panel-meaning')).toBeTruthy());
    expect(platform.lookupWord).toHaveBeenCalledWith('café', 'café au lait', 'zh-CN');
    expect(screen.getByTestId('word-panel-word').props.children).toBe('café');
    await fireEvent.press(screen.getByTestId('open-punctuated'));
    await waitFor(() =>
      expect(platform.lookupWord).toHaveBeenCalledWith('Hello!', 'Hello! world', 'zh-CN'),
    );
    expect(screen.getByTestId('word-panel-word').props.children).toBe('Hello');
  });

  describe('splitSentenceHit', () => {
    it('splits the sentence around the looked-up word, case-insensitively', () => {
      expect(splitSentenceHit('Hello world', 'Hello')).toEqual([
        { text: 'Hello', hit: true },
        { text: ' world', hit: false },
      ]);
      expect(splitSentenceHit('Say HELLO twice', 'hello')).toEqual([
        { text: 'Say ', hit: false },
        { text: 'HELLO', hit: true },
        { text: ' twice', hit: false },
      ]);
      expect(splitSentenceHit('Hello!', 'Hello')).toEqual([
        { text: 'Hello', hit: true },
        { text: '!', hit: false },
      ]);
      expect(splitSentenceHit('', 'word')).toEqual([{ text: '', hit: false }]);
      expect(splitSentenceHit("don't stop", "don't")).toEqual([
        { text: "don't", hit: true },
        { text: ' stop', hit: false },
      ]);
    });

    it('renders POS tags, senses, examples and synonyms from rich data', async () => {
      const { controller, platform } = await makeController();
      platform.lookupWord.mockResolvedValueOnce({
        ok: true,
        value: {
          word: 'hello',
          lemma: 'hello',
          meaning: '你好',
          fromCache: false,
          phoneticUs: 'həˈloʊ',
          phoneticUk: 'həˈləʊ',
          tags: ['verb', '中考', 'verb'],
          senses: [
            {
              pos: 'verb',
              definition: 'to greet',
              example: 'Hello there!',
              synonyms: ['greet', 'salute'],
            },
            { pos: 'noun', definition: 'a greeting' },
          ],
          localHit: true,
          dataSource: 'mixed',
        },
      } as never);
      await render(<WordLookupHarness controller={controller} />);
      await act(async () => {
        send(controller, tickEvent({ timeSec: 0.5 }));
      });
      await fireEvent(screen.getByText('Hello'), 'longPress');
      await waitFor(() => expect(screen.getByTestId('word-panel-meaning')).toBeTruthy());

      expect(screen.getByTestId('word-panel-tags')).toBeTruthy();
      expect(screen.getAllByText('verb').length).toBeGreaterThan(0);
      expect(screen.getByText('中考')).toBeTruthy();
      expect(screen.getByTestId('word-panel-senses')).toBeTruthy();
      expect(screen.getByText('to greet')).toBeTruthy();
      expect(screen.getByText('“Hello there!”')).toBeTruthy();
      expect(screen.getByText('greet, salute')).toBeTruthy();
      expect(screen.getByText('a greeting')).toBeTruthy();
    });

    it('plays the US pronunciation audio through the audio player when a US audio URL exists', async () => {
      const { controller, platform } = await makeController();
      const audioMock = jest.requireMock('expo-audio') as {
        __audioPlayer: { replace: jest.Mock; play: jest.Mock; pause: jest.Mock };
      };
      const speechMock = jest.requireMock('expo-speech') as { speak: jest.Mock; stop: jest.Mock };
      platform.lookupWord.mockResolvedValueOnce({
        ok: true,
        value: {
          word: 'hello',
          lemma: 'hello',
          meaning: '你好',
          fromCache: false,
          phoneticUs: 'həˈloʊ',
          phoneticAudioUs: 'https://example.com/hello-us.mp3',
          phoneticAudioUk: 'https://example.com/hello-uk.mp3',
          senses: [{ pos: 'verb', definition: 'to greet' }],
        },
      } as never);
      await render(<WordLookupHarness controller={controller} />);
      await act(async () => {
        send(controller, tickEvent({ timeSec: 0.5 }));
      });
      await fireEvent(screen.getByText('Hello'), 'longPress');
      await waitFor(() => expect(screen.getByTestId('word-panel-speak-us')).toBeTruthy());

      audioMock.__audioPlayer.replace.mockClear();
      audioMock.__audioPlayer.play.mockClear();
      speechMock.speak.mockClear();
      await fireEvent.press(screen.getByTestId('word-panel-speak-us'));

      expect(audioMock.__audioPlayer.replace).toHaveBeenCalledWith({
        uri: 'https://example.com/hello-us.mp3',
      });
      expect(audioMock.__audioPlayer.play).toHaveBeenCalled();
      expect(speechMock.speak).not.toHaveBeenCalled();
    });

    it('falls back to system TTS with the accent language when no audio URL exists', async () => {
      const { controller, platform } = await makeController();
      const speechMock = jest.requireMock('expo-speech') as { speak: jest.Mock; stop: jest.Mock };
      platform.lookupWord.mockResolvedValueOnce({
        ok: true,
        value: {
          word: 'hello',
          lemma: 'hello',
          meaning: '你好',
          fromCache: false,
          phoneticUs: 'həˈloʊ',
          phoneticUk: 'həˈləʊ',
          senses: [{ pos: 'verb', definition: 'to greet' }],
        },
      } as never);
      await render(<WordLookupHarness controller={controller} />);
      await act(async () => {
        send(controller, tickEvent({ timeSec: 0.5 }));
      });
      await fireEvent(screen.getByText('Hello'), 'longPress');
      await waitFor(() => expect(screen.getByTestId('word-panel-speak-us')).toBeTruthy());

      speechMock.speak.mockClear();
      await fireEvent.press(screen.getByTestId('word-panel-speak-us'));
      expect(speechMock.speak).toHaveBeenCalledWith(
        'Hello',
        expect.objectContaining({ language: 'en-US' }),
      );
      await fireEvent.press(screen.getByTestId('word-panel-speak-uk'));
      expect(speechMock.speak).toHaveBeenLastCalledWith(
        'Hello',
        expect.objectContaining({ language: 'en-GB' }),
      );
    });

    it('does not crash when an old cache card lacks tags, senses or audio fields', async () => {
      const onSpeak = jest.fn();
      await render(
        <WordPanel
          card={{
            word: 'Hi',
            sentence: 'Hi there',
            loading: false,
            meaning: '嗨',
            saving: false,
            saved: false,
          }}
          onClose={jest.fn()}
          onToggleSave={jest.fn()}
          onRetry={jest.fn()}
          onSpeak={onSpeak}
        />,
      );
      expect(screen.getByTestId('word-panel-meaning')).toBeTruthy();
      expect(screen.queryByTestId('word-panel-tags')).toBeNull();
      expect(screen.queryByTestId('word-panel-senses')).toBeNull();
      expect(screen.queryByTestId('word-panel-speak-us')).toBeNull();
      expect(onSpeak).not.toHaveBeenCalled();
    });
  });

  it('fires onWordLongPress from cue tokens', async () => {
    const onWordLongPress = jest.fn();
    await render(
      <CueTokens
        cue={{
          start: 0,
          end: 2,
          text: 'Hello world',
          tokens: [
            { text: 'Hello', start: 0, end: 1 },
            { text: ' world', start: 1, end: 2 },
          ],
        }}
        currentTime={0.5}
        karaokeHighlight={false}
        vocabularyHighlight={false}
        vocabularyWords={new Set()}
        fontSize={20}
        color="#fff"
        fontWeight="500"
        onWordLongPress={onWordLongPress}
      />,
    );
    await fireEvent(screen.getByText('Hello'), 'longPress');
    expect(onWordLongPress).toHaveBeenCalledWith(
      'Hello',
      expect.objectContaining({ text: 'Hello world' }),
    );
  });
});

describe('player sheets and panels', () => {
  it('renders quality, rate and mode sheets', async () => {
    const { controller } = await makeController();
    await render(
      <Wrapper>
        <QualitySheet controller={controller} />
        <RateSheet controller={controller} />
        <ModeMenu controller={controller} />
      </Wrapper>,
    );
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'quality' });
    });
    expect(screen.getByTestId('quality-sheet')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('quality-option-auto'));
    expect(controller.getState().quality.manualPref).toBeNull();
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'rate' });
    });
    expect(screen.getByTestId('rate-sheet')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rate-option-1.5'));
    expect(controller.getState().rate).toBe(1.5);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'modeMenu' });
    });
    expect(screen.getByTestId('mode-menu')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mode-option-original'));
    expect(controller.getState().settings.subtitle.mode).toBe('original');
  });

  it('navigates the more panel and its subpanels', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'more' });
    });
    expect(screen.getByTestId('more-panel-main')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-entry-style'));
    expect(screen.getByTestId('more-panel-style')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-back'));
    expect(screen.getByTestId('more-panel-main')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-entry-listening'));
    expect(screen.getByTestId('more-panel-listening')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-back'));
    await fireEvent.press(screen.getByTestId('more-entry-scroll'));
    expect(screen.getByTestId('more-panel-scroll')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-back'));
    await fireEvent.press(screen.getByTestId('more-entry-export'));
    expect(screen.getByTestId('more-panel-export')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-back'));
    await fireEvent.press(screen.getByTestId('more-entry-sleep'));
    expect(screen.getByTestId('more-panel-sleep')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sleep-preset-5'));
    expect(controller.getState().sleepTimer.preset).toBe(5);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'more' });
    });
    await fireEvent.press(screen.getByTestId('more-entry-search'));
    expect(screen.getByTestId('more-panel-search')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-back'));
    await fireEvent.press(screen.getByTestId('more-entry-record'));
    expect(screen.getByTestId('more-panel-record')).toBeTruthy();
  });

  it('toggles settings from the more panel', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'more' });
    });
    await fireEvent.press(screen.getByTestId('more-toggle-translation'));
    expect(controller.getState().showTranslation).toBe(false);
    await fireEvent.press(screen.getByTestId('more-toggle-karaoke'));
    await fireEvent.press(screen.getByTestId('more-toggle-vocabulary'));
    await fireEvent.press(screen.getByTestId('more-toggle-gestures'));
    await fireEvent.press(screen.getByTestId('more-toggle-keep-awake'));
    await fireEvent.press(screen.getByTestId('more-toggle-hide-video'));
    await fireEvent.press(screen.getByTestId('more-toggle-hide-title'));
    await fireEvent.press(screen.getByTestId('more-retranslate'));
    await fireEvent.press(screen.getByTestId('more-share'));
    await fireEvent.press(screen.getByTestId('more-export-pdf'));
    await fireEvent.press(screen.getByTestId('more-favorite'));
    expect(controller.getState().sheets.main).toBe(true);
  });

  it('style panel steppers use the contract step and never leave the contract range', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'more' });
    });
    await fireEvent.press(screen.getByTestId('more-entry-style'));
    await waitFor(() => expect(screen.getByTestId('more-panel-style')).toBeTruthy());
    const subtitle = () => controller.getState().settings.subtitle;
    const decreaseLabel = playerT('common.decrease');
    const increaseLabel = playerT('common.increase');

    // fontSize: step 1, range 14–36（契约 SUBTITLE_APPEARANCE_RANGES）
    expect(subtitle().fontSize).toBe(20);
    await fireEvent.press(
      within(screen.getByTestId('style-font-size')).getByLabelText(increaseLabel),
    );
    expect(subtitle().fontSize).toBe(21);
    await fireEvent.press(
      within(screen.getByTestId('style-font-size')).getByLabelText(decreaseLabel),
    );
    expect(subtitle().fontSize).toBe(20);
    await act(async () => {
      controller.act({ kind: 'patchSettings', patch: { subtitle: { fontSize: 14 } } });
    });
    await fireEvent.press(
      within(screen.getByTestId('style-font-size')).getByLabelText(decreaseLabel),
    );
    expect(subtitle().fontSize).toBe(14);

    // landscapeFontSize: step 1, range 12–40
    await fireEvent.press(
      within(screen.getByTestId('style-landscape-font-size')).getByLabelText(decreaseLabel),
    );
    expect(subtitle().landscapeFontSize).toBe(23);

    // landscapePosition: step 0.05, range 0–1（渲染层另有 0.9 布局安全夹取，见 OverlaySubtitle）
    await fireEvent.press(
      within(screen.getByTestId('style-landscape-position')).getByLabelText(decreaseLabel),
    );
    expect(subtitle().landscapePosition).toBeCloseTo(0.95, 12);

    // backgroundOpacity: step 0.05, range 0–1，作用于视频上字幕文字底块（逐句稿无底块）
    await fireEvent.press(
      within(screen.getByTestId('style-background-opacity')).getByLabelText(decreaseLabel),
    );
    expect(subtitle().backgroundOpacity).toBeCloseTo(0.5, 12);
  });

  it('listening panel steppers use the contract step and never leave the contract range', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'more' });
    });
    await fireEvent.press(screen.getByTestId('more-entry-listening'));
    await waitFor(() => expect(screen.getByTestId('more-panel-listening')).toBeTruthy());
    const subtitle = () => controller.getState().settings.subtitle;
    const decreaseLabel = playerT('common.decrease');
    const increaseLabel = playerT('common.increase');

    // listeningFontSize: step 1, range 16–28
    await fireEvent.press(
      within(screen.getByTestId('listening-font-size')).getByLabelText(decreaseLabel),
    );
    expect(subtitle().listeningFontSize).toBe(19);

    // repeatCount: step 1, range 1–20
    await fireEvent.press(
      within(screen.getByTestId('listening-repeat-count')).getByLabelText(increaseLabel),
    );
    expect(subtitle().repeatCount).toBe(3);

    // repeatInterval: step 0.5, range 0–10
    await fireEvent.press(
      within(screen.getByTestId('listening-repeat-interval')).getByLabelText(increaseLabel),
    );
    expect(subtitle().repeatInterval).toBeCloseTo(1.5, 12);
  });
});

describe('player UI robustness (C-20 / C-26 / C-30)', () => {
  it('releases retry timer state when the transcript list unmounts', async () => {
    const { controller } = await makeController();
    const { unmount } = await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    unmount();
    await flush();
  });

  it('survives a captions reload and unmount without scheduling state updates', async () => {
    const { controller } = await makeController();
    const { unmount } = await render(<TranscriptList controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    await act(async () => {
      controller.dispatch({
        type: 'captions',
        event: { type: 'window', cueCount: 2, hasWordTiming: false },
      });
    });
    unmount();
    await flush();
  });

  it('VideoStage falls back to default tokens when the theme is unresolved', async () => {
    const { controller } = await makeController();
    await render(
      <PlayerThemeScope theme={null as never}>
        <VideoStage controller={controller} fullscreen={false} />
      </PlayerThemeScope>,
    );
    expect(await screen.findByTestId('video-stage')).toBeTruthy();
  });
});

describe('W7-19 a11y regression additions', () => {
  it('NoticeToast announces its message through the live region and keeps an alert label', async () => {
    const liveRegion = jest.requireMock('../../../app/a11y/liveRegion') as { announce: jest.Mock };
    liveRegion.announce.mockClear();
    const message = playerT('notices.favorited');
    await render(
      <NoticeToast tone="success" messageKey="notices.favorited" onDismiss={() => undefined} />,
    );
    expect(liveRegion.announce).toHaveBeenCalledWith(message);
    expect(screen.getByRole('alert').props.accessibilityLabel).toBe(message);
  });

  it('player header heading combines title and author in its accessible label', async () => {
    await render(
      <PlayerHeader
        title="Video title"
        author="Author"
        favorite={false}
        hideTitle={false}
        onBack={() => undefined}
        onToggleFavorite={() => undefined}
        onOpenMore={() => undefined}
      />,
    );
    expect(screen.getByRole('header').props.accessibilityLabel).toBe('Video title · Author');
  });

  it('fullscreen chrome heading exposes the video title', async () => {
    const { controller } = await makeController();
    await render(
      <FullscreenChrome
        controller={controller}
        onBack={() => undefined}
        positionAdjusting={false}
        onTogglePositionAdjusting={() => undefined}
      />,
    );
    expect(screen.getByRole('header').props.accessibilityLabel).toBe('Title');
  });

  it('precision card heading combines the card title and pass progress', async () => {
    const { controller } = await makeController();
    await render(<PrecisionCard controller={controller} />);
    await act(async () => {
      controller.act({ kind: 'precisionEnter', cueIndex: 0, range: { start: 0, end: 2 } });
    });
    const header = await screen.findByRole('header');
    expect(header.props.accessibilityLabel).toContain(playerT('precision.title'));
  });

  it('word panel marks the word head as a heading and labels the pronunciation buttons', async () => {
    const card: PlayerWordCardView = {
      word: 'hello',
      sentence: 'hello world',
      loading: false,
      saving: false,
      saved: false,
      meaning: '你好',
      phoneticUs: 'həˈloʊ',
      phoneticUk: 'həˈləʊ',
    };
    await render(
      <WordPanel
        card={card}
        onClose={() => undefined}
        onToggleSave={() => undefined}
        onRetry={() => undefined}
        onSpeak={() => undefined}
      />,
    );
    expect(screen.getByTestId('word-panel-word').props.accessibilityRole).toBe('header');
    expect(screen.getByTestId('word-panel-speak-us').props.accessibilityLabel).toBe(
      playerT('word.speakUs', { word: 'hello' }),
    );
    expect(screen.getByTestId('word-panel-speak-uk').props.accessibilityLabel).toBe(
      playerT('word.speakUk', { word: 'hello' }),
    );
  });

  it('word panel loading state exposes a progressbar with a label', async () => {
    const card: PlayerWordCardView = {
      word: 'hello',
      sentence: 'hello world',
      loading: true,
      saving: false,
      saved: false,
    };
    await render(
      <WordPanel
        card={card}
        onClose={() => undefined}
        onToggleSave={() => undefined}
        onRetry={() => undefined}
        onSpeak={() => undefined}
      />,
    );
    const indicator = findInstance(
      screen.getByTestId('word-panel-loading') as unknown as ReactTestInstance,
      (n) => n.props.accessibilityRole === 'progressbar',
    );
    expect(indicator).not.toBeNull();
    expect(indicator?.props.accessibilityLabel).toBe(playerT('word.loading'));
  });

  it('stage loading overlay exposes a labelled progressbar and the error overlay keeps a heading', async () => {
    const { controller } = await makeController();
    await render(<VideoStage controller={controller} fullscreen={false} />);
    const loadingIndicator = findInstance(
      screen.getByTestId('stage-loading') as unknown as ReactTestInstance,
      (n) => n.props.accessibilityRole === 'progressbar',
    );
    expect(loadingIndicator).not.toBeNull();
    expect(loadingIndicator?.props.accessibilityLabel).toBe(playerT('video.loading'));
    await act(async () => {
      send(controller, { v: 1, kind: 'ready' });
    });
    await act(async () => {
      send(controller, { v: 1, kind: 'problem', reason: 'video-error' });
    });
    expect(screen.getByRole('header')).toBeTruthy();
  });

  it('overlay subtitle row becomes an adjustable control only while the position is being dragged', async () => {
    const { controller } = await makeController();
    const { rerender } = await render(<OverlaySubtitle controller={controller} />);
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    const idle = screen.getByTestId('overlay-subtitle');
    expect(idle.props.accessibilityRole).toBeUndefined();
    expect(idle.props.accessibilityLabel).toContain('Hello world');
    await rerender(<OverlaySubtitle controller={controller} positionAdjusting />);
    const adjusting = screen.getByTestId('overlay-subtitle');
    expect(adjusting.props.accessibilityRole).toBe('adjustable');
    expect(adjusting.props.accessibilityLabel).toBe(playerT('landscape.subtitlePosition'));
  });

  it('progress rail exposes an adjustable seek control with a label and current value', async () => {
    const { controller } = await makeController();
    await render(<ProgressRail controller={controller} />);
    const control = findInstance(
      screen.getByTestId('progress-rail') as unknown as ReactTestInstance,
      (n) => n.props.accessibilityRole === 'adjustable',
    );
    expect(control).not.toBeNull();
    expect(control?.props.accessibilityLabel).toBe(playerT('progress.seek'));
    expect(control?.props.accessibilityValue.min).toBe(0);
    expect(control?.props.accessibilityValue.now).toBeGreaterThanOrEqual(0);
  });
});

type MockPanGestureHandlers = {
  onBegin: (event: { x?: number; translationY?: number }) => void;
  onUpdate: (event: { x?: number; translationY?: number }) => void;
  onEnd: () => void;
  onFinalize: () => void;
};

function mockGestureHandlers(): MockPanGestureHandlers {
  const registry = (
    globalThis as unknown as {
      __playerGestureRegistry: { current: { handlers: MockPanGestureHandlers } | null };
    }
  ).__playerGestureRegistry;
  expect(registry?.current).not.toBeNull();
  return registry.current!.handlers;
}

function mockGestureRegistry(): unknown {
  const registry = (
    globalThis as unknown as { __playerGestureRegistry: { current: unknown } | null }
  ).__playerGestureRegistry;
  return registry?.current ?? null;
}

function flattenGestures(gesture: { children?: unknown[] } | null): unknown[] {
  if (!gesture) return [];
  const children = Array.isArray(gesture.children) ? gesture.children : [];
  return [gesture, ...children.flatMap((child) => flattenGestures(child as never))];
}

describe('W11-B3 gesture migration', () => {
  it('progress rail previews during drag and commits on release', async () => {
    const { controller } = await makeController();
    const actSpy = jest.spyOn(controller, 'act');
    await render(<ProgressRail controller={controller} />);
    const gesture = mockGestureHandlers();
    gesture.onBegin({ x: 20 });
    expect(actSpy).toHaveBeenCalledWith(expect.objectContaining({ kind: 'seekPreview' }));
    gesture.onUpdate({ x: 30 });
    expect(actSpy).toHaveBeenCalledWith(expect.objectContaining({ kind: 'seekPreview' }));
    gesture.onEnd();
    expect(actSpy).toHaveBeenCalledWith(expect.objectContaining({ kind: 'seekCommit' }));
  });

  it('progress rail cancels preview when the gesture finalizes without commit', async () => {
    const { controller } = await makeController();
    const actSpy = jest.spyOn(controller, 'act');
    await render(<ProgressRail controller={controller} />);
    const gesture = mockGestureHandlers();
    gesture.onBegin({ x: 20 });
    gesture.onFinalize();
    expect(actSpy).toHaveBeenCalledWith(expect.objectContaining({ kind: 'seekCancel' }));
  });

  it('overlay subtitle drag reports a clamped position change while adjusting', async () => {
    const { controller } = await makeController();
    const onPositionChange = jest.fn();
    await render(
      <OverlaySubtitle
        controller={controller}
        positionAdjusting
        onPositionChange={onPositionChange}
      />,
    );
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    const overlay = screen.getByTestId('overlay-subtitle');
    overlay.props.onLayout({ nativeEvent: { layout: { height: 100 } } });
    const gesture = mockGestureHandlers();
    gesture.onUpdate({ translationY: 0.5 });
    expect(onPositionChange).toHaveBeenCalledWith(expect.any(Number));
    const reported = onPositionChange.mock.lastCall?.[0] as number;
    expect(reported).toBeGreaterThanOrEqual(0);
    expect(reported).toBeLessThanOrEqual(1);
  });
});

describe('W11-B3 runOnJS regression (真机 Worklets 崩溃修复)', () => {
  it('progress rail pan dispatches callbacks on the JS thread', async () => {
    const { controller } = await makeController();
    await render(<ProgressRail controller={controller} />);
    const gestures = flattenGestures(mockGestureRegistry() as never);
    expect(gestures.length).toBeGreaterThan(0);
    for (const gesture of gestures) {
      expect((gesture as { config: { runOnJS: boolean } }).config.runOnJS).toBe(true);
    }
  });

  it('gesture layer longPress / tap / movePan all run on the JS thread', async () => {
    const { controller } = await makeController();
    await render(
      <Wrapper>
        <GestureLayer controller={controller} enabled />
      </Wrapper>,
    );
    const gestures = flattenGestures(mockGestureRegistry() as never);
    // longPress + tap + movePan 三条独立手势，外加两个组合节点。
    expect(gestures.filter((g) => (g as { config: unknown }).config).length).toBeGreaterThanOrEqual(
      3,
    );
    for (const gesture of gestures) {
      const config = (gesture as { config: { runOnJS?: boolean } }).config;
      if (Object.keys(config).length === 0) continue;
      expect(config.runOnJS).toBe(true);
    }
  });

  it('overlay subtitle positionPan dispatches callbacks on the JS thread', async () => {
    const { controller } = await makeController();
    await render(
      <OverlaySubtitle
        controller={controller}
        positionAdjusting
        onPositionChange={() => undefined}
      />,
    );
    await act(async () => {
      send(controller, tickEvent({ timeSec: 0.5 }));
    });
    screen.getByTestId('overlay-subtitle').props.onLayout({
      nativeEvent: { layout: { height: 100 } },
    });
    const gestures = flattenGestures(mockGestureRegistry() as never);
    expect(gestures.length).toBeGreaterThan(0);
    for (const gesture of gestures) {
      expect((gesture as { config: { runOnJS: boolean } }).config.runOnJS).toBe(true);
    }
  });
});

describe('W11-B3 press feedback', () => {
  it('uses the shared 120–160ms press motion token with a single scale/opacity scale', () => {
    expect(PRESS_FEEDBACK.duration).toBeGreaterThanOrEqual(120);
    expect(PRESS_FEEDBACK.duration).toBeLessThanOrEqual(160);
    expect(PRESS_FEEDBACK_MS).toBe(PRESS_FEEDBACK.duration);
    expect(PRESS_FEEDBACK.scale).toBeGreaterThanOrEqual(0.96);
    expect(PRESS_FEEDBACK.scale).toBeLessThanOrEqual(0.97);
    expect(PRESS_FEEDBACK.opacity).toBeGreaterThan(0.8);
    expect(PRESS_FEEDBACK.opacity).toBeLessThan(1);
  });

  it('primitive buttons still fire onPress after the animated press wrapper', async () => {
    const onPress = jest.fn();
    await render(
      <Wrapper>
        <IconButton icon="play" label="Play" onPress={onPress} testID="fb-icon" />
        <TextButton label="Retry" onPress={onPress} testID="fb-text" />
        <Chip label="1.5x" onPress={onPress} testID="fb-chip" />
      </Wrapper>,
    );
    await fireEvent.press(screen.getByTestId('fb-icon'));
    await fireEvent.press(screen.getByTestId('fb-text'));
    await fireEvent.press(screen.getByTestId('fb-chip'));
    expect(onPress).toHaveBeenCalledTimes(3);
  });
});

describe('W11-B3 touch targets', () => {
  it('progress rail hit area reaches the 44pt minimum', () => {
    expect(RAIL_HIT_HEIGHT).toBeGreaterThanOrEqual(44);
  });

  it('search input caps font scale and match rows have a 44pt minimum height', async () => {
    const { controller } = await makeController();
    await render(<CaptionSearch controller={controller} onJump={() => undefined} />);
    const input = screen.getByTestId('caption-search-input');
    expect(input.props.maxFontSizeMultiplier).toBe(1.3);
    await fireEvent.changeText(input, 'second');
    await waitFor(() => expect(screen.getByTestId('search-match-1')).toBeTruthy(), {
      timeout: 2000,
    });
    const row = screen.getByTestId('search-match-1');
    const style = Array.isArray(row.props.style) ? row.props.style[0] : row.props.style;
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });

  it('cue token words carry a read-screen label with the sentence', async () => {
    await render(
      <CueTokens
        cue={{
          start: 0,
          end: 2,
          text: 'Hello world',
          tokens: [
            { text: 'Hello', start: 0, end: 1 },
            { text: ' world', start: 1, end: 2 },
          ],
        }}
        currentTime={0.5}
        karaokeHighlight={false}
        vocabularyHighlight={false}
        vocabularyWords={new Set()}
        fontSize={20}
        color="#fff"
        fontWeight="500"
        onWordLongPress={() => undefined}
      />,
    );
    const word = screen.getByText('Hello');
    expect(word.props.accessibilityRole).toBe('button');
    expect(word.props.accessibilityLabel).toBe('Hello · Hello world');
  });
});

describe('W11-B3 token and timer constants', () => {
  it('keeps sparse timer intervals in themed tokens', () => {
    expect(TIMERS.karaokeHighlight).toBe(100);
    expect(TIMERS.sleepCountdown).toBe(500);
    expect(TIMERS.sleepChip).toBe(1000);
  });

  it('hexWithAlpha overlays alpha on 6-digit hex and falls back for rgba', () => {
    expect(hexWithAlpha('#1A2B3C', 0.5)).toBe('rgba(26,43,60,0.5)');
    expect(hexWithAlpha('rgba(10,20,30,0.8)', 0.4)).toBe('rgba(10,20,30,0.4)');
  });

  it('exposes checkbox, switch knob and sheet dimension tokens', () => {
    expect(CHECKBOX_SIZE).toBe(24);
    expect(SWITCH_KNOB_SIZE).toBe(22);
    expect(SHEET_MAX_WIDTH).toBe(560);
  });
});

describe('W11-B3 roles and accessible states', () => {
  it('NoticeToast keeps the alert role and a tap-to-dismiss hint', async () => {
    await render(
      <Wrapper>
        <NoticeToast tone="info" messageKey="more.recordHint" onDismiss={() => undefined} />
      </Wrapper>,
    );
    const toast = screen.getByRole('alert');
    expect(toast.props.accessibilityHint).toBe(playerT('common.tapToDismiss'));
  });

  it('non-interactive chips expose no button role and no press handler', async () => {
    const onPress = jest.fn();
    await render(
      <Wrapper>
        <Chip label="1.25x" active interactive={false} onPress={onPress} />
      </Wrapper>,
    );
    const chip = screen.getByLabelText('1.25x');
    expect(chip.props.accessibilityRole).toBe('none');
    expect(chip.props.onPress).toBeUndefined();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('OptionRow forwards its hint as the accessibility hint', async () => {
    await render(
      <Wrapper>
        <OptionRow label="Rate" hint={playerT('common.open')} onPress={() => undefined} />
      </Wrapper>,
    );
    expect(screen.getByLabelText('Rate').props.accessibilityHint).toBe(playerT('common.open'));
  });

  it('TextButton reports its checked state to accessibility', async () => {
    await render(
      <Wrapper>
        <TextButton label="Stop" checked onPress={() => undefined} />
      </Wrapper>,
    );
    expect(screen.getByLabelText('Stop').props.accessibilityState.checked).toBe(true);
  });

  it('more panel navigation rows carry the open hint', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => {
      controller.act({ kind: 'openSheet', sheet: 'more' });
    });
    expect(screen.getByTestId('more-entry-rate').props.accessibilityHint).toBe(
      playerT('common.open'),
    );
  });
});

describe('W8-03 subtitle rendering and panel wiring', () => {
  it('S3: hides the on-video overlay when showOnVideo is off while the transcript stays readable', async () => {
    const { controller } = await makeController();
    await act(async () => {
      controller.act({ kind: 'patchSettings', patch: { subtitle: { showOnVideo: false } } });
    });
    await render(
      <Wrapper>
        <OverlaySubtitle controller={controller} />
        <TranscriptList controller={controller} />
      </Wrapper>,
    );
    await act(async () => send(controller, tickEvent({ timeSec: 0.5 })));
    expect(screen.queryByTestId('overlay-subtitle')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());
    expect(screen.getByTestId('transcript-row-0')).toBeTruthy();
  });

  it('S2: overlay text block carries the backgroundOpacity tint; opacity 0 leaves no block; transcript has no tint block', async () => {
    const { controller } = await makeController();
    await render(
      <Wrapper>
        <OverlaySubtitle controller={controller} />
        <TranscriptList controller={controller} />
      </Wrapper>,
    );
    await act(async () => send(controller, tickEvent({ timeSec: 0.5 })));
    await waitFor(() => expect(screen.getByTestId('overlay-subtitle')).toBeTruthy());
    const blocks = screen.getAllByTestId('overlay-line-block');
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(flattenStyle(block.props.style).backgroundColor).toContain('0.55');
    }
    await act(async () => {
      controller.act({ kind: 'patchSettings', patch: { subtitle: { backgroundOpacity: 0 } } });
    });
    for (const block of screen.getAllByTestId('overlay-line-block')) {
      expect(flattenStyle(block.props.style).backgroundColor).toBeUndefined();
    }
    const transcript = screen.getByTestId('transcript-list') as unknown as ReactTestInstance;
    const transcriptBlock = findInstance(
      transcript,
      (n) =>
        String(n.type) === 'Text' &&
        typeof flattenStyle(n.props.style).backgroundColor === 'string',
    );
    expect(transcriptBlock).toBeNull();
  });

  it('S5: edgeStyle none renders no shadow; shadow applies a theme scrim shadow on the overlay text', async () => {
    const { controller } = await makeController();
    await render(<OverlaySubtitle controller={controller} />);
    await act(async () => send(controller, tickEvent({ timeSec: 0.5 })));
    await waitFor(() => expect(screen.getByTestId('cue-tokens')).toBeTruthy());
    const noneText = findInstance(
      screen.getByTestId('overlay-subtitle') as unknown as ReactTestInstance,
      (n) => n.props.testID === 'cue-tokens',
    );
    expect(flattenStyle(noneText?.props.style).textShadowColor).toBeUndefined();

    await act(async () => {
      controller.act({ kind: 'patchSettings', patch: { subtitle: { edgeStyle: 'shadow' } } });
    });
    const shadowText = findInstance(
      screen.getByTestId('overlay-subtitle') as unknown as ReactTestInstance,
      (n) => n.props.testID === 'cue-tokens',
    );
    const shadow = flattenStyle(shadowText?.props.style);
    expect(shadow.textShadowColor).toBeTruthy();
    expect(shadow.textShadowRadius).toBeGreaterThan(0);
  });

  it('S6: overlay subtitle clamps to two lines; quick size presets patch the contract values', async () => {
    const { controller } = await makeController();
    await render(<OverlaySubtitle controller={controller} />);
    await act(async () => send(controller, tickEvent({ timeSec: 0.5 })));
    await waitFor(() => expect(screen.getByTestId('cue-tokens')).toBeTruthy());
    expect(screen.getByTestId('cue-tokens').props.numberOfLines).toBe(SUBTITLE_OVERLAY_MAX_LINES);

    await render(<MorePanel controller={controller} />);
    await act(async () => controller.act({ kind: 'openSheet', sheet: 'more' }));
    await fireEvent.press(screen.getByTestId('more-entry-style'));
    await waitFor(() => expect(screen.getByTestId('more-panel-style')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('style-font-size-quick-large'));
    expect(controller.getState().settings.subtitle.fontSize).toBe(26);
    await fireEvent.press(screen.getByTestId('style-landscape-font-size-quick-xlarge'));
    expect(controller.getState().settings.subtitle.landscapeFontSize).toBe(36);
  });

  it('S7: listening repeat quick presets patch the repeat count', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => controller.act({ kind: 'openSheet', sheet: 'more' }));
    await fireEvent.press(screen.getByTestId('more-entry-listening'));
    await waitFor(() => expect(screen.getByTestId('more-panel-listening')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('listening-repeat-quick-5'));
    expect(controller.getState().settings.subtitle.repeatCount).toBe(5);
    await fireEvent.press(screen.getByTestId('listening-repeat-quick-10'));
    expect(controller.getState().settings.subtitle.repeatCount).toBe(10);
    await fireEvent.press(screen.getByTestId('listening-font-size-quick-large'));
    expect(controller.getState().settings.subtitle.listeningFontSize).toBe(24);
  });

  it('S8: inactive transcript rows use theme ink; the active row keeps 700 weight and accent color', async () => {
    const { controller } = await makeController();
    await act(async () => {
      controller.act({
        kind: 'patchSettings',
        patch: { subtitle: { sentenceMode: 'whole' } },
      });
    });
    await render(<TranscriptList controller={controller} />);
    await act(async () => send(controller, tickEvent({ timeSec: 0.5 })));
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
  });

  it('Defect A: hidden video stage shows a tappable restore pill that brings the picture back', async () => {
    const { controller } = await makeController();
    await act(async () => {
      controller.act({ kind: 'patchSettings', patch: { subtitle: { hideVideo: true } } });
    });
    await render(<VideoStage controller={controller} fullscreen={false} />);
    await waitFor(() => expect(screen.getByTestId('stage-restore-video')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('stage-restore-video'));
    expect(controller.getState().settings.subtitle.hideVideo).toBe(false);
  });

  it('Defect B: portrait stage card no longer combines width 100% with a horizontal margin', async () => {
    const { controller } = await makeController();
    await render(<VideoStage controller={controller} fullscreen={false} />);
    const stage = screen.getByTestId('video-stage') as unknown as ReactTestInstance;
    const style = flattenStyle(stage.props.style);
    expect(style.marginHorizontal).toBeUndefined();
    expect(style.marginLeft).toBeUndefined();
    expect(style.marginRight).toBeUndefined();
  });

  it('D9: style panel exposes a translation weight row that patches translationWeight', async () => {
    const { controller } = await makeController();
    await render(<MorePanel controller={controller} />);
    await act(async () => controller.act({ kind: 'openSheet', sheet: 'more' }));
    await fireEvent.press(screen.getByTestId('more-entry-style'));
    await waitFor(() => expect(screen.getByTestId('more-panel-style')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('style-translation-weight-medium'));
    expect(controller.getState().settings.subtitle.translationWeight).toBe('medium');
  });
});
