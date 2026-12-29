import { MemorySubtitleFileSystem } from '../../../core/captions';
import { createManualClock, createMemoryKeyValueStore } from '../../../core/foundation';
import { AppError, type Result } from '../../../core/foundation';
import { DEFAULT_SETTINGS } from '../../../core/settings';
import type { TranslationService } from '../../../core/translate/translation';
import type {
  TranslationSession,
  TranslationSessionOptions,
} from '../../../core/translate/session/index';
import type { BridgeCommand, BridgeEvent } from '../../bridge/types';
import { createPlayerController, type BridgeCaptionRequest } from '../controller';
import type { BridgeSender, PlayerPlatform } from '../platform';
import type { RemoteCaptionResult } from '../captions';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const WATCH_URL = 'https://www.youtube.com/watch?v=vid';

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
    toggleCueFavorite: jest.fn(async (): Promise<'added' | 'removed' | 'limit'> => 'added'),
    record: jest.fn(async (_patch: { resumeAt?: number; videoId?: string }, _now?: number) => {}),
    loadVocabularyWords: jest.fn(async () => ['w:hello']),
    lookupWord: jest.fn(async () => ({
      ok: true as const,
      value: { word: 'hello', lemma: 'hello', meaning: '你好', fromCache: false },
    })),
    toggleVocabularyWord: jest.fn(
      async (): Promise<Result<'added' | 'removed' | 'limit', AppError>> => ({
        ok: true,
        value: 'added',
      }),
    ),
  };
}

function makeTranslation() {
  const options: TranslationSessionOptions[] = [];
  const session = {
    start: jest.fn(),
    setAnchor: jest.fn(),
    setPlaybackState: jest.fn(),
    stop: jest.fn(async () => {}),
    translateAll: jest.fn(async () => {}),
    getProgress: jest.fn(),
  };
  const raw = {
    translateCues: jest.fn((input: TranslationSessionOptions) => {
      options.push(input);
      return session as unknown as TranslationSession;
    }),
    consumeFallbackNotice: jest.fn(() => null),
    providerDisplayName: jest.fn((provider: string) => `name:${provider}`),
  };
  return { service: raw as unknown as TranslationService, raw, session, options };
}

