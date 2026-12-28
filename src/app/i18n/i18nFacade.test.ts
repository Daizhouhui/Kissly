import { getActiveLanguage, setActiveLanguage, t, tIn, translateApp } from './i18nFacade';

describe('i18nFacade', () => {
  it('translates app keys in all three languages', () => {
    expect(translateApp('zh-CN', 'common.retry')).toBe('重试');
    expect(translateApp('zh-TW', 'common.retry')).toBe('重試');
    expect(translateApp('en-US', 'common.retry')).toBe('Retry');
  });

  it('interpolates variables', () => {
    expect(translateApp('en-US', 'common.minutesAgo', { count: 3 })).toBe('3 min ago');
  });

  it('falls back to core messages for core keys', () => {
    expect(translateApp('en-US', 'settings.sourceLang.label')).toBe('Original language');
  });

  it('returns the key when missing', () => {
    expect(translateApp('en-US', 'missing.key' as never)).toBe('missing.key');
  });

  it('tracks the active language', () => {
    setActiveLanguage('en-US');
    expect(getActiveLanguage()).toBe('en-US');
    expect(t('common.retry')).toBe('Retry');
    expect(tIn('zh-TW', 'common.retry')).toBe('重試');
    setActiveLanguage('zh-CN');
    expect(getActiveLanguage()).toBe('zh-CN');
  });

  it('normalizes unknown languages to zh-CN', () => {
    expect(setActiveLanguage('fr-FR')).toBe('zh-CN');
  });
});
