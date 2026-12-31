import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { WATCH_CSS } from '../../src/player/bridge/constants';
import { buildBridgeScript } from '../../src/player/bridge/script';

const root = resolve(__dirname, '../..');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '.artifacts') continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

// The YouTube account screen keeps its own login-probe WebView; every other
// watch-page WebView import must go through the player bridge.
const LEGACY_WEBVIEW_FILES = ['src/app/screens/settings/YoutubeAccountScreen.tsx'];

// The rebuilt player owns the single watch WebView import point.
const PLAYER_WEBVIEW_FILE = 'src/player/bridge/webview.tsx';

describe('architecture: single WebView instance', () => {
  it('no new file imports react-native-webview outside the legacy baseline', () => {
    const files = [...walk(resolve(root, 'app')), ...walk(resolve(root, 'src'))];
    const importers = files
      .filter((file) => readFileSync(file, 'utf8').includes('react-native-webview'))
      .map((file) => relative(root, file).replaceAll('\\', '/'));
    for (const importer of importers) {
      expect([...LEGACY_WEBVIEW_FILES, PLAYER_WEBVIEW_FILE]).toContain(importer);
    }
    expect(importers.length).toBeLessThanOrEqual(LEGACY_WEBVIEW_FILES.length + 1);
  });

  it('the player module imports react-native-webview in exactly one file', () => {
    const playerFiles = walk(resolve(root, 'src/player'));
    const importers = playerFiles
      .filter((file) => readFileSync(file, 'utf8').includes('react-native-webview'))
      .map((file) => relative(root, file).replaceAll('\\', '/'));
    expect(importers).toEqual([PLAYER_WEBVIEW_FILE]);
  });

  it('the watch WebView stays restricted to a host allowlist', () => {
    const source = [
      'src/player/bridge/constants.ts',
      'src/player/bridge/navigation.ts',
      'src/player/bridge/webview.tsx',
    ]
      .map((file) => readFileSync(resolve(root, file), 'utf8'))
      .join('\n');
    expect(source).not.toMatch(/originWhitelist=\{\[\s*['"]\*['"]\s*\]\}/);
    expect(source).toContain('WATCH_ALLOWED_HOSTS');
    expect(source).toContain('allowedWatchHost');
    expect(source).toContain('injectedJavaScriptForMainFrameOnly');
  });

  it('the YouTube login-probe WebView does not allow arbitrary origins', () => {
    const source = readFileSync(
      resolve(root, 'src/app/screens/settings/YoutubeAccountScreen.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/originWhitelist=\{\[\s*['"]\*['"]\s*\]\}/);
  });
});

describe('architecture: bridge script safety invariants', () => {
  const script = buildBridgeScript({
    v: 1,
    startAt: 0,
    startPaused: false,
    startPreset: false,
    qualityPref: 'auto',
    gesturesEnabled: false,
    watchCss: WATCH_CSS,
    hostAllowlist: [],
  });

  it('installs exactly one bridge with a re-injection guard', () => {
    expect(script).toContain('window.__kissBridge');
    expect(script).toContain('var previous = window.__kissBridge;');
    expect(script).toContain('previous.alive=false;');
  });

  it('keeps ad-playback awareness in the bridge protocol', () => {
    expect(script).toContain('function isAdShowing');
    expect(script).toContain('adPlaying: ad');
  });

  it('contains defensive error handling and no eval', () => {
    expect(script).toContain('try {');
    expect(script).not.toMatch(/\beval\s*\(/);
  });

  it('hides YouTube chrome with CSS rather than injecting HTML', () => {
    expect(script).toContain('.ytp-ad-overlay-container');
    expect(script).not.toContain('innerHTML =');
  });
});
