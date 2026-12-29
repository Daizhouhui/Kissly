import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { EN_US } from '../i18n/i18n.en-US';
import { ZH_CN } from '../i18n/i18n.zh-CN';
import { ZH_TW } from '../i18n/i18n.zh-TW';

const ROOT = resolve(__dirname, '../../..');
const PLAYER_DIR = join(ROOT, 'src/player');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const allFiles = walk(PLAYER_DIR).map((file) => relative(ROOT, file).replaceAll('\\', '/'));
const sourceFiles = allFiles.filter(
  (file) =>
    /\.(ts|tsx)$/.test(file) &&
    !file.includes('__tests__') &&
    !file.endsWith('.test.ts') &&
    !file.endsWith('.test.tsx'),
);
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

describe('player architecture boundaries', () => {
  it('keeps the WebView module behind the single bridge webview file', () => {
    const moduleName = ['react-native', 'webview'].join('-');
    const pattern = new RegExp(`from ['"]${moduleName}['"]`);
    const importers = [...sourceFiles, 'app/player.tsx'].filter((file) => pattern.test(read(file)));
    expect(importers).toEqual(['src/player/bridge/webview.tsx']);
    expect(read('app/player.tsx')).not.toMatch(/WebView/);
  });

  it('keeps bridge and state layers free of React Native and Expo imports', () => {
    const pure = sourceFiles.filter(
      (file) =>
        (file.startsWith('src/player/bridge/') || file.startsWith('src/player/state/')) &&
        file !== 'src/player/bridge/webview.tsx',
    );
    expect(pure.length).toBeGreaterThan(20);
    for (const file of pure) {
      const text = read(file);
      expect({
        file,
        match:
          /from ['"](react|react-native|expo|expo-[a-z-]+|@expo\/[a-z-]+|react-native-[a-z-]+)['"]/.test(
            text,
          ),
      }).toEqual({
        file,
        match: false,
      });
    }
  });

  it('keeps the UI layer independent from the legacy src/ui tree', () => {
    const ui = sourceFiles.filter((file) => file.startsWith('src/player/ui/'));
    expect(ui.length).toBeGreaterThan(10);
    for (const file of ui) {
      expect({ file, legacy: /from ['"][^'"]*\/ui\//.test(read(file)) }).toEqual({
        file,
        legacy: false,
      });
    }
  });

  it('keeps the player module free of any, console.log and empty catch blocks', () => {
    for (const file of sourceFiles) {
      const text = read(file);
      expect({ file, any: /(:\s*any\b|\bas\s+any\b|<any>|any\[\])/.test(text) }).toEqual({
        file,
        any: false,
      });
      expect({ file, log: /console\.log\(/.test(text) }).toEqual({ file, log: false });
      expect({ file, catch: /catch\s*(\([^)]*\))?\s*\{\s*\}/.test(text) }).toEqual({
        file,
        catch: false,
      });
    }
  });

  it('keeps every source file within 600 lines', () => {
    const oversized = sourceFiles
      .map((file) => ({ file, lines: read(file).split('\n').length }))
      .filter((entry) => entry.lines > 600);
    expect(oversized).toEqual([]);
  });

  it('keeps the bridge script free of eval and innerHTML writes', () => {
    const script = sourceFiles.filter((file) => file.startsWith('src/player/bridge/script/'));
    expect(script.length).toBeGreaterThan(8);
    for (const file of script) {
      const text = read(file);
      expect({ file, eval: /\beval\s*\(/.test(text) }).toEqual({ file, eval: false });
      expect({ file, html: /innerHTML\s*=/.test(text) }).toEqual({ file, html: false });
    }
  });

  it('keeps the bridge script origin, ad and lifecycle guards in place', () => {
    const script = sourceFiles
      .filter((file) => file.startsWith('src/player/bridge/script/'))
      .map(read)
      .join('\n');
    expect(script).toContain('https:');
    expect(script).toContain('youtube');
    expect(script).toContain('ad-showing');
    expect(script).toContain('isAdShowing');
    expect(script).toContain('alive=false');
    expect(script).toContain('alive = true');
  });

  it('keeps high-frequency playback values out of PlayerState', () => {
    const types = read('src/player/state/types.ts');
    const stateBlock = types.slice(
      types.indexOf('export type PlayerState = {'),
      types.indexOf('export type TimerId'),
    );
    expect(stateBlock).not.toMatch(/\btimeSec\b/);
    expect(stateBlock).not.toMatch(/\bbuffered\b/);
    expect(stateBlock).not.toMatch(/\bkaraoke\b/);
  });

  it('keeps the player i18n catalogs in sync', () => {
    const base = Object.keys(ZH_CN).sort();
    expect(Object.keys(ZH_TW).sort()).toEqual(base);
    expect(Object.keys(EN_US).sort()).toEqual(base);
    for (const key of base) {
      expect({ key, zh: ZH_CN[key as keyof typeof ZH_CN].length > 0 }).toEqual({ key, zh: true });
      expect({ key, tw: ZH_TW[key as keyof typeof ZH_TW].length > 0 }).toEqual({ key, tw: true });
      expect({ key, en: EN_US[key as keyof typeof EN_US].length > 0 }).toEqual({ key, en: true });
    }
  });

  it('keeps player i18n placeholders aligned across languages', () => {
    const placeholders = (value: string) =>
      (value.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).slice().sort();
    for (const key of Object.keys(ZH_CN)) {
      expect({ key, tw: placeholders(ZH_TW[key as keyof typeof ZH_TW]) }).toEqual({
        key,
        tw: placeholders(ZH_CN[key as keyof typeof ZH_CN]),
      });
      expect({ key, en: placeholders(EN_US[key as keyof typeof EN_US]) }).toEqual({
        key,
        en: placeholders(ZH_CN[key as keyof typeof ZH_CN]),
      });
    }
  });

  it('applies the CJK lint rule to the player module', () => {
    const eslint = read('eslint.config.mjs');
    expect(eslint).toContain('src/player/**/*.{ts,tsx}');
  });

  it('registers the player coverage gates', () => {
    const baseline = JSON.parse(read('config/quality/coverage-baseline.json')) as {
      modules: Record<string, { pathPrefix: string; minCoverage: number }>;
    };
    expect(baseline.modules['player-bridge']).toMatchObject({
      pathPrefix: 'src/player/bridge/',
      minCoverage: 85,
    });
    expect(baseline.modules['player-state']).toMatchObject({
      pathPrefix: 'src/player/state/',
      minCoverage: 80,
    });
  });

  it('keeps the player route a thin mount of PlayerScreen', () => {
    const route = read('app/player.tsx');
    expect(route).toContain("from '@/src/player'");
    expect(route).toContain('<PlayerScreen');
    expect(route.split('\n').length).toBeLessThan(40);
  });
});
