import fs from 'node:fs';
import path from 'node:path';
import { SOURCE_EN } from '../../src/core/i18n-source-en';
import { SOURCE_TW } from '../../src/core/i18n-source-tw';
import { KEY_DICTS } from '../../src/core/i18n';
import { CORE_MESSAGES } from '../../src/core/foundation/i18n';

const coreDir = path.join(__dirname, '..', '..', 'src', 'core');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

const trInSource = /trIn\(\s*'[^']*'\s*,\s*'((?:[^'\\]|\\.)*)'/g;
const trSource = /\btr\(\s*'((?:[^'\\]|\\.)*)'/g;

function collect(file: string): string[] {
  const text = fs.readFileSync(file, 'utf8');
  const sources: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = trInSource.exec(text))) sources.push(match[1]);
  while ((match = trSource.exec(text))) sources.push(match[1]);
  return sources;
}

const placeholders = (value: string): string[] =>
  (value.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).slice().sort();

describe('legacy source-text dictionaries', () => {
  it('keeps the EN and TW source maps in sync by key', () => {
    expect(Object.keys(SOURCE_TW).sort()).toEqual(Object.keys(SOURCE_EN).sort());
  });

  it('keeps placeholders aligned between EN and TW entries', () => {
    for (const source of Object.keys(SOURCE_EN)) {
      expect({ source, placeholders: placeholders(SOURCE_TW[source]) }).toEqual({
        source,
        placeholders: placeholders(SOURCE_EN[source]),
      });
    }
  });

  it('has no empty translated entries', () => {
    for (const [source, value] of Object.entries(SOURCE_EN)) {
      expect(value.trim()).toBeTruthy();
      expect(SOURCE_TW[source].trim()).toBeTruthy();
    }
  });

  it('covers every tr()/trIn() source literal used in core', () => {
    const files = walk(coreDir).filter(
      (file) =>
        !file.includes('__tests__') &&
        !/\.(test|spec)\./.test(file) &&
        !/(i18n-source-en|i18n-source-tw|i18n)\.ts$/.test(file),
    );
    const missing: Array<{ file: string; source: string; inEn: boolean; inTw: boolean }> = [];
    for (const file of files) {
      for (const source of collect(file)) {
        const inEn = source in SOURCE_EN;
        const inTw = source in SOURCE_TW;
        if (!inEn || !inTw) {
          missing.push({ file: path.relative(coreDir, file), source, inEn, inTw });
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

type StringCatalog = Record<string, Record<string, string>>;

const KEY_LANGS = ['zh-CN', 'zh-TW', 'en-US'] as const;

function assertCatalogParity(label: string, catalog: StringCatalog): void {
  const base = Object.keys(catalog['zh-CN']).sort();
  for (const lang of KEY_LANGS) {
    expect({ catalog: label, lang, keys: Object.keys(catalog[lang]).sort() }).toEqual({
      catalog: label,
      lang,
      keys: base,
    });
  }
  for (const key of base) {
    expect(catalog['zh-CN'][key].trim()).toBeTruthy();
    expect(catalog['zh-TW'][key].trim()).toBeTruthy();
    expect(catalog['en-US'][key].trim()).toBeTruthy();
    expect({ catalog: label, key, placeholders: placeholders(catalog['zh-CN'][key]) }).toEqual({
      catalog: label,
      key,
      placeholders: placeholders(catalog['zh-TW'][key]),
    });
    expect({ catalog: label, key, placeholders: placeholders(catalog['zh-TW'][key]) }).toEqual({
      catalog: label,
      key,
      placeholders: placeholders(catalog['en-US'][key]),
    });
  }
}

describe('key catalogs three-language parity', () => {
  it('core/i18n key dict keeps zh-CN/zh-TW/en-US aligned by key and placeholders', () => {
    assertCatalogParity('core/i18n', KEY_DICTS);
  });

  it('foundation/i18n CORE_MESSAGES keeps zh-CN/zh-TW/en-US aligned by key and placeholders', () => {
    assertCatalogParity('foundation/i18n', CORE_MESSAGES);
  });
});
