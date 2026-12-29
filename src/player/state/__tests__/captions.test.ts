import { MemorySubtitleFileSystem, type SubtitleFileSystem } from '../../../core/captions';
import { createMemoryKeyValueStore } from '../../../core/foundation';
import { DEFAULT_SETTINGS, applySettingsPatch } from '../../../core/settings';
import type { TranslationService } from '../../../core/translate/translation';
import type {
  TranslationSession,
  TranslationSessionOptions,
} from '../../../core/translate/session/index';
import type { RawCue } from '../../../core/youtube';
import {
  createCaptionCoordinator,
  type CaptionCoordinatorEvents,
  type RemoteCaptionResult,
} from '../captions';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const CUES: RawCue[] = [
  { start: 0, end: 2, text: 'Hello world' },
  {
    start: 2.5,
    end: 4,
    text: 'Second line',
    tokens: [
      { text: 'Second', start: 2.5, end: 3 },
      { text: 'line', start: 3, end: 4 },
    ],
  },
  { start: 10, end: 12, text: 'Far away' },
];

function makeEvents() {
  const captions: CaptionCoordinatorEvents['onCaptions'] extends (event: infer E) => void
    ? E[]
    : never[] = [];
  const progress: { pending: number; translated: number; total: number }[] = [];
  const errors: { scope: string; reason: string }[] = [];
  const fallbacks: { from: string; to: string; reason: string }[] = [];
  const events: CaptionCoordinatorEvents = {
    onCaptions: (event) => captions.push(event),
    onTranslationProgress: (value) => progress.push(value),
    onTranslationError: (scope, reason) => errors.push({ scope, reason }),
    onTranslationFallback: (notice) => fallbacks.push(notice),
  };
  return { events, captions, progress, errors, fallbacks };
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
    consumeFallbackNotice: jest.fn((): { from: string; to: string; reason: string } | null => null),
    providerDisplayName: jest.fn((provider: string) => `name:${provider}`),
  };
  return { service: raw as unknown as TranslationService, raw, session, options };
}

function makeCoordinator(
  overrides: {
    files?: SubtitleFileSystem;
    kv?: ReturnType<typeof createMemoryKeyValueStore>;
    translation?: ReturnType<typeof makeTranslation>;
    loadRemote?: () => Promise<RemoteCaptionResult>;
    settings?: typeof DEFAULT_SETTINGS;
    events?: ReturnType<typeof makeEvents>;
  } = {},
) {
  const files = overrides.files ?? new MemorySubtitleFileSystem();
  const kv = overrides.kv ?? createMemoryKeyValueStore();
  const translation = overrides.translation ?? makeTranslation();
  const events = overrides.events ?? makeEvents();
  const settings = overrides.settings ?? DEFAULT_SETTINGS;
  const loadRemote =
    overrides.loadRemote ??
    (async (): Promise<RemoteCaptionResult> => ({
      ok: true,
      cues: CUES,
      trackKey: 'en:provider',
      origin: 'provider',
    }));
  const coordinator = createCaptionCoordinator({
    videoId: 'vid',
    title: 'Title',
    files,
    kv,
    translation: translation.service,
    getSettings: () => settings,
    loadRemote,
    events: events.events,
  });
  return { coordinator, files, kv, translation, events, loadRemote };
}