function tickEvent(overrides: Partial<Extract<BridgeEvent, { kind: 'tick' }>> = {}) {
  return {
    v: 1 as const,
    kind: 'tick' as const,
    timeSec: 10,
    durationSec: 100,
    bufferedStart: 0,
    bufferedEnd: 30,
    playing: true,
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

function setup(
  overrides: {
    platform?: ReturnType<typeof makePlatform>;
    translation?: ReturnType<typeof makeTranslation>;
    loadRemote?: (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => Promise<RemoteCaptionResult>;
    startAt?: number;
    initialSettings?: typeof DEFAULT_SETTINGS;
  } = {},
) {
  const clock = createManualClock(1_000_000);
  const kv = createMemoryKeyValueStore();
  const files = new MemorySubtitleFileSystem();
  const platform = overrides.platform ?? makePlatform();
  const translation = overrides.translation ?? makeTranslation();
  const commands: BridgeCommand[] = [];
  const bridge: BridgeSender = {
    send: jest.fn((command: BridgeCommand) => {
      commands.push(command);
    }),
    reload: jest.fn(),
  };
  const controller = createPlayerController({
    videoId: 'vid',
    title: 'Title',
    author: 'Author',
    startAt: overrides.startAt ?? 0,
    window: { width: 400, height: 800 },
    qualityPref: 'auto',
    kv,
    files,
    translation: translation.service,
    platform: platform as unknown as PlayerPlatform,
    loadRemote: overrides.loadRemote ?? (async () => ({ ok: false, reason: 'no-captions' })),
    clock,
    logger: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      log: jest.fn(),
    } as never,
    initialSettings: overrides.initialSettings,
  });
  controller.setBridge(bridge);
  return { controller, clock, kv, files, platform, translation, bridge, commands };
}

function sendBridge(
  controller: ReturnType<typeof setup>['controller'],
  event: BridgeEvent,
  url = WATCH_URL,
) {
  controller.handleBridgeMessage(JSON.stringify(event), url);
}

describe('player controller startup', () => {
  it('loads settings, resume position, favorite and vocabulary on start', async () => {
    const platform = makePlatform();
    platform.loadResumeAt.mockResolvedValue(42);
    platform.isFavorite.mockResolvedValue(true);
    const { controller, clock } = setup({ platform });
    await controller.start();
    await flush();
    const state = controller.getState();
    expect(state.startAt).toBe(42);
    expect(state.favorite).toBe(true);
    expect(controller.getVocabulary().get().has('w:hello')).toBe(true);
    expect(platform.loadResumeAt).toHaveBeenCalledWith('vid');
    expect(platform.isFavorite).toHaveBeenCalledWith('vid');
    expect(platform.loadVocabularyWords).toHaveBeenCalled();
    expect(clock.pending()).toBeGreaterThan(0);
    await controller.start();
    expect(platform.loadResumeAt).toHaveBeenCalledTimes(1);
  });

  it('times out loading and probes the network', async () => {
    const platform = makePlatform();
    const { controller, clock } = setup({ platform });
    await controller.start();
    await flush();
    clock.advance(6000);
    await flush();
    expect(platform.probeNetwork).toHaveBeenCalled();
    expect(controller.getState().lifecycle).toEqual({
      phase: 'error',
      kind: 'offline',
      canRetry: true,
    });
    expect(controller.getState().translationOffline).toBe(true);
  });

  it('survives platform lookup failures', async () => {
    const platform = makePlatform();
    platform.loadResumeAt.mockRejectedValue(new Error('boom'));
    platform.isFavorite.mockRejectedValue(new Error('boom'));
    platform.loadVocabularyWords.mockRejectedValue(new Error('boom'));
    const { controller } = setup({ platform });
    await controller.start();
    await flush();
    expect(controller.getState().startAt).toBe(0);
    expect(controller.getState().favorite).toBe(false);
  });

  it('notifies subscribers on state changes and stops after unsubscribe', async () => {
    const { controller } = setup();
    const listener = jest.fn();
    const unsubscribe = controller.subscribe(listener);
    controller.act({ kind: 'play' });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    controller.act({ kind: 'pause' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('player controller bridge commands', () => {
  it('sends playback, seek, rate and quality commands', () => {
    const { controller, commands } = setup();
    controller.act({ kind: 'play' });
    controller.act({ kind: 'pause' });
    controller.act({ kind: 'toggle' });
    controller.act({ kind: 'seekCommit', target: 15 });
    controller.act({ kind: 'rate', rate: 1.5 });
    controller.act({ kind: 'setQuality', pref: 'hd1080' });
    controller.act({ kind: 'openSheet', sheet: 'quality' });
    controller.act({ kind: 'audioTrack', id: 'en-orig' });
    expect(commands.map((command) => command.cmd)).toEqual([
      'play',
      'pause',
      'toggle',
      'seek',
      'rate',
      'quality',
      'qualities',
      'audioTrack',
    ]);
    expect(commands[3]).toEqual({ v: 1, cmd: 'seek', toSec: 15 });
    expect(commands[4]).toEqual({ v: 1, cmd: 'rate', rate: 1.5 });
  });

  it('seeks to the resume position once the bridge is ready', async () => {
    const platform = makePlatform();
    platform.loadResumeAt.mockResolvedValue(42);
    const { controller, commands } = setup({ platform });
    await controller.start();
    await flush();
    sendBridge(controller, { v: 1, kind: 'ready' });
    expect(commands.some((command) => command.cmd === 'seek' && command.toSec === 42)).toBe(true);
    const before = commands.length;
    sendBridge(controller, { v: 1, kind: 'ready' });
    expect(commands.length).toBeGreaterThan(before);
    expect(commands.filter((command) => command.cmd === 'seek')).toHaveLength(2);
  });

  it('ignores bridge messages from disallowed hosts and malformed payloads', () => {
    const { controller } = setup();
    const before = controller.getState();
    controller.handleBridgeMessage(
      JSON.stringify({ v: 1, kind: 'ready' }),
      'https://evil.example/watch',
    );
    controller.handleBridgeMessage('not json', WATCH_URL);
    controller.handleBridgeMessage(JSON.stringify({ v: 1, kind: 'nope' }), WATCH_URL);
    expect(controller.getState()).toBe(before);
  });

  it('handles ready, tick, ad ticks and blocked events', () => {
    const { controller, clock } = setup();
    sendBridge(controller, { v: 1, kind: 'ready' });
    expect(controller.getState().lifecycle).toEqual({ phase: 'ready', paused: true });
    sendBridge(controller, tickEvent());
    expect(controller.getClock().get()).toBe(10);
    expect(controller.getBuffer().get()).toEqual({
      duration: 100,
      bufferedStart: 0,
      bufferedEnd: 30,
    });
    expect(controller.getState().playing).toBe(true);
    sendBridge(controller, tickEvent({ adPlaying: true, timeSec: 11 }));
    expect(controller.getState().adPlaying).toBe(true);
    expect(controller.getBuffer().get()).toEqual({ duration: 0, bufferedStart: 0, bufferedEnd: 0 });
    expect(controller.getClock().get()).toBe(10);
    sendBridge(controller, { v: 1, kind: 'blocked', host: 'x' });
    expect(controller.getState().lifecycle).toEqual({ phase: 'blocked' });
    clock.advance(1);
  });

  it('persists history on ticks and flushes on leave', async () => {
    const platform = makePlatform();
    const { controller, clock } = setup({ platform });
    sendBridge(controller, tickEvent({ timeSec: 10 }));
    expect(platform.record).toHaveBeenCalled();
    const patch = platform.record.mock.calls[0][0];
    expect(patch.videoId).toBe('vid');
    expect(patch.resumeAt).toBe(10);
    clock.advance(1000);
    controller.act({ kind: 'pause' });
    expect(platform.record.mock.calls.length).toBeGreaterThanOrEqual(2);
    controller.leave();
    await flush();
    expect(platform.lockOrientation).toHaveBeenCalledWith('portrait');
    expect(platform.setSystemBarsHidden).toHaveBeenCalledWith(false);
    expect(platform.setKeepAwake).toHaveBeenCalledWith(false);
  });

  it('reloads at a stalled seek target and exposes recovery init', () => {
    const { controller, clock } = setup();
    const reloads: string[] = [];
    controller.setOnReload((uri) => reloads.push(uri));
    sendBridge(controller, { v: 1, kind: 'seek-stalled', targetSec: 42.7, paused: true });
    expect(reloads).toHaveLength(1);
    expect(reloads[0]).toContain('t=42s');
    expect(controller.getReloadUri()).toBe(reloads[0]);
    const init = controller.getBridgeInit();
    expect(init.startPreset).toBe(true);
    expect(init.startAt).toBe(42);
    expect(init.startPaused).toBe(true);
    expect(init.gesturesEnabled).toBe(false);
    expect(init.qualityPref).toBe('auto');
    controller.act({ kind: 'retry' });
    expect(reloads).toHaveLength(2);
    expect(reloads[1]).toContain('watch?v=vid');
    expect(controller.getBridgeInit().startPreset).toBe(false);
    clock.advance(1);
  });

  it('handles webview errors and load lifecycle hooks', async () => {
    const platform = makePlatform();
    const { controller } = setup({ platform });
    controller.handleLoadStart();
    controller.handleLoadEnd();
    controller.handleWebViewError('net::ERR_FAILED');
    await flush();
    expect(controller.getState().lifecycle).toEqual({
      phase: 'error',
      kind: 'offline',
      canRetry: true,
    });
    expect(platform.probeNetwork).toHaveBeenCalled();
  });

  it('tracks app state and window resizes', () => {
    const { controller } = setup();
    controller.handleAppStateChanged(false);
    expect(controller.getState().appActive).toBe(false);
    expect(controller.getState().keepAwakeEnabled).toBe(false);
    controller.handleAppStateChanged(true);
    expect(controller.getState().appActive).toBe(true);
    controller.handleWindowResized(800, 400);
    expect(controller.getState().window).toEqual({ width: 800, height: 400 });
  });
});

describe('player controller fullscreen and system effects', () => {
  it('locks orientation and hides system bars when entering fullscreen', async () => {
    const platform = makePlatform();
    const { controller } = setup({ platform });
    controller.act({ kind: 'toggleFullscreen' });
    await flush();
    expect(platform.lockOrientation).toHaveBeenCalledWith('landscape');
    expect(platform.setSystemBarsHidden).toHaveBeenCalledWith(true);
    expect(controller.getState().fullscreen).toBe('landscape');
    controller.act({ kind: 'toggleFullscreen' });
    await flush();
    expect(platform.lockOrientation).toHaveBeenLastCalledWith('portrait');
    expect(controller.getState().fullscreen).toBe('portrait');
  });

  it('falls back to portrait when the orientation lock fails', async () => {
    const platform = makePlatform();
    platform.lockOrientation.mockResolvedValue(false);
    const { controller } = setup({ platform });
    controller.act({ kind: 'toggleFullscreen' });
    await flush();
    expect(controller.getState().fullscreen).toBe('portrait');
    expect(controller.getState().systemBarsHidden).toBe(false);
  });

  it('falls back to portrait when the orientation lock rejects', async () => {
    const platform = makePlatform();
    platform.lockOrientation.mockRejectedValue(new Error('nope'));
    const { controller } = setup({ platform });
    controller.act({ kind: 'toggleFullscreen' });
    await flush();
    expect(controller.getState().fullscreen).toBe('portrait');
  });

  it('hides controls after inactivity and clears notices', () => {
    const { controller, clock } = setup();
    controller.act({ kind: 'play' });
    clock.advance(3000);
    expect(controller.getState().controlsVisible).toBe(false);
    controller.act({ kind: 'startSleep', preset: 5 });
    expect(controller.getState().notice?.key).toBe('notices.sleepSet');
    clock.advance(2600);
    expect(controller.getState().notice).toBeNull();
    clock.advance(297400);
    expect(controller.getState().playing).toBe(false);
    expect(controller.getState().notice?.key).toBe('notices.sleepExpired');
  });

  it('patches settings through the settings store', async () => {
    const platform = makePlatform();
    const { controller } = setup({ platform });
    controller.act({ kind: 'patchSettings', patch: { keepAwake: false } });
    await flush();
    expect(controller.getState().settings.keepAwake).toBe(false);
    expect(controller.getState().keepAwakeEnabled).toBe(false);
    expect(platform.setKeepAwake).toHaveBeenCalledWith(false);
  });

  it('runs precision mode timers and exits cleanly', () => {
    const { controller, clock, commands } = setup();
    controller.act({ kind: 'precisionEnter', cueIndex: 0, range: { start: 1, end: 2 } });
    expect(commands.map((command) => command.cmd)).toEqual(['play', 'seek', 'pauseAt']);
    clock.advance(1000);
    expect(controller.getState().precision?.elapsedMs).toBe(1000);
    controller.act({ kind: 'precisionExit' });
    expect(controller.getState().precision).toBeNull();
    expect(commands.at(-1)).toEqual({ v: 1, cmd: 'pauseAt', endSec: -1 });
  });

  it('requests audio tracks after ready and switches to the preferred track', () => {
    const { controller, clock, commands } = setup();
    sendBridge(controller, { v: 1, kind: 'ready' });
    clock.advance(320);
    expect(commands.some((command) => command.cmd === 'audioTracks')).toBe(true);
    sendBridge(controller, {
      v: 1,
      kind: 'audio-tracks',
      tracks: [
        { id: 'en.4', name: 'English', lang: 'en' },
        { id: 'en-orig', name: 'Original', lang: 'en-US' },
      ],
      currentId: 'en.4',
    });
    expect(
      commands.some((command) => command.cmd === 'audioTrack' && command.id === 'en-orig'),
    ).toBe(true);
    expect(controller.getState().audioTracks).toHaveLength(2);
  });

  it('cancels drag and clears preview callbacks', () => {
    const { controller } = setup();
    const clearPreview = jest.fn();
    const cancelDrag = jest.fn();
    controller.setOnClearPreview(clearPreview);
    controller.setOnCancelDrag(cancelDrag);
    controller.act({ kind: 'seekCancel' });
    expect(clearPreview).toHaveBeenCalledTimes(1);
    sendBridge(controller, tickEvent({ adPlaying: true }));
    expect(cancelDrag).toHaveBeenCalledTimes(1);
  });
});

describe('player controller captions and translation', () => {
  it('requests captions through the bridge and loads the payload', async () => {
    const platform = makePlatform();
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [{ baseUrl: 'https://x' }], videoId: 'vid' });
    const { controller, commands } = setup({ platform, loadRemote });
    await controller.start();
    await flush();
    expect(commands.some((command) => command.cmd === 'captions')).toBe(true);
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [
        { start: 0, end: 2, text: 'Hello world' },
        { start: 2.5, end: 4, text: 'Second line' },
      ],
    });
    await flush();
    expect(controller.getState().captions).toMatchObject({ phase: 'ready', origin: 'browser' });
    expect(controller.getState().cueCount).toBe(2);
    sendBridge(controller, tickEvent({ timeSec: 0.5 }));
    await flush();
    expect(controller.getState().activeCueIndex).toBe(0);
    expect(platform.isCueFavorite).toHaveBeenCalledWith('vid', 0);
    expect(controller.readWindow()).not.toBeNull();
    expect(await controller.searchCaptions('second')).toHaveLength(1);
    expect(await controller.exportSubtitles('srt', 'original')).toContain('Hello world');
  });

  it('parses text caption payloads and rejects mismatched or empty payloads', async () => {
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller } = setup({ loadRemote });
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'other',
      source: 'timedtext',
      cues: [{ start: 0, end: 1, text: 'x' }],
    });
    await flush();
    expect(controller.getState().captions.phase).toBe('loading');
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      text: '1\n00:00:00,000 --> 00:00:02,000\nHello\n',
    });
    await flush();
    expect(controller.getState().captions).toMatchObject({ phase: 'ready' });
    expect(controller.getState().cueCount).toBe(1);
  });

  it('reports caption errors and timeouts', async () => {
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller, clock } = setup({ loadRemote });
    await controller.start();
    await flush();
    sendBridge(controller, { v: 1, kind: 'caption-error', videoId: 'vid', reason: 'x' });
    await flush();
    expect(controller.getState().captions).toEqual({
      phase: 'error',
      reason: 'unknown',
      canRetry: true,
    });
    controller.act({ kind: 'retryCaptions' });
    await flush();
    clock.advance(5000);
    await flush();
    expect(controller.getState().captions).toEqual({
      phase: 'error',
      reason: 'timeout',
      canRetry: true,
    });
  });

  it('reports no-captions when the payload is empty', async () => {
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller } = setup({ loadRemote });
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'x',
      cues: [],
    });
    await flush();
    expect(controller.getState().captions).toEqual({
      phase: 'error',
      reason: 'no-captions',
      canRetry: true,
    });
  });

  it('starts translation when captions are ready and forwards progress', async () => {
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller, translation } = setup({ loadRemote });
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [
        { start: 0, end: 2, text: 'Hello world' },
        { start: 2.5, end: 4, text: 'Second line' },
      ],
    });
    await flush();
    await flush();
    expect(translation.options).toHaveLength(1);
    translation.options[0].onProgress?.({
      cues: [
        { start: 0, end: 2, text: 'Hello world', translation: '你好世界' },
        { start: 2.5, end: 4, text: 'Second line' },
      ],
      provider: 'microsoft',
      phase: 'window',
      pending: true,
      translated: 1,
      total: 2,
    });
    expect(controller.getState().captions).toEqual({ phase: 'translating', pending: 1 });
    translation.options[0].onProgress?.({
      cues: [
        { start: 0, end: 2, text: 'Hello world', translation: '你好世界' },
        { start: 2.5, end: 4, text: 'Second line', translation: '第二行' },
      ],
      provider: 'microsoft',
      phase: 'done',
      pending: false,
      translated: 2,
      total: 2,
    });
    expect(controller.getState().captions).toMatchObject({ phase: 'ready' });
    translation.options[0].onError?.({ code: 'TIMEOUT' } as never, 'window');
    expect(controller.getState().captions).toEqual({ phase: 'partial', reason: 'TIMEOUT' });
  });

  it('handles cue-ended events with active cue ranges', async () => {
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller, commands } = setup({ loadRemote });
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [
        { start: 0, end: 2, text: 'Hello world' },
        { start: 2.5, end: 4, text: 'Second line' },
      ],
    });
    await flush();
    sendBridge(controller, tickEvent({ timeSec: 0.5 }));
    await flush();
    controller.act({ kind: 'toggleLoopSentence', range: { start: 0, end: 2 } });
    sendBridge(controller, { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 });
    await flush();
    expect(commands.filter((command) => command.cmd === 'seek').length).toBeGreaterThan(0);
  });

  it('shares exported subtitles and handles failures', async () => {
    const platform = makePlatform();
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller } = setup({ platform, loadRemote });
    expect(await controller.shareSubtitles('srt', 'original')).toBe(false);
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [{ start: 0, end: 2, text: 'Hello world' }],
    });
    await flush();
    expect(await controller.shareSubtitles('srt', 'original')).toBe(true);
    expect(platform.shareTextFile).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'Title.srt', mimeType: 'text/plain' }),
    );
    platform.shareTextFile.mockRejectedValueOnce(new Error('nope'));
    expect(await controller.shareSubtitles('vtt', 'bilingual')).toBe(false);
  });
});

