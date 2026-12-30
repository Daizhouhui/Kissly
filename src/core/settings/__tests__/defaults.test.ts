import { DEFAULT_SETTINGS, TARGET_LANGUAGES, targetLanguageLabel } from '../defaults';

describe('settings defaults', () => {
  it('resolves every target language native name and falls back to the code', () => {
    for (const entry of TARGET_LANGUAGES) {
      expect(targetLanguageLabel(entry.code).length).toBeGreaterThan(0);
    }
    expect(targetLanguageLabel('xx-unknown')).toBe('xx-unknown');
  });

  it('keeps a non-empty default OpenAI profile name', () => {
    expect(DEFAULT_SETTINGS.openaiProfiles[0].name.length).toBeGreaterThan(0);
  });

  it('defaults subtitle edge style to none', () => {
    expect(DEFAULT_SETTINGS.subtitle.edgeStyle).toBe('none');
  });
});