describe('caption coordinator loading', () => {
  it('loads remote cues, caches them and emits ready', async () => {
    const { coordinator, events, files } = makeCoordinator();
    await coordinator.load(false);
    expect(events.captions.map((event) => event.type)).toEqual(['loadStart', 'loadStart', 'ready']);
    expect(events.captions[0]).toEqual({ type: 'loadStart', source: 'cache' });
    expect(events.captions[1]).toEqual({ type: 'loadStart', source: 'remote' });
    expect(events.captions[2]).toEqual({
      type: 'ready',
      trackKey: 'en:provider',
      origin: 'provider',
      cueCount: 3,
      hasWordTiming: true,
    });
    expect(coordinator.getStore().size).toBe(3);
    expect((files as MemorySubtitleFileSystem).keys().some((key) => key.startsWith('cache/'))).toBe(
      true,
    );
  });

  it('serves a cached subtitle on the next load', async () => {
    const files = new MemorySubtitleFileSystem();
    const kv = createMemoryKeyValueStore();
    const first = makeCoordinator({ files, kv });
    await first.coordinator.load(false);
    const second = makeCoordinator({ files, kv });
    await second.coordinator.load(false);
    expect(second.events.captions.map((event) => event.type)).toEqual(['loadStart', 'ready']);
    expect(second.events.captions[1]).toMatchObject({
      type: 'ready',
      origin: 'cached',
      trackKey: 'en:provider',
      cueCount: 3,
    });
    expect(second.coordinator.getStore().size).toBe(3);
  });

  it('reports remote failures and empty captions', async () => {
    const failed = makeCoordinator({
      loadRemote: async () => ({ ok: false, reason: 'offline' }),
    });
    await failed.coordinator.load(false);
    expect(failed.events.captions.at(-1)).toEqual({ type: 'error', reason: 'offline' });
    const empty = makeCoordinator({
      loadRemote: async () => ({ ok: true, cues: [], trackKey: 'k', origin: 'browser' }),
    });
    await empty.coordinator.load(false);
    expect(empty.events.captions.at(-1)).toEqual({ type: 'error', reason: 'no-captions' });
  });

  it('reports a parse error when the store cannot open', async () => {
    const memory = new MemorySubtitleFileSystem();
    const files: SubtitleFileSystem = {
      create: async (key) => {
        if (!key.startsWith('cache/')) throw new Error('disk full');
        return memory.create(key);
      },
      open: (key) => memory.open(key),
      delete: (key) => memory.delete(key),
      exists: (key) => memory.exists(key),
    };
    const { coordinator, events } = makeCoordinator({ files });
    await coordinator.load(false);
    expect(events.captions.at(-1)).toEqual({ type: 'error', reason: 'parse' });
  });

  it('ignores concurrent non-forced loads and supports forced reloads', async () => {
    const resolvers: ((result: RemoteCaptionResult) => void)[] = [];
    let calls = 0;
    const { coordinator, events } = makeCoordinator({
      loadRemote: () => {
        calls += 1;
        return new Promise<RemoteCaptionResult>((resolve) => {
          resolvers.push(resolve);
        });
      },
    });
    const first = coordinator.load(false);
    await flush();
    await coordinator.load(false);
    expect(calls).toBe(1);
    const forced = coordinator.load(true);
    await flush();
    expect(calls).toBe(2);
    resolvers[1]({ ok: true, cues: CUES.slice(0, 1), trackKey: 'k2', origin: 'provider' });
    await forced;
    expect(events.captions.at(-1)).toMatchObject({ type: 'ready', trackKey: 'k2', cueCount: 1 });
    resolvers[0]({ ok: true, cues: CUES, trackKey: 'k', origin: 'provider' });
    await first;
    expect(coordinator.getStore().size).toBe(1);
  });

  it('does nothing after dispose', async () => {
    const { coordinator, events } = makeCoordinator();
    await coordinator.dispose();
    await coordinator.load(false);
    expect(events.captions).toHaveLength(0);
    expect(await coordinator.syncToTime(1)).toBeNull();
    expect(await coordinator.readWindow(1)).toBeNull();
    await coordinator.dispose();
  });

  it('discards an older racing readWindow once a newer read wins', async () => {
    const { coordinator } = makeCoordinator();
    await coordinator.load(false);
    const [first, second] = await Promise.all([
      coordinator.readWindow(1),
      coordinator.readWindow(1),
    ]);
    expect(first === null || second === null).toBe(true);
    expect(first ?? second).not.toBeNull();
  });
});