describe('player controller platform actions', () => {
  it('toggles favorite and cue favorite with notices', async () => {
    const platform = makePlatform();
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller } = setup({ platform, loadRemote });
    controller.act({ kind: 'toggleFavorite' });
    await flush();
    expect(platform.toggleFavorite).toHaveBeenCalledWith('vid');
    expect(controller.getState().favorite).toBe(true);
    expect(controller.getState().notice?.key).toBe('notices.favorited');
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [{ start: 0, end: 2, text: 'Hello world' }],
    });
    await flush();
    sendBridge(controller, tickEvent({ timeSec: 0.5 }));
    await flush();
    controller.act({ kind: 'toggleCueFavorite' });
    await flush();
    expect(platform.toggleCueFavorite).toHaveBeenCalled();
    expect(controller.getState().cueFavorite).toBe(true);
    expect(controller.getState().notice?.key).toBe('notices.cueFavorited');
    platform.toggleCueFavorite.mockResolvedValueOnce('limit');
    controller.act({ kind: 'toggleCueFavorite' });
    await flush();
    expect(controller.getState().notice?.key).toBe('notices.cueFavoriteLimit');
  });

  it('handles share, external links, settings shortcuts and PDF export', async () => {
    const platform = makePlatform();
    const { controller } = setup({ platform });
    controller.act({ kind: 'share' });
    await flush();
    expect(platform.shareVideo).toHaveBeenCalledWith({ videoId: 'vid', title: 'Title' });
    platform.shareVideo.mockResolvedValueOnce(false);
    controller.act({ kind: 'share' });
    await flush();
    expect(controller.getState().notice?.key).toBe('notices.shareFailed');
    controller.act({ kind: 'openExternal', url: 'https://example.com' });
    controller.act({ kind: 'openExternalSettings', target: 'translation' });
    await flush();
    expect(platform.openExternal).toHaveBeenCalledWith('https://example.com');
    expect(platform.openExternalSettings).toHaveBeenCalledWith('translation');
    controller.act({ kind: 'exportPdf' });
    await flush();
    expect(platform.exportPdf).toHaveBeenCalled();
    expect(controller.getState().notice?.key).toBe('more.exportPdfSuccess');
    platform.exportPdf.mockResolvedValueOnce(false);
    controller.act({ kind: 'exportPdf' });
    await flush();
    expect(controller.getState().notice?.key).toBe('more.exportPdfFailedShort');
  });

  it('handles platform rejections without throwing', async () => {
    const platform = makePlatform();
    platform.shareVideo.mockRejectedValue(new Error('x'));
    platform.openExternal.mockRejectedValue(new Error('x'));
    platform.openExternalSettings.mockRejectedValue(new Error('x'));
    platform.exportPdf.mockRejectedValue(new Error('x'));
    platform.toggleFavorite.mockRejectedValue(new Error('x'));
    platform.setKeepAwake.mockRejectedValue(new Error('x'));
    platform.setSystemBarsHidden.mockRejectedValue(new Error('x'));
    const { controller } = setup({ platform });
    controller.act({ kind: 'share' });
    controller.act({ kind: 'openExternal', url: 'https://example.com' });
    controller.act({ kind: 'openExternalSettings', target: 'channel' });
    controller.act({ kind: 'exportPdf' });
    controller.act({ kind: 'toggleFavorite' });
    controller.act({ kind: 'toggleFullscreen' });
    await flush();
    expect(controller.getState().notice?.key).toBe('more.exportPdfFailedShort');
  });

  it('looks up words and toggles vocabulary entries with notices', async () => {
    const { controller, platform } = setup();
    const looked = await controller.lookupWord('Hello', 'Hello world', 'zh-CN');
    expect(platform.lookupWord).toHaveBeenCalledWith('Hello', 'Hello world', 'zh-CN');
    expect(looked.ok).toBe(true);
    if (looked.ok) expect(looked.value.meaning).toBe('你好');

    platform.lookupWord.mockRejectedValueOnce(new Error('boom'));
    const failed = await controller.lookupWord('Hello', 'Hello world', 'zh-CN');
    expect(failed.ok).toBe(false);

    const input = {
      word: 'hello',
      meaning: '你好',
      sentence: 'Hello world',
      videoId: 'vid',
      videoTitle: 'Title',
      now: 1_000_000,
    };
    platform.loadVocabularyWords.mockResolvedValueOnce(['w:hello']);
    const added = await controller.toggleVocabularyWord(input);
    expect(added.ok).toBe(true);
    expect(controller.getState().notice?.key).toBe('notices.wordSaved');
    expect(controller.getVocabulary().get().has('w:hello')).toBe(true);

    platform.toggleVocabularyWord.mockResolvedValueOnce({ ok: true, value: 'removed' });
    platform.loadVocabularyWords.mockResolvedValueOnce([]);
    await controller.toggleVocabularyWord(input);
    expect(controller.getState().notice?.key).toBe('notices.wordRemoved');
    expect(controller.getVocabulary().get().has('w:hello')).toBe(false);

    platform.toggleVocabularyWord.mockResolvedValueOnce({ ok: true, value: 'limit' });
    await controller.toggleVocabularyWord(input);
    expect(controller.getState().notice?.key).toBe('notices.wordLimit');

    platform.toggleVocabularyWord.mockResolvedValueOnce({
      ok: false,
      error: AppError.storage('nope'),
    });
    await controller.toggleVocabularyWord(input);
    expect(controller.getState().notice?.key).toBe('notices.wordSaveFailed');

    platform.toggleVocabularyWord.mockRejectedValueOnce(new Error('boom'));
    const rejected = await controller.toggleVocabularyWord(input);
    expect(rejected.ok).toBe(false);
    expect(controller.getState().notice?.key).toBe('notices.wordSaveFailed');
  });

  it('disposes timers and ignores events after leave', async () => {
    const { controller, clock, platform } = setup();
    controller.act({ kind: 'play' });
    expect(clock.pending()).toBeGreaterThan(0);
    controller.leave();
    await flush();
    expect(clock.pending()).toBe(0);
    const before = controller.getState();
    controller.act({ kind: 'pause' });
    sendBridge(controller, tickEvent());
    expect(controller.getState()).toBe(before);
    expect(platform.lockOrientation).toHaveBeenCalledWith('portrait');
    controller.dispose();
  });
});

