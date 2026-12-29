import { CORE_MESSAGES } from '@/src/core/foundation';
import zhCN from './dictionaries/zh-CN.dictionary';
import zhTW from './dictionaries/zh-TW.dictionary';
import enUS from './dictionaries/en-US.dictionary';

const placeholders = (value: string): string[] =>
  (value.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).slice().sort();

const keys = Object.keys(zhCN) as Array<keyof typeof zhCN>;

describe('app dictionaries', () => {
  it('cover the same keys in every language', () => {
    expect(Object.keys(zhTW).sort()).toEqual(keys.slice().sort());
    expect(Object.keys(enUS).sort()).toEqual(keys.slice().sort());
  });

  it('keep placeholders aligned across languages', () => {
    for (const key of keys) {
      expect({ key, placeholders: placeholders(zhTW[key]) }).toEqual({
        key,
        placeholders: placeholders(zhCN[key]),
      });
      expect({ key, placeholders: placeholders(enUS[key]) }).toEqual({
        key,
        placeholders: placeholders(zhCN[key]),
      });
    }
  });

  it('never leaves empty or untranslated English copy', () => {
    for (const key of keys) {
      expect(enUS[key].trim().length).toBeGreaterThan(0);
      expect(zhTW[key].trim().length).toBeGreaterThan(0);
      if (/[\u4e00-\u9fff]/.test(zhCN[key])) {
        expect(enUS[key]).not.toBe(zhCN[key]);
      }
    }
  });

  it('keeps shared core error/common wording in parity with the core catalog', () => {
    const coreKeys = Object.keys(CORE_MESSAGES['zh-CN']) as Array<
      keyof (typeof CORE_MESSAGES)['zh-CN']
    >;
    for (const key of coreKeys) {
      if (!(key in zhCN)) continue;
      const appKey = key as keyof typeof zhCN;
      expect({ key, zh: CORE_MESSAGES['zh-CN'][key] }).toEqual({ key, zh: zhCN[appKey] });
      expect({ key, en: CORE_MESSAGES['en-US'][key] }).toEqual({ key, en: enUS[appKey] });
      expect({ key, tw: CORE_MESSAGES['zh-TW'][key] }).toEqual({ key, tw: zhTW[appKey] });
    }
  });
});
