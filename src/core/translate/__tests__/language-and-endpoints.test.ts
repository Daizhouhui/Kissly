import {
  assertSystemLanguageSupported,
  normalizeSystemLanguage,
  resolveSystemSource,
  SYSTEM_TRANSLATE_LANGUAGES,
  UnsupportedSystemLanguageError,
} from '../systemLanguage';
import {
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  activeOpenAiProfile,
  newOpenAiProfile,
  normalizeOpenAiProfileId,
  normalizeOpenAiProfiles,
  openaiBaseUrlError,
} from '../openaiEndpoints';

describe('system translation language resolution', () => {
  it('uses the caption language when source is auto or empty', () => {
    expect(resolveSystemSource('auto', 'ja')).toBe('ja');
    expect(resolveSystemSource('AUTO', 'ko')).toBe('ko');
    expect(resolveSystemSource('', 'es')).toBe('es');
    expect(resolveSystemSource(undefined, 'fr')).toBe('fr');
    expect(resolveSystemSource('auto', '')).toBe('en');
    expect(resolveSystemSource(undefined, undefined)).toBe('en');
  });

  it('prefers an explicit source language and trims whitespace', () => {
    expect(resolveSystemSource('de', 'ja')).toBe('de');
    expect(resolveSystemSource('zh-CN', 'ko')).toBe('zh-CN');
    expect(resolveSystemSource('  auto ', ' ja ')).toBe('ja');
    expect(resolveSystemSource(' en ', 'ja')).toBe('en');
  });

  it('normalizes regional, script and historical tags', () => {
    expect(normalizeSystemLanguage('zh-Hans')).toBe('zh');
    expect(normalizeSystemLanguage('zh-CN')).toBe('zh');
    expect(normalizeSystemLanguage('zh_TW')).toBe('zh');
    expect(normalizeSystemLanguage('pt-BR')).toBe('pt');
    expect(normalizeSystemLanguage('EN-us')).toBe('en');
    expect(normalizeSystemLanguage('iw')).toBe('he');
    expect(normalizeSystemLanguage('in')).toBe('id');
    expect(normalizeSystemLanguage('fil')).toBe('tl');
    expect(normalizeSystemLanguage('nb')).toBe('no');
    expect(normalizeSystemLanguage('cmn')).toBe('zh');
    expect(normalizeSystemLanguage('auto')).toBe('');
    expect(normalizeSystemLanguage(undefined)).toBe('');
  });

  it('accepts supported languages and returns the native code', () => {
    expect(SYSTEM_TRANSLATE_LANGUAGES.size).toBe(59);
    expect(assertSystemLanguageSupported('en', 'source')).toBe('en');
    expect(assertSystemLanguageSupported('ja-JP', 'source')).toBe('ja');
    expect(assertSystemLanguageSupported('zh-TW', 'target')).toBe('zh');
    expect(assertSystemLanguageSupported('pt-BR', 'target')).toBe('pt');
    for (const code of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de']) {
      expect(SYSTEM_TRANSLATE_LANGUAGES.has(normalizeSystemLanguage(code))).toBe(true);
    }
  });

  it('rejects unsupported, auto and blank tags with a friendly error', () => {
    expect(normalizeSystemLanguage('yue')).toBe('yue');
    expect(() => assertSystemLanguageSupported('yue', 'source')).toThrow(
      UnsupportedSystemLanguageError,
    );
    try {
      assertSystemLanguageSupported('yue', 'source');
    } catch (error) {
      expect(error).toBeInstanceOf(UnsupportedSystemLanguageError);
      const typed = error as UnsupportedSystemLanguageError;
      expect(typed.code).toBe('ERR_SYSTEM_LANGUAGE');
      expect(typed.languageTag).toBe('yue');
      expect(typed.field).toBe('source');
      expect(typed.message).toMatch(/System translation does not support source language/);
      expect(typed.message).toMatch(/Microsoft\/Google/);
    }
    expect(() => assertSystemLanguageSupported('auto', 'source')).toThrow(
      UnsupportedSystemLanguageError,
    );
    expect(() => assertSystemLanguageSupported('', 'target')).toThrow(
      UnsupportedSystemLanguageError,
    );
  });
});

