import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { MemorySubtitleFileSystem } from '../../../core/captions';
import { createManualClock, createMemoryKeyValueStore } from '../../../core/foundation';
import { DEFAULT_SETTINGS } from '../../../core/settings';
import type { TranslationService } from '../../../core/translate/translation';
import type { TranslationSession } from '../../../core/translate/session/index';
import type { RawCue } from '../../../core/youtube';
import type { BridgeEvent } from '../../bridge/types';
import { createPlayerController, type PlayerController } from '../../state/controller';
import { A11Y_ROLES } from '../../../app/a11y/roles';
import { playerT } from '../../i18n';
import { PortraitBody } from '../../PlayerScreen';
import { BottomActions } from '../BottomActions';
import { MorePanel } from '../MorePanel';
import { PlayerHeader } from '../PlayerHeader';
import { ProgressRail } from '../ProgressRail';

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

jest.mock('expo-image', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Image: View };
});

jest.mock('expo-linear-gradient', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { LinearGradient: View };
});

jest.mock('expo-print', () => ({
  printAsync: jest.fn(),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-screen-orientation', () => ({
  lockAsync: jest.fn(async () => undefined),
  unlockAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-keep-awake', () => ({
  activateKeepAwake: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));

jest.mock('expo-navigation-bar', () => ({
  setNavigationBarAsync: jest.fn(async () => undefined),
}));

jest.mock('../../../app/a11y/liveRegion', () => ({
  announce: jest.fn(),
}));

jest.mock('../../bridge/webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockWebView = React.forwardRef(function MockWebView(
    props: { uri: string; onMessage?: () => void },
    ref: React.Ref<{ injectJavaScript: () => void; reload: () => void }>,
  ) {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: () => undefined,
      reload: () => undefined,
    }));
    return React.createElement(MockView, { testID: 'mock-webview', accessibilityLabel: props.uri });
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

function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return style as Record<string, unknown>;
}

function flattenInstances(node: unknown, out: unknown[] = []): ReactTestInstance[] {
  const instance = node as ReactTestInstance;
  out.push(instance);
  for (const child of instance.children ?? []) {
    if (typeof child === 'string') continue;
    flattenInstances(child, out);
  }
  return out as ReactTestInstance[];
}