describe('player controller webview crash recovery', () => {
  it('auto reloads once at the last position, then enters a retryable crash error', async () => {
    const { controller, clock } = setup();
    const reloads: string[] = [];
    controller.setOnReload((uri) => reloads.push(uri));
    await controller.start();
    await flush();
    sendBridge(controller, { v: 1, kind: 'ready' });
    sendBridge(controller, tickEvent({ timeSec: 42.5, playing: true }));
    expect(controller.getState().lifecycle.phase).toBe('ready');
    controller.handleWebViewTerminated('content-process');
    const reloaded = controller.getState();
    expect(reloaded.webviewCrash).toEqual({
      count: 1,
      lastAt: clock.now(),
      reason: 'content-process',
    });
    expect(reloaded.lifecycle).toEqual({ phase: 'loading' });
    expect(reloaded.reloadNonce).toBe(1);
    expect(reloads).toHaveLength(1);
    expect(reloads[0]).toContain('watch?v=vid');
    expect(controller.getBridgeInit().startAt).toBe(42.5);
    expect(controller.getBridgeInit().startPaused).toBe(false);
    clock.advance(1000);
    controller.handleWebViewTerminated('render-process');
    expect(controller.getState().lifecycle).toEqual({
      phase: 'error',
      kind: 'crashed',
      canRetry: true,
      code: 'render-process',
    });
    expect(controller.getState().problem).toEqual({
      kind: 'crashed',
      retryable: true,
      code: 'render-process',
    });
    expect(reloads).toHaveLength(1);
    controller.act({ kind: 'retry' });
    expect(controller.getState().lifecycle).toEqual({ phase: 'loading' });
    expect(controller.getState().webviewCrash.count).toBe(0);
    expect(controller.getState().reloadTarget).toBeNull();
    expect(controller.getState().reloadNonce).toBe(2);
    expect(reloads).toHaveLength(2);
    controller.dispose();
  });

  it('auto reloads while paused and preserves the paused position', async () => {
    const { controller } = setup();
    await controller.start();
    await flush();
    sendBridge(controller, { v: 1, kind: 'ready' });
    controller.handleWebViewTerminated('content-process');
    const init = controller.getBridgeInit();
    expect(init.startPaused).toBe(true);
    expect(init.startPreset).toBe(true);
    controller.dispose();
  });
});

