import {
  DEFAULT_SETTINGS,
  DESIGN_VERSION,
  migrateSettingsForDesign,
  normalizeAutoFreeOrder,
  normalizeAutoPaidOrder,
  normalizeCustomSubtitleTemplates,
  normalizeOpenAiProfileId,
  normalizeOpenAiProfiles,
  normalizeRequestTimeoutMs,
  normalizeSettings,
  resolveSettings,
  stabilizeSettings,
} from '../../src/core/settings';

describe('settings/normalize (legacy oracle)', () => {
  const dirty = {
    ...DEFAULT_SETTINGS,
    sourceLang: 'not-a-language',
    targetLang: null,
    learningLang: 'xx',
    provider: 'broken-engine',
    titleTranslationMode: 'broken',
    defaultTab: 'broken',
    discoverLayout: 'broken',
    theme: 'broken',
    themeAccent: 'broken',
    speechRate: Number.NaN,
    speechPitch: 99,
    speechAccent: 'broken',
    requestTimeoutMs: -1,
    wordAiDetailConfirmed: 'yes',
    updateUsePreview: 'yes',
    deepseekModel: '',
    deepseekThinking: 'yes',
    customSubtitleTemplates: [
      {
        id: 'dup',
        name: ' 我的样式 ',
        patch: { ...DEFAULT_SETTINGS.subtitle, originalColor: 'pink' },
      },
      { id: 'dup', name: '', patch: { fontSize: 'oops' } },
      'bad',
    ],
    subtitle: {
      ...DEFAULT_SETTINGS.subtitle,
      fontSize: 999,
      listeningFontSize: 999,
      landscapeFontSize: 1,
      mode: 'broken',
      landscapePosition: 'broken',
      backgroundOpacity: 2,
      scrollMode: 'broken',
      sentenceMode: 'broken',
      originalFont: 'broken',
      translationFont: 'broken',
      originalWeight: 'broken',
      translationWeight: 'broken',
      originalColor: 'broken',
      translationColor: 'broken',
      listeningOriginalMode: 'broken',
      listeningTranslationMode: 'broken',
      edgeStyle: 'outline',
      repeatCount: 0,
      repeatInterval: 99,
    },
  };

  it('repairs malformed values exactly like the legacy normalizer', () => {
    const fixed = normalizeSettings(dirty);
    expect(fixed.sourceLang).toBe(DEFAULT_SETTINGS.sourceLang);
    expect(fixed.targetLang).toBe(DEFAULT_SETTINGS.targetLang);
    expect(fixed.learningLang).toBe(DEFAULT_SETTINGS.learningLang);
    expect(fixed.provider).toBe(DEFAULT_SETTINGS.provider);
    expect(fixed.titleTranslationMode).toBe(DEFAULT_SETTINGS.titleTranslationMode);
    expect(fixed.defaultTab).toBe(DEFAULT_SETTINGS.defaultTab);
    expect(fixed.discoverLayout).toBe(DEFAULT_SETTINGS.discoverLayout);
    expect(fixed.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(fixed.themeAccent).toBe(DEFAULT_SETTINGS.themeAccent);
    expect(fixed.speechRate).toBe(DEFAULT_SETTINGS.speechRate);
    expect(fixed.speechPitch).toBe(2);
    expect(fixed.speechAccent).toBe(DEFAULT_SETTINGS.speechAccent);
    expect(fixed.requestTimeoutMs).toBe(5000);
    expect(fixed.wordAiDetailConfirmed).toBe(false);
    expect(fixed.updateUsePreview).toBe(false);
    expect(
      normalizeSettings({ ...DEFAULT_SETTINGS, updateUsePreview: true }).updateUsePreview,
    ).toBe(true);
    expect(fixed.deepseekModel).toBe(DEFAULT_SETTINGS.deepseekModel);
    expect(fixed.deepseekThinking).toBe(false);

    expect(fixed.subtitle.fontSize).toBe(36);
    expect(fixed.subtitle.listeningFontSize).toBe(28);
    expect(fixed.subtitle.landscapeFontSize).toBe(12);
    expect(fixed.subtitle.edgeStyle).toBe('none');
    expect(fixed.subtitle.mode).toBe(DEFAULT_SETTINGS.subtitle.mode);
    expect(fixed.subtitle.landscapePosition).toBe(DEFAULT_SETTINGS.subtitle.landscapePosition);
    expect('openaiBaseUrl' in fixed).toBe(false);
    expect('openaiModel' in fixed).toBe(false);
    expect(fixed.subtitle.backgroundOpacity).toBe(1);
    expect(fixed.subtitle.scrollMode).toBe(DEFAULT_SETTINGS.subtitle.scrollMode);
    expect(fixed.subtitle.sentenceMode).toBe(DEFAULT_SETTINGS.subtitle.sentenceMode);
    expect(fixed.subtitle.originalFont).toBe(DEFAULT_SETTINGS.subtitle.originalFont);
    expect(fixed.subtitle.translationFont).toBe(DEFAULT_SETTINGS.subtitle.translationFont);
    expect(fixed.subtitle.originalWeight).toBe(DEFAULT_SETTINGS.subtitle.originalWeight);
    expect(fixed.subtitle.translationWeight).toBe(DEFAULT_SETTINGS.subtitle.translationWeight);
    expect(fixed.subtitle.originalColor).toBe('auto');
    expect(fixed.subtitle.translationColor).toBe('auto');
    expect(fixed.customSubtitleTemplates.length).toBe(2);
    expect(fixed.customSubtitleTemplates[0].name).toBe('我的样式');
    expect(fixed.customSubtitleTemplates[0].patch.originalColor).toBe('pink');
    expect(fixed.customSubtitleTemplates[1].id).not.toBe(fixed.customSubtitleTemplates[0].id);
    expect(fixed.customSubtitleTemplates[1].name).toBe('自定义模板 2');
    expect(fixed.customSubtitleTemplates[1].patch.fontSize).toBe(20);
    expect(
      normalizeSettings({ ...DEFAULT_SETTINGS, customSubtitleTemplates: undefined })
        .customSubtitleTemplates.length,
    ).toBe(0);
    expect('originalTiming' in fixed.subtitle).toBe(false);
    expect(fixed.subtitle.listeningOriginalMode).toBe(
      DEFAULT_SETTINGS.subtitle.listeningOriginalMode,
    );
    expect(fixed.subtitle.listeningTranslationMode).toBe(
      DEFAULT_SETTINGS.subtitle.listeningTranslationMode,
    );
    expect(fixed.subtitle.repeatCount).toBe(1);
    expect(fixed.subtitle.repeatInterval).toBe(10);
  });

  it('keeps a valid shadow edge style and backfills missing/unknown values to none', () => {
    const withEdge = (edgeStyle: unknown) =>
      normalizeSettings({
        ...DEFAULT_SETTINGS,
        subtitle: { ...DEFAULT_SETTINGS.subtitle, edgeStyle },
      }).subtitle.edgeStyle;
    expect(withEdge('shadow')).toBe('shadow');
    expect(withEdge('outline')).toBe('none');
    expect(withEdge(undefined)).toBe('none');
    expect(withEdge(null)).toBe('none');
  });

  it('clamps landscape position continuously', () => {
    const withPosition = (landscapePosition: unknown) =>
      normalizeSettings({
        ...DEFAULT_SETTINGS,
        subtitle: { ...DEFAULT_SETTINGS.subtitle, landscapePosition },
      }).subtitle.landscapePosition;
    expect(withPosition(0)).toBe(0);
    expect(withPosition(1)).toBe(1);
    expect(withPosition(0.37)).toBe(0.37);
    expect(withPosition(9)).toBe(1);
    expect(withPosition(-1)).toBe(0);
    expect(withPosition('invalid')).toBe(DEFAULT_SETTINGS.subtitle.landscapePosition);
  });

  it('drops unknown top-level keys and keeps the six object keys', () => {
    const fixed = normalizeSettings({ ...DEFAULT_SETTINGS, unknownKey: 1 });
    expect('unknownKey' in fixed).toBe(false);
    const complexKeys = Object.entries(fixed)
      .filter(([, value]) => value !== null && typeof value === 'object')
      .map(([key]) => key)
      .sort();
    expect(complexKeys).toEqual([
      'autoFreeOrder',
      'autoPaidOrder',
      'customSubtitleTemplates',
      'openaiProfiles',
      'subtitle',
      'webdav',
    ]);
  });

  it('normalizes provider orders, profiles and templates', () => {
    expect(normalizeAutoFreeOrder(['google', 'google', 'bogus'])).toEqual([
      'google',
      'microsoft',
      'google2',
    ]);
    expect(normalizeAutoPaidOrder(['openai', 'deepseek'])).toEqual([
      'openrouter',
      'openai',
      'deepseek',
      'siliconflow',
    ]);
    expect(normalizeAutoPaidOrder(undefined)).toEqual(DEFAULT_SETTINGS.autoPaidOrder);
    const profiles = normalizeOpenAiProfiles([
      { id: 'dup', name: ' A ', baseUrl: 'https://a', model: 'm' },
      { id: 'dup', name: '', baseUrl: '', model: '' },
      'bad',
    ]);
    expect(profiles[0].id).toBe('dup');
    expect(profiles[0].name).toBe('A');
    expect(profiles[1].id).toBe('dup-2');
    expect(profiles[1].name).toBe('OpenAI 兼容 2');
    expect(profiles[1].baseUrl).toBe('https://api.openai.com/v1');
    expect(normalizeOpenAiProfiles([]).length).toBe(1);
    expect(normalizeOpenAiProfileId('missing', profiles)).toBe('dup');
    expect(normalizeOpenAiProfileId('dup-2', profiles)).toBe('dup-2');
    expect(normalizeRequestTimeoutMs('bad')).toBe(20000);
    expect(normalizeRequestTimeoutMs(1)).toBe(5000);
    expect(normalizeRequestTimeoutMs(999999)).toBe(120000);
    const templates = normalizeCustomSubtitleTemplates(
      Array.from({ length: 10 }, () => ({ id: 'same', patch: {} })),
    );
    expect(templates.length).toBe(8);
    expect(new Set(templates.map((item) => item.id)).size).toBe(8);
    expect(normalizeCustomSubtitleTemplates('nope')).toEqual([]);
  });

  it('migrates design versions idempotently and preserves user choices', () => {
    expect(DESIGN_VERSION).toBe(2);
    expect(DEFAULT_SETTINGS.designVersion).toBe(2);
    const input = normalizeSettings({
      ...DEFAULT_SETTINGS,
      discoverLayout: 'grid',
      themeAccent: 'violet',
      designVersion: 1,
    });
    const migrated = migrateSettingsForDesign(1, input);
    expect(migrated.discoverLayout).toBe('grid');
    expect(migrated.themeAccent).toBe('violet');
    expect(migrated.designVersion).toBe(DESIGN_VERSION);
    expect(input.designVersion).toBe(1);
    expect(migrateSettingsForDesign(1, migrated)).toEqual(migrated);
    expect('tabBarLiquidGlass' in migrated).toBe(false);
    const fromZero = migrateSettingsForDesign(0, { ...input, designVersion: 0 });
    expect(fromZero.designVersion).toBe(DESIGN_VERSION);
  });
});

describe('settings/stabilize and resolve chain', () => {
  it('returns prev when values are unchanged and reuses branches', () => {
    const prev = normalizeSettings(DEFAULT_SETTINGS);
    const same = stabilizeSettings(prev, normalizeSettings({ ...prev }));
    expect(same).toBe(prev);

    const withFont = stabilizeSettings(
      prev,
      normalizeSettings({
        ...prev,
        subtitle: { ...prev.subtitle, fontSize: prev.subtitle.fontSize + 2 },
      }),
    );
    expect(withFont).not.toBe(prev);
    expect(withFont.subtitle).not.toBe(prev.subtitle);
    expect(withFont.subtitle.fontSize).toBe(prev.subtitle.fontSize + 2);
    expect(withFont.subtitle.mode).toBe(prev.subtitle.mode);
    expect(withFont.autoFreeOrder).toBe(prev.autoFreeOrder);
    expect(withFont.autoPaidOrder).toBe(prev.autoPaidOrder);
    expect(withFont.openaiProfiles).toBe(prev.openaiProfiles);
    expect(withFont.customSubtitleTemplates).toBe(prev.customSubtitleTemplates);
    expect(withFont.webdav).toBe(prev.webdav);

    const reordered = stabilizeSettings(
      prev,
      normalizeSettings({ ...prev, autoFreeOrder: [...prev.autoFreeOrder].reverse() }),
    );
    expect(reordered.autoFreeOrder).not.toBe(prev.autoFreeOrder);

    const sameArrays = stabilizeSettings(
      prev,
      normalizeSettings({
        ...prev,
        autoFreeOrder: [...prev.autoFreeOrder],
        autoPaidOrder: [...prev.autoPaidOrder],
        openaiProfiles: prev.openaiProfiles.map((item) => ({ ...item })),
        subtitle: { ...prev.subtitle },
        webdav: { ...prev.webdav },
      }),
    );
    expect(sameArrays).toBe(prev);
    expect(stabilizeSettings(prev, prev)).toBe(prev);
  });

  it('handles empty/mismatched inputs defensively', () => {
    const prev = normalizeSettings(DEFAULT_SETTINGS);
    const next = normalizeSettings({ ...prev, theme: 'dark', extra: 1 });
    const stabilized = stabilizeSettings(prev, next);
    expect(stabilized).toEqual(next);
    expect(stabilizeSettings(undefined as never, next)).toBe(next);
  });

  it('resolves raw settings through migrate, normalize and stabilize', () => {
    const prev = normalizeSettings(DEFAULT_SETTINGS);
    const raw = { ...DEFAULT_SETTINGS, designVersion: 1, theme: 'dark', bogus: true };
    const resolved = resolveSettings(raw, prev);
    expect(resolved.theme).toBe('dark');
    expect(resolved.designVersion).toBe(DESIGN_VERSION);
    expect('bogus' in resolved).toBe(false);
    expect(resolveSettings(undefined).theme).toBe('system');
    expect(resolveSettings({ ...DEFAULT_SETTINGS, designVersion: 99 }).designVersion).toBe(99);
  });
});