describe('caption coordinator translation', () => {
  it('starts a translation session over the full store and streams progress', async () => {
    const { coordinator, translation, events } = makeCoordinator();
    await coordinator.load(false);
    coordinator.startTranslation();
    await flush();
    expect(translation.options).toHaveLength(1);
    const options = translation.options[0];
    expect(options.videoId).toBe('vid');
    expect(options.trackKey).toBe('subtitles/vid.ndjson');
    expect(options.contextTitle).toBe('Title');
    expect(options.from).toBe(DEFAULT_SETTINGS.sourceLang);
    expect(options.to).toBe(DEFAULT_SETTINGS.targetLang);
    expect(options.cues).toHaveLength(3);
    expect(translation.session.start).toHaveBeenCalled();
    expect(translation.session.setPlaybackState).toHaveBeenCalledWith({
      playing: false,
      foreground: true,
      ad: false,
      seeking: false,
    });
    coordinator.startTranslation();
    await flush();
    expect(translation.options).toHaveLength(1);
    options.onProgress?.({
      cues: [
        { start: 0, end: 2, text: 'Hello world', translation: '你好世界' },
        { start: 2.5, end: 4, text: 'Second line' },
        { start: 10, end: 12, text: 'Far away' },
      ],
      provider: 'microsoft',
      phase: 'window',
      pending: true,
      translated: 1,
      total: 3,
    });
    expect(events.progress.at(-1)).toEqual({ pending: 2, translated: 1, total: 3 });
    expect(events.captions.at(-1)).toEqual({ type: 'window', cueCount: 3, hasWordTiming: true });
    translation.raw.consumeFallbackNotice.mockReturnValueOnce({
      from: 'deepseek',
      to: 'microsoft',
      reason: 'cooling',
    });
    options.onProgress?.({
      cues: [],
      provider: 'microsoft',
      phase: 'window',
      pending: false,
      translated: 3,
      total: 3,
    });
    expect(events.progress.at(-1)).toEqual({ pending: 0, translated: 3, total: 3 });
    expect(events.fallbacks.at(-1)).toEqual({
      from: 'name:deepseek',
      to: 'name:microsoft',
      reason: 'cooling',
    });
    translation.raw.consumeFallbackNotice.mockReturnValueOnce({
      from: 'a',
      to: 'b',
      reason: 'unavailable',
    });
    options.onProgress?.({
      cues: [],
      provider: 'microsoft',
      phase: 'window',
      pending: false,
      translated: 3,
      total: 3,
    });
    expect(events.fallbacks.at(-1)?.reason).toBe('unavailable');
    options.onError?.({ code: 'TIMEOUT' } as never, 'window');
    expect(events.errors.at(-1)).toEqual({ scope: 'window', reason: 'TIMEOUT' });
    options.onError?.({} as never, 'auto-fill');
    expect(events.errors.at(-1)).toEqual({ scope: 'auto-fill', reason: 'unknown' });
  });

  it('forwards anchors and playback state to the active session', async () => {
    const { coordinator, translation } = makeCoordinator();
    await coordinator.load(false);
    coordinator.startTranslation();
    await flush();
    coordinator.setAnchor(5);
    coordinator.setPlaybackState({ playing: true, foreground: true, ad: false, seeking: false });
    expect(translation.session.setAnchor).toHaveBeenCalledWith(5);
    expect(translation.session.setPlaybackState).toHaveBeenLastCalledWith({
      playing: true,
      foreground: true,
      ad: false,
      seeking: false,
    });
    await coordinator.stopTranslation();
    expect(translation.session.stop).toHaveBeenCalled();
    coordinator.setAnchor(9);
    expect(translation.session.setAnchor).toHaveBeenCalledTimes(1);
  });

  it('does not start translation without cues', async () => {
    const { coordinator, translation } = makeCoordinator();
    coordinator.startTranslation();
    await flush();
    expect(translation.options).toHaveLength(0);
  });

  it('passes the paid fallback confirmation through', async () => {
    const files = new MemorySubtitleFileSystem();
    const kv = createMemoryKeyValueStore();
    const translation = makeTranslation();
    const events = makeEvents();
    const confirmPaidFallback = jest.fn(async () => true);
    const coordinator = createCaptionCoordinator({
      videoId: 'vid',
      title: 'Title',
      files,
      kv,
      translation: translation.service,
      getSettings: () => DEFAULT_SETTINGS,
      loadRemote: async () => ({ ok: true, cues: CUES, trackKey: 'k', origin: 'provider' }),
      events: events.events,
      confirmPaidFallback,
    });
    await coordinator.load(false);
    coordinator.startTranslation();
    await flush();
    expect(translation.options[0].confirmPaidFallback).toBe(confirmPaidFallback);
  });
});