describe('player controller lifecycle cleanup (W6-14a)', () => {
  it('starts a fresh session with every retry counter reset', () => {
    const { controller } = setup();
    const state = controller.getState();
    expect(state.seekRecovery).toEqual({ target: -1, count: 0, at: 0 });
    expect(state.webviewCrash).toEqual({ count: 0, lastAt: 0, reason: null });
    expect(state.bridgeErrorStreak).toEqual({ code: null, count: 0, lastAt: 0 });
    expect(state.audioTracksAttempts).toBe(0);
  });

  it('leave() is idempotent and detaches reload / preview / drag callbacks', () => {
    const { controller } = setup();
    const onReload = jest.fn();
    const clearPreview = jest.fn();
    const cancelDrag = jest.fn();
    controller.setOnReload(onReload);
    controller.setOnClearPreview(clearPreview);
    controller.setOnCancelDrag(cancelDrag);
    controller.act({ kind: 'seekCancel' });
    expect(clearPreview).toHaveBeenCalledTimes(1);
    controller.leave();
    expect(() => controller.leave()).not.toThrow();
    controller.act({ kind: 'seekCancel' });
    sendBridge(controller, tickEvent({ adPlaying: true }));
    expect(clearPreview).toHaveBeenCalledTimes(1);
    expect(cancelDrag).not.toHaveBeenCalled();
    expect(onReload).not.toHaveBeenCalled();
    controller.dispose();
  });

  it('disposes the captions coordinator when dispose() is called directly', async () => {
    const loadRemote = async (
      request: (input: BridgeCaptionRequest) => Promise<RemoteCaptionResult>,
    ) => request({ lang: 'en', tracks: [], videoId: 'vid' });
    const { controller, translation } = setup({ loadRemote });
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [{ start: 0, end: 2, text: 'Hello world' }],
    });
    await flush();
    controller.dispose();
    await flush();
    expect(translation.session.stop).toHaveBeenCalled();
    expect(controller.getCaptions().getWindow()).toBeNull();
  });

  it('drops a cue-ended payload that resolves after dispose', async () => {
    const { controller } = setup();
    await controller.start();
    await flush();
    const before = controller.getState();
    controller.dispose();
    sendBridge(controller, { v: 1, kind: 'cue-ended', timeSec: 2, cueEndSec: 2 });
    await flush();
    expect(controller.getState()).toBe(before);
  });

  it('does not share exported subtitles after dispose', async () => {
    const { controller, platform } = setup();
    await controller.start();
    await flush();
    sendBridge(controller, {
      v: 1,
      kind: 'caption-payload',
      videoId: 'vid',
      source: 'timedtext',
      lang: 'en',
      cues: [{ start: 0, end: 2, text: 'Hello world' }],
    });
    await flush();
    controller.dispose();
    const shared = await controller.shareSubtitles('srt', 'original');
    expect(shared).toBe(false);
    expect(platform.shareTextFile).not.toHaveBeenCalled();
  });
});
