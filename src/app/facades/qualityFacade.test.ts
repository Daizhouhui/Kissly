import { createMemoryKeyValueStore } from '@/src/core/foundation';
import {
  loadQualityPref,
  QUALITY_FIXED_OPTIONS,
  QUALITY_PREF_KEY,
  saveQualityPref,
} from './qualityFacade';

describe('qualityFacade', () => {
  it('defaults to auto when nothing is stored', async () => {
    const kv = createMemoryKeyValueStore();
    expect(await loadQualityPref(kv)).toBe('auto');
  });

  it('saves and loads a valid preference', async () => {
    const kv = createMemoryKeyValueStore();
    expect(await saveQualityPref(kv, 'hd1080')).toBe(true);
    expect(await kv.get(QUALITY_PREF_KEY)).toBe('hd1080');
    expect(await loadQualityPref(kv)).toBe('hd1080');
  });

  it('ignores invalid stored values and rejects invalid saves', async () => {
    const kv = createMemoryKeyValueStore({ [QUALITY_PREF_KEY]: 'ultra-8k' });
    expect(await loadQualityPref(kv)).toBe('auto');
    expect(await saveQualityPref(kv, 'ultra-8k' as never)).toBe(false);
  });

  it('exposes fixed options with unique values', () => {
    const values = QUALITY_FIXED_OPTIONS.map((option) => option.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values[0]).toBe('auto');
  });
});