describe('caption coordinator windows and queries', () => {
  it('syncs windows, emits active cues and overlays translations', async () => {
    const { coordinator, events, translation } = makeCoordinator();
    await coordinator.load(false);
    const window = await coordinator.syncToTime(0.5);
    expect(window).not.toBeNull();
    expect(window?.cues.length).toBeGreaterThan(0);
    expect(events.captions.at(-1)).toMatchObject({ type: 'activeCue', index: 0 });
    expect(coordinator.getActiveIndex()).toBe(0);
    expect(coordinator.getWindow()).toBe(window);
    const same = await coordinator.syncToTime(0.8);
    expect(same).toBe(window);
    const before = events.captions.length;
    await coordinator.syncToTime(0.9);
    expect(events.captions.length).toBe(before);
    coordinator.startTranslation();
    await flush();
    translation.options[0].onProgress?.({
      cues: [
        { start: 0, end: 2, text: 'Hello world', translation: '你好世界' },
        { start: 2.5, end: 4, text: 'Second line' },
        { start: 10, end: 12, text: 'Far away' },
      ],
      provider: 'microsoft',
      phase: 'window',
      pending: false,
      translated: 1,
      total: 3,
    });
    const overlaid = await coordinator.readWindow(0.5);
    expect(overlaid?.cues[0].translation).toBe('你好世界');
    expect(overlaid?.cues[1].translation).toBeUndefined();
    expect(coordinator.cueAt(0)?.translation).toBe('你好世界');
    expect(coordinator.cueAt(99)).toBeNull();
    expect(coordinator.cueRangeAt(0)).toEqual({ start: 0, end: 2 });
    expect(coordinator.cueRangeAt(-1)).toBeNull();
    expect(coordinator.cueRangeAt(99)).toBeNull();
  });

  it('reads a far window and returns null when no window exists', async () => {
    const { coordinator } = makeCoordinator();
    await coordinator.load(false);
    await coordinator.syncToTime(0.5);
    const far = await coordinator.syncToTime(11);
    expect(far?.cues.some((cue) => cue.text === 'Far away')).toBe(true);
    expect(coordinator.getActiveIndex()).toBe(2);
    const clamped = await coordinator.syncToTime(9999);
    expect(clamped?.anchorIndex).toBe(2);
  });

  it('resolves next cue ranges inside and outside the active window', async () => {
    const { coordinator } = makeCoordinator();
    await coordinator.load(false);
    await coordinator.syncToTime(0.5);
    const inside = await coordinator.nextCueRange(0);
    expect(inside?.index).toBe(1);
    expect(inside?.range.start).toBeLessThan(2.5);
    expect(inside?.range.end).toBeGreaterThan(4);
    const outside = await coordinator.nextCueRange(1);
    expect(outside?.index).toBe(2);
    expect(outside?.range.start).toBeLessThan(10);
    expect(outside?.range.end).toBeGreaterThan(12);
    expect(await coordinator.nextCueRange(2)).toBeNull();
    expect(await coordinator.nextCueRange(-5)).toBeNull();
  });

  it('exposes range, search, export and iteration helpers', async () => {
    const { coordinator } = makeCoordinator();
    await coordinator.load(false);
    const range = await coordinator.readRange(0, 2);
    expect(range).toHaveLength(2);
    const matches = await coordinator.search('second');
    expect(matches.length).toBeGreaterThan(0);
    const srt = await coordinator.exportSubtitles('srt', 'original');
    expect(srt).toContain('Hello world');
    const vtt = await coordinator.exportSubtitles('vtt', 'bilingual');
    expect(vtt).toContain('WEBVTT');
    const iterated: string[] = [];
    for await (const cue of coordinator.iterate()) iterated.push(cue.text);
    expect(iterated).toEqual(['Hello world', 'Second line', 'Far away']);
    expect(coordinator.getStore().size).toBe(3);
  });

  it('stops translation and closes the store on dispose', async () => {
    const { coordinator, translation } = makeCoordinator();
    await coordinator.load(false);
    coordinator.startTranslation();
    await flush();
    await coordinator.dispose();
    expect(translation.session.stop).toHaveBeenCalled();
    expect(coordinator.getWindow()).toBeNull();
    expect(coordinator.getActiveIndex()).toBe(-1);
    expect(await coordinator.nextCueRange(0)).toBeNull();
  });

  it('returns empty range / search / export once disposed', async () => {
    const { coordinator } = makeCoordinator();
    await coordinator.load(false);
    await coordinator.dispose();
    expect(await coordinator.readRange(0, 2)).toEqual([]);
    expect(await coordinator.search('second')).toEqual([]);
    expect(await coordinator.exportSubtitles('srt', 'original')).toBe('');
  });

  it('uses the configured learning language for cache lookups', async () => {
    const settings = applySettingsPatch(DEFAULT_SETTINGS, { learningLang: 'ja' });
    const { coordinator, events } = makeCoordinator({ settings });
    await coordinator.load(false);
    expect(events.captions.at(-1)).toMatchObject({ type: 'ready' });
  });
});