describe('OpenAI-compatible endpoint profiles', () => {
  it('rebuilds missing or malformed profiles as one default profile', () => {
    for (const value of [undefined, null, 'bad', []]) {
      const profiles = normalizeOpenAiProfiles(value);
      expect(profiles).toHaveLength(1);
      expect(profiles[0].id).toBe('default');
      expect(profiles[0].baseUrl).toBe(DEFAULT_OPENAI_BASE_URL);
      expect(profiles[0].model).toBe(DEFAULT_OPENAI_MODEL);
    }
    expect(normalizeOpenAiProfiles(['malformed'])[0].id).toBe('default');
  });

  it('keeps order and repairs missing fields', () => {
    const profiles = normalizeOpenAiProfiles([
      { id: 'work', name: 'Work', baseUrl: 'https://proxy.example.com/v1' },
      { id: 'local', name: '', baseUrl: '', model: '' },
    ]);
    expect(profiles).toHaveLength(2);
    expect(profiles[0].model).toBe(DEFAULT_OPENAI_MODEL);
    expect(profiles[1].id).toBe('local');
    expect(profiles[1].name).toBe('');
    expect(profiles[1].baseUrl).toBe('');
    expect(profiles[1].model).toBe('');
  });

  it('makes duplicate or unsafe ids unique and stable', () => {
    const profiles = normalizeOpenAiProfiles([
      { id: 'work', name: 'A', baseUrl: 'https://a.example.com', model: 'm' },
      { id: 'work', name: 'B', baseUrl: 'https://b.example.com', model: 'm' },
      { id: 'a/b', name: 'C', baseUrl: 'https://c.example.com', model: 'm' },
    ]);
    expect(profiles.map((profile) => profile.id)).toEqual(['work', 'work-2', 'a-b']);
  });

  it('falls back to the first valid profile id', () => {
    const profiles = normalizeOpenAiProfiles([]);
    expect(normalizeOpenAiProfileId('missing', profiles)).toBe('default');
    expect(normalizeOpenAiProfileId(undefined, profiles)).toBe('default');
    expect(normalizeOpenAiProfileId('default', profiles)).toBe('default');
  });

  it('follows the selected profile id', () => {
    const profiles = [
      { id: 'one', name: 'One', baseUrl: 'https://one.example.com', model: 'm1' },
      { id: 'two', name: 'Two', baseUrl: 'https://two.example.com', model: 'm2' },
    ];
    expect(activeOpenAiProfile({ openaiProfiles: profiles, openaiProfileId: 'two' }).name).toBe(
      'Two',
    );
    expect(activeOpenAiProfile({ openaiProfiles: profiles, openaiProfileId: 'gone' }).name).toBe(
      'One',
    );
    expect(activeOpenAiProfile({ openaiProfiles: [], openaiProfileId: 'x' }).id).toBe('default');
  });

  it('creates a new profile with a unique id and default endpoint', () => {
    const first = newOpenAiProfile(2, 1000);
    const second = newOpenAiProfile(3, 1000);
    expect(first.id).not.toBe(second.id);
    expect(first.baseUrl).toBe(DEFAULT_OPENAI_BASE_URL);
    expect(first.model).toBe(DEFAULT_OPENAI_MODEL);
    expect(first.name).toMatch(/OpenAI Compatible/);
  });

  it('requires https except local loopback', () => {
    expect(openaiBaseUrlError('')).toBeNull();
    expect(openaiBaseUrlError('https://api.openai.com/v1')).toBeNull();
    expect(openaiBaseUrlError('https://proxy.example.com/v1/')).toBeNull();
    expect(openaiBaseUrlError('http://localhost:11434/v1')).toBeNull();
    expect(openaiBaseUrlError('http://127.0.0.1:8080/v1')).toBeNull();
    expect(openaiBaseUrlError('http://[::1]:8080/v1')).toBeNull();
    expect(openaiBaseUrlError('http://proxy.example.com/v1')).toMatch(/https/);
    expect(openaiBaseUrlError('ftp://proxy.example.com/v1')).toMatch(/https/);
    expect(openaiBaseUrlError('not a url')).toMatch(/Base URL/);
  });
});
