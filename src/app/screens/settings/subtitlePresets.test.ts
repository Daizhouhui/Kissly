import {
  DEFAULT_SETTINGS,
  SUBTITLE_PRESETS as CORE_PRESETS,
  type SubtitlePrefs,
  type SubtitleStylePatch,
} from '@/src/core/settings';
import {
  defaultSubtitleStylePatch,
  matchesSubtitlePatch,
  pickSubtitleStyle,
  STYLE_PATCH_KEYS,
  SUBTITLE_PRESETS,
} from './subtitlePresets';

describe('subtitlePresets', () => {
  it('reuses core contract preset ids and patches; no inline preset copies', () => {
    expect(SUBTITLE_PRESETS.map((preset) => preset.id)).toEqual(
      CORE_PRESETS.map((preset) => preset.id),
    );
    for (const ui of SUBTITLE_PRESETS) {
      const core = CORE_PRESETS.find((item) => item.id === ui.id);
      expect(core).toBeDefined();
      expect(ui.patch).toEqual(core!.patch);
      for (const key of Object.keys(ui.patch) as Array<keyof SubtitleStylePatch>) {
        expect(STYLE_PATCH_KEYS).toContain(key);
      }
    }
  });

  it('the default preset patch matches the default subtitle appearance', () => {
    const defaults = DEFAULT_SETTINGS.subtitle;
    const defaultPatch = SUBTITLE_PRESETS.find((preset) => preset.id === 'default')!.patch;
    expect(defaultPatch).toEqual({
      fontSize: defaults.fontSize,
      landscapeFontSize: defaults.landscapeFontSize,
      mode: defaults.mode,
      backgroundOpacity: defaults.backgroundOpacity,
      originalFont: defaults.originalFont,
      translationFont: defaults.translationFont,
      originalWeight: defaults.originalWeight,
      translationWeight: defaults.translationWeight,
      landscapePosition: defaults.landscapePosition,
      originalColor: defaults.originalColor,
      translationColor: defaults.translationColor,
      edgeStyle: defaults.edgeStyle,
    });
  });

  it('pickSubtitleStyle extracts style fields only and omits behavior switches', () => {
    const style = pickSubtitleStyle(DEFAULT_SETTINGS.subtitle);
    expect(Object.keys(style).sort()).toEqual([...STYLE_PATCH_KEYS].sort());
    expect(style.edgeStyle).toBe(DEFAULT_SETTINGS.subtitle.edgeStyle);
    expect('showOnVideo' in style).toBe(false);
    expect('autoNext' in style).toBe(false);
    expect('transcript' in style).toBe(false);
  });

  it('keeps the contract preset edgeStyle: only cinema uses shadow', () => {
    const byId = new Map(SUBTITLE_PRESETS.map((preset) => [preset.id, preset.patch]));
    expect(byId.get('default')?.edgeStyle).toBe('none');
    expect(byId.get('compact')?.edgeStyle).toBe('none');
    expect(byId.get('cinema')?.edgeStyle).toBe('shadow');
    expect(byId.get('focus')?.edgeStyle).toBe('none');
  });

  it('defaultSubtitleStylePatch equals the default style and omits behavior switches', () => {
    const patch = defaultSubtitleStylePatch();
    expect(patch).toEqual(pickSubtitleStyle(DEFAULT_SETTINGS.subtitle));
    expect('repeatCount' in patch).toBe(false);
    expect('repeatInterval' in patch).toBe(false);
    expect('listeningOriginalMode' in patch).toBe(false);
  });

  it('matchesSubtitlePatch compares fields one by one with numeric tolerance', () => {
    const base = DEFAULT_SETTINGS.subtitle;
    expect(matchesSubtitlePatch(base, pickSubtitleStyle(base))).toBe(true);

    const changed: SubtitlePrefs = { ...base, fontSize: base.fontSize + 2 };
    expect(matchesSubtitlePatch(changed, pickSubtitleStyle(base))).toBe(false);

    const tolerant: SubtitlePrefs = { ...base, landscapePosition: base.landscapePosition + 0.0001 };
    expect(matchesSubtitlePatch(tolerant, pickSubtitleStyle(base))).toBe(true);
  });
});
