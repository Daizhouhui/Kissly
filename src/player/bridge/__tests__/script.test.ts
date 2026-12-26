import vm from 'node:vm';

import { WATCH_ALLOWED_HOSTS, WATCH_CSS } from '../constants';
import { BRIDGE_SCRIPT_SEGMENTS, buildBridgeScript, buildBridgeSegment } from '../script';
import type { BridgeInit } from '../types';

function init(overrides: Partial<BridgeInit> = {}): BridgeInit {
  return {
    v: 1,
    startAt: 0,
    startPaused: false,
    startPreset: false,
    qualityPref: 'auto',
    gesturesEnabled: false,
    watchCss: WATCH_CSS,
    hostAllowlist: WATCH_ALLOWED_HOSTS,
    ...overrides,
  };
}

type FakeVideo = {
  currentTime: number;
  duration: number;
  paused: boolean;
  readyState: number;
  videoWidth: number;
  videoHeight: number;
  playbackRate: number;
  muted: boolean;
  buffered: { length: number; start: (i: number) => number; end: (i: number) => number };
  addEventListener: (type: string, listener: () => void) => void;
  play: () => void;
  pause: () => void;
  dispatch: (type: string) => void;
};

type FakePlayer = {
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData: () => { video_id: string };
  getAvailableQualityLevels: () => string[];
  getPlaybackQuality: () => string;
  setPlaybackQualityRange: (min: string, max: string) => void;
  seekTo: (time: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  getAudioTrack: () => { id: string } | null;
  getAvailableAudioTracks: () => { id: string; name: string }[];
  setAudioTrack: (track: { id: string }) => void;
  addEventListener: (type: string, listener: () => void) => void;
  dispatch: (type: string) => void;
  qualityRangeCalls: Array<[string, string]>;
  seekCalls: number[];
};

type BridgeEnv = {
  window: Record<string, unknown> & {
    __kiss: Record<string, (...args: unknown[]) => unknown>;
    __kissBridge: Record<string, unknown>;
    ReactNativeWebView: { postMessage: (message: string) => void };
  };
  sent: Array<Record<string, unknown>>;
  video: FakeVideo;
  player: FakePlayer;
  document: Record<string, unknown>;
};

function createEnv(
  options: { hostname?: string; protocol?: string; videoId?: string } = {},
): BridgeEnv {
  const sent: Array<Record<string, unknown>> = [];
  const videoListeners: Record<string, Array<() => void>> = {};
  const playerListeners: Record<string, Array<() => void>> = {};
  const video: FakeVideo = {
    currentTime: 0,
    duration: 200,
    paused: true,
    readyState: 4,
    videoWidth: 640,
    videoHeight: 360,
    playbackRate: 1,
    muted: false,
    buffered: { length: 1, start: () => 0, end: () => 80 },
    addEventListener: (type, listener) => {
      (videoListeners[type] ??= []).push(listener);
    },
    play: () => {
      video.paused = false;
    },
    pause: () => {
      video.paused = true;
    },
    dispatch: (type) => {
      (videoListeners[type] ?? []).forEach((listener) => listener());
    },
  };
  const player: FakePlayer = {
    getCurrentTime: () => video.currentTime,
    getDuration: () => video.duration,
    getPlayerState: () => (video.paused ? 2 : 1),
    getVideoData: () => ({ video_id: options.videoId ?? 'vid123' }),
    getAvailableQualityLevels: () => ['hd1080', 'hd720', 'medium'],
    getPlaybackQuality: () => 'hd720',
    setPlaybackQualityRange: (min, max) => {
      player.qualityRangeCalls.push([min, max]);
    },
    seekTo: (time) => {
      player.seekCalls.push(time);
      video.currentTime = time;
    },
    playVideo: () => {
      video.paused = false;
    },
    pauseVideo: () => {
      video.paused = true;
    },
    getAudioTrack: () => ({ id: 'en.4' }),
    getAvailableAudioTracks: () => [
      { id: 'en.4', name: 'English' },
      { id: 'zh.1', name: '中文' },
    ],
    setAudioTrack: () => undefined,
    addEventListener: (type, listener) => {
      (playerListeners[type] ??= []).push(listener);
    },
    dispatch: (type) => {
      (playerListeners[type] ?? []).forEach((listener) => listener());
    },
    qualityRangeCalls: [],
    seekCalls: [],
  };
  const document: Record<string, unknown> = {
    readyState: 'complete',
    documentElement: { appendChild: () => undefined },
    head: { appendChild: () => undefined },
    body: { appendChild: () => undefined },
    createElement: () => ({ setAttribute: () => undefined, textContent: '', style: {} }),
    querySelector: (selector: string) => (selector === 'video' ? video : null),
    querySelectorAll: () => [],
    getElementById: (id: string) => (id === 'movie_player' ? player : null),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  const location = {
    protocol: options.protocol ?? 'https:',
    hostname: options.hostname ?? 'm.youtube.com',
    href: `https://m.youtube.com/watch?v=${options.videoId ?? 'vid123'}`,
  };
  const win: Record<string, unknown> = {
    location,
    document,
    navigator: { userAgent: 'jest' },
    ReactNativeWebView: { postMessage: (message: string) => sent.push(JSON.parse(message)) },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
    setInterval: (fn: () => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (handle: ReturnType<typeof setInterval>) => clearInterval(handle),
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 16),
    cancelAnimationFrame: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
    fetch: () => Promise.reject(new Error('offline')),
    performance: { now: () => Date.now() },
    MutationObserver: class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
    XMLHttpRequest: class {
      open() {
        return undefined;
      }
      send() {
        return undefined;
      }
    },
    getComputedStyle: () => ({}),
    localStorage: { getItem: () => null, setItem: () => undefined },
    innerWidth: 800,
    innerHeight: 400,
  };
  win.window = win;
  win.globalThis = win;
  return { window: win as BridgeEnv['window'], sent, video, player, document };
}

function runScript(env: BridgeEnv, script: string): void {
  const context = vm.createContext({
    window: env.window,
    document: env.document,
    location: env.window.location,
    navigator: env.window.navigator,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: env.window.requestAnimationFrame,
    cancelAnimationFrame: env.window.cancelAnimationFrame,
    fetch: env.window.fetch,
    performance: env.window.performance,
    MutationObserver: env.window.MutationObserver,
    XMLHttpRequest: env.window.XMLHttpRequest,
    getComputedStyle: env.window.getComputedStyle,
    localStorage: env.window.localStorage,
    innerWidth: 800,
    innerHeight: 400,
  });
  vm.runInContext(script, context, { timeout: 2000 });
}

describe('bridge script: literals', () => {
  const script = buildBridgeScript(init({ startAt: 12.5 }));

  it('validates the execution origin before doing anything', () => {
    expect(script).toContain("location.protocol!=='https:'");
    expect(script).toContain('youtube\\.com$');
    expect(script.startsWith('(function(){try{if(location.protocol')).toBe(true);
  });

  it('tears down a previous injection', () => {
    expect(script).toContain('window.__kissBridge');
    expect(script).toContain('previous.alive=false;');
  });

  it('keeps ad awareness in the bridge', () => {
    expect(script).toContain('isAdShowing');
    expect(script).toContain('ad-showing');
  });

  it('never uses eval or innerHTML', () => {
    expect(script).not.toMatch(/\beval\s*\(/);
    expect(script).not.toContain('innerHTML =');
    expect(script).not.toContain('innerHTML=');
  });

  it('embeds the init payload and watch CSS', () => {
    expect(script).toContain('"startAt":12.5');
    expect(script).toContain('.ytp-ad-overlay-container');
    expect(script).toContain('window.__kiss');
  });

  it('builds every segment as a non-empty string', () => {
    for (const name of BRIDGE_SCRIPT_SEGMENTS) {
      const segment = buildBridgeSegment(name, init());
      expect(typeof segment).toBe('string');
      expect(segment.length).toBeGreaterThan(20);
    }
  });

  it('normalizes invalid init values', () => {
    const scriptWithBadInit = buildBridgeScript({
      ...init(),
      startAt: Number.NaN,
      watchCss: 42 as unknown as string,
      hostAllowlist: 'nope' as unknown as string[],
    });
    expect(scriptWithBadInit).toContain('"startAt":0');
    expect(scriptWithBadInit).toContain('"watchCss":""');
    expect(scriptWithBadInit).toContain('"hostAllowlist":[]');
  });
});

describe('bridge script: runtime behaviour', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('refuses to install on a non-youtube origin', () => {
    const env = createEnv({ hostname: 'evil.example.com' });
    runScript(env, buildBridgeScript(init()));
    expect(env.window.__kiss).toBeUndefined();
    expect(env.window.__kissBridge).toBeUndefined();
    expect(env.sent).toEqual([]);
  });

  it('refuses to install over http', () => {
    const env = createEnv({ protocol: 'http:' });
    runScript(env, buildBridgeScript(init()));
    expect(env.window.__kiss).toBeUndefined();
  });

  it('installs the command surface and reports ready/tick', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    expect(env.window.__kissBridge.alive).toBe(true);
    for (const name of [
      'play',
      'pause',
      'toggle',
      'seek',
      'pauseAt',
      'rate',
      'quality',
      'qualitySettings',
      'qualities',
      'audioTracks',
      'audioTrack',
      'captions',
      'mute',
      'gestures',
    ]) {
      expect(typeof env.window.__kiss[name]).toBe('function');
    }
    jest.advanceTimersByTime(1200);
    const kinds = env.sent.map((message) => message.kind);
    expect(kinds).toContain('ready');
    expect(kinds).toContain('tick');
  });

  it('re-injection reuses the bridge object and resets the start position', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    const first = env.window.__kissBridge;
    runScript(env, buildBridgeScript(init({ startAt: 30 })));
    expect(env.window.__kissBridge).toBe(first);
    expect(env.window.__kissBridge.alive).toBe(true);
    expect(env.window.__kissBridge.startAt).toBe(30);
    jest.advanceTimersByTime(1200);
    expect(env.player.seekCalls).toContain(30);
  });

  it('applies the start position once and honours startPaused', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init({ startAt: 42, startPaused: true })));
    jest.advanceTimersByTime(500);
    expect(env.player.seekCalls.length).toBeGreaterThan(0);
    expect(env.player.seekCalls[0]).toBeCloseTo(42, 0);
    expect(env.video.paused).toBe(true);
  });

  it('handles play, pause, toggle, seek, rate and mute commands', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    jest.advanceTimersByTime(100);
    env.window.__kiss.play();
    expect(env.video.paused).toBe(false);
    env.window.__kiss.pause();
    expect(env.video.paused).toBe(true);
    env.window.__kiss.toggle();
    expect(env.video.paused).toBe(false);
    env.window.__kiss.seek(75);
    expect(env.player.seekCalls).toContain(75);
    env.window.__kiss.rate(1.5);
    expect(env.video.playbackRate).toBe(1.5);
    env.window.__kiss.mute(true);
    expect(env.video.muted).toBe(true);
  });

  it('ignores seek and rate while an ad is showing', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    jest.advanceTimersByTime(100);
    env.player.getPlayerState = () => 1;
    (env.player as unknown as { getAdState: () => { isAd: boolean } }).getAdState = () => ({
      isAd: true,
    });
    env.document.querySelector = (selector: string) => (selector === 'video' ? env.video : null);
    const adClass = { contains: (name: string) => name === 'ad-showing' };
    (env.player as unknown as { classList: { contains: (name: string) => boolean } }).classList =
      adClass;
    const before = env.player.seekCalls.length;
    env.window.__kiss.seek(90);
    expect(env.player.seekCalls.length).toBe(before);
  });

  it('pauses at the requested boundary and reports cue-ended', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    jest.advanceTimersByTime(100);
    env.window.__kiss.play();
    env.window.__kiss.pauseAt(5);
    env.video.currentTime = 4.99;
    jest.advanceTimersByTime(40);
    expect(env.video.paused).toBe(false);
    env.video.currentTime = 5.01;
    jest.advanceTimersByTime(40);
    expect(env.video.paused).toBe(true);
    expect(env.sent.some((message) => message.kind === 'cue-ended')).toBe(true);
    env.window.__kiss.pauseAt(-1);
    jest.advanceTimersByTime(40);
  });

  it('reports available qualities and applies a manual quality', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    jest.advanceTimersByTime(100);
    env.window.__kiss.qualities();
    const qualities = env.sent.find((message) => message.kind === 'qualities');
    expect(qualities).toBeDefined();
    expect(qualities?.available).toEqual(['hd1080', 'hd720', 'medium']);
    env.window.__kiss.quality('hd1080');
    jest.advanceTimersByTime(50);
    expect(env.player.qualityRangeCalls.length).toBeGreaterThan(0);
  });

  it('lists audio tracks and switches track', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    jest.advanceTimersByTime(100);
    env.window.__kiss.audioTracks();
    const tracks = env.sent.find((message) => message.kind === 'audio-tracks');
    expect(tracks).toBeDefined();
    expect((tracks?.tracks as unknown[]).length).toBe(2);
    env.window.__kiss.audioTrack('zh.1');
    jest.advanceTimersByTime(50);
    expect(env.sent.some((message) => message.kind === 'audio-track-result')).toBe(true);
  });

  it('reports a caption error when no caption source is reachable', async () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init()));
    jest.advanceTimersByTime(100);
    env.window.__kiss.captions('en', [], 'vid123');
    await Promise.resolve();
    jest.advanceTimersByTime(26000);
    expect(
      env.sent.some(
        (message) => message.kind === 'caption-error' || message.kind === 'caption-payload',
      ),
    ).toBe(true);
  });

  it('keeps bridge gestures disabled when the init flag is off', () => {
    const env = createEnv();
    runScript(env, buildBridgeScript(init({ gesturesEnabled: false })));
    expect(env.window.__kissBridge.gesturesEnabled).toBe(false);
    env.window.__kiss.gestures(true);
    expect(env.window.__kissBridge.gesturesEnabled).toBe(true);
    env.window.__kiss.gestures(false);
    expect(env.window.__kissBridge.gesturesEnabled).toBe(false);
  });
});