describe('W9-02 竖屏 Trancy 重排', () => {
  describe('顶栏精简', () => {
    it('只保留返回、收藏、更多三个动作，不再渲染倍速/分享圆钮', async () => {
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

      expect(screen.getByTestId('player-back')).toBeTruthy();
      expect(screen.getByTestId('player-favorite')).toBeTruthy();
      expect(screen.getByTestId('player-more')).toBeTruthy();
      expect(screen.queryByTestId('action-rate')).toBeNull();
      expect(screen.queryByTestId('player-share')).toBeNull();

      await fireEvent.press(screen.getByTestId('player-favorite'));
      expect(onToggleFavorite).toHaveBeenCalled();
      await fireEvent.press(screen.getByTestId('player-more'));
      expect(onOpenMore).toHaveBeenCalled();
    });

    it('顶栏动作触达尺寸 ≥44，背景为轻量 plain 风格', async () => {
      await render(
        <PlayerHeader
          title="Video title"
          author="Author"
          favorite={false}
          hideTitle={false}
          onBack={jest.fn()}
          onToggleFavorite={jest.fn()}
          onOpenMore={jest.fn()}
        />,
      );
      for (const id of ['player-back', 'player-favorite', 'player-more']) {
        const node = screen.getByTestId(id);
        const style = flattenStyle(node.props.style);
        expect(Number(style.width)).toBeGreaterThanOrEqual(44);
        expect(Number(style.height)).toBeGreaterThanOrEqual(44);
        expect(style.backgroundColor).toBeFalsy();
      }
    });
  });

  describe('竖屏主体结构', () => {
    it('逐句稿位于中间可滚动区，进度条与底部控制位于固定底栏', async () => {
      const { controller } = await makeController();
      await render(
        <PortraitBody controller={controller} onWordLongPress={jest.fn()} showTranscriptSetting />,
      );
      await act(async () => send(controller, tickEvent()));
      await waitFor(() => expect(screen.getByTestId('transcript-list')).toBeTruthy());

      const middle = screen.getByTestId('player-middle');
      const bottom = screen.getByTestId('player-bottom-chrome');
      within(middle).getByTestId('transcript-list');
      within(bottom).getByTestId('progress-rail');
      within(bottom).getByTestId('bottom-actions');

      const siblings = (middle.parent?.children ?? []) as unknown as ReactTestInstance[];
      expect(siblings.indexOf(middle as unknown as ReactTestInstance)).toBeLessThan(
        siblings.indexOf(bottom as unknown as ReactTestInstance),
      );
    });

    it('精听卡激活时位于中间区，不挤占固定底栏', async () => {
      const { controller } = await makeController();
      await render(
        <PortraitBody controller={controller} onWordLongPress={jest.fn()} showTranscriptSetting />,
      );
      await act(async () => {
        controller.act({
          kind: 'precisionEnter',
          cueIndex: 0,
          range: { start: 0, end: 2 },
        });
      });

      const middle = screen.getByTestId('player-middle');
      const bottom = screen.getByTestId('player-bottom-chrome');
      within(middle).getByTestId('precision-card');
      expect(within(bottom).queryByTestId('precision-card')).toBeNull();
    });
  });

  describe('底部控制可达性', () => {
    it('主控制行与四个功能图标全部可达', async () => {
      const { controller } = await makeController();
      await render(<BottomActions controller={controller} />);
      const ids = [
        'action-loop',
        'action-prev',
        'action-play',
        'action-next',
        'action-fullscreen',
        'action-translation',
        'action-mode',
        'action-precision',
        'action-quality',
      ];
      for (const id of ids) {
        expect(screen.getByTestId(id)).toBeTruthy();
      }
    });

    it('循环单句读屏标签对齐动作并播报选中态（不再误用句子模式标签）', async () => {
      const { controller } = await makeController();
      await render(<BottomActions controller={controller} />);
      const offLabel = `${playerT('actions.loopSentence')} · ${playerT('common.off')}`;
      expect(screen.getByTestId('action-loop').props.accessibilityLabel).toBe(offLabel);

      await act(async () => {
        controller.act({ kind: 'toggleLoopSentence', range: { start: 0, end: 2 } });
      });
      const onLabel = `${playerT('actions.loopSentence')} · ${playerT('common.on')}`;
      expect(screen.getByTestId('action-loop').props.accessibilityLabel).toBe(onLabel);
      expect(screen.getByTestId('action-loop').props.accessibilityState.selected).toBe(true);
    });

    it('底部功能图标触达 ≥44', async () => {
      const { controller } = await makeController();
      await render(<BottomActions controller={controller} />);
      for (const id of [
        'action-translation',
        'action-mode',
        'action-precision',
        'action-quality',
      ]) {
        const style = flattenStyle(screen.getByTestId(id).props.style);
        expect(Number(style.width)).toBeGreaterThanOrEqual(44);
        expect(Number(style.height)).toBeGreaterThanOrEqual(44);
      }
    });

    it('compact 全屏模式回归：控制行与进度条仍可用', async () => {
      const { controller } = await makeController();
      await render(<BottomActions controller={controller} compact />);
      expect(screen.getByTestId('bottom-actions')).toBeTruthy();
      for (const id of ['action-play', 'action-prev', 'action-next', 'action-fullscreen']) {
        expect(screen.getByTestId(id)).toBeTruthy();
      }
    });

    it('compact 进度条回归可渲染', async () => {
      const { controller } = await makeController();
      await render(<ProgressRail controller={controller} compact />);
      expect(screen.getByTestId('progress-rail')).toBeTruthy();
    });
  });

  describe('进度条顺序', () => {
    it('轨道在上、时间读数在下（左右分布）', async () => {
      const { controller } = await makeController();
      await render(<ProgressRail controller={controller} />);
      const rail = screen.getByTestId('progress-rail');
      const flat = flattenInstances(rail);
      const trackIdx = flat.findIndex(
        (node) => node.props.accessibilityRole === A11Y_ROLES.adjustable,
      );
      expect(trackIdx).toBeGreaterThanOrEqual(0);
      const timeIdx = flat.findIndex(
        (node) =>
          typeof node.props.children === 'string' && /^\d{1,2}:\d{2}/.test(node.props.children),
      );
      expect(timeIdx).toBeGreaterThan(trackIdx);
    });
  });

  describe('更多面板倍速入口', () => {
    it('倍速行打开倍速面板，顶栏移除后倍速仍可达', async () => {
      const { controller } = await makeController();
      await render(<MorePanel controller={controller} />);
      await act(async () => controller.act({ kind: 'openSheet', sheet: 'more' }));
      await fireEvent.press(screen.getByTestId('more-entry-rate'));
      expect(controller.getState().sheets.rate).toBe(true);
    });
  });
});
