import {
  autoCacheProviders,
  buildProviderChain,
  isPaidFallbackProvider,
  moveAutoOrderItem,
  normalizeAutoFreeOrder,
  normalizeAutoPaidOrder,
} from '../routing';
import { computeEngineDomSlots, shiftedDragSlot } from '../engineDragLayout';
import { cueCacheMatches, pickBestCueCache } from '../cache/cacheSelection';
import type { AutoFreeProviderId, AutoPaidProviderId, ProviderId } from '../../settings';

const base: {
  provider: ProviderId;
  autoFallbackDeepSeek: boolean;
  autoFreeOrder: AutoFreeProviderId[];
  autoPaidOrder: AutoPaidProviderId[];
} = {
  provider: 'auto',
  autoFallbackDeepSeek: true,
  autoFreeOrder: ['microsoft', 'google', 'google2'],
  autoPaidOrder: ['deepseek', 'siliconflow', 'openrouter', 'openai'],
};

describe('translation routing / auto order', () => {
  it('falls back to defaults for missing or malformed free order', () => {
    expect(normalizeAutoFreeOrder(undefined)).toEqual(['microsoft', 'google', 'google2']);
    expect(normalizeAutoFreeOrder('google')).toEqual(['microsoft', 'google', 'google2']);
    expect(normalizeAutoFreeOrder(['google', 'system', 'google'])).toEqual([
      'google',
      'microsoft',
      'google2',
    ]);
  });

  it('removes duplicates and appends missing paid engines', () => {
    expect(
      normalizeAutoPaidOrder(['openai', 'openai', 'openrouter', 'unknown', 'deepseek']),
    ).toEqual(['openai', 'openrouter', 'deepseek', 'siliconflow']);
  });

  it('inserts OpenRouter before the old OpenAI tail on migration', () => {
    expect(normalizeAutoPaidOrder(['deepseek', 'siliconflow', 'openai'])).toEqual([
      'deepseek',
      'siliconflow',
      'openrouter',
      'openai',
    ]);
  });

  it('moves an engine to the target slot and ignores invalid indexes', () => {
    expect(moveAutoOrderItem(['microsoft', 'google', 'google2'], 0, 2)).toEqual([
      'google',
      'google2',
      'microsoft',
    ]);
    expect(moveAutoOrderItem(['microsoft', 'google', 'google2'], 2, 0)).toEqual([
      'google2',
      'microsoft',
      'google',
    ]);
    expect(moveAutoOrderItem(['microsoft', 'google', 'google2'], 1, 1)).toEqual([
      'microsoft',
      'google',
      'google2',
    ]);
    expect(moveAutoOrderItem(['microsoft', 'google', 'google2'], -1, 0)).toEqual([
      'microsoft',
      'google',
      'google2',
    ]);
    expect(moveAutoOrderItem(['microsoft', 'google', 'google2'], 0, 5)).toEqual([
      'microsoft',
      'google',
      'google2',
    ]);
  });

  it('auto mode follows the custom free order', () => {
    expect(
      buildProviderChain({
        ...base,
        autoFreeOrder: ['google2', 'google', 'microsoft'],
        autoFallbackDeepSeek: false,
      }),
    ).toEqual(['google2', 'google', 'microsoft']);
  });

  it('appends paid engines in the custom order', () => {
    expect(
      buildProviderChain({
        ...base,
        autoFreeOrder: ['google', 'microsoft', 'google2'],
        autoPaidOrder: ['openai', 'deepseek', 'siliconflow', 'openrouter'],
      }),
    ).toEqual([
      'google',
      'microsoft',
      'google2',
      'openai',
      'deepseek',
      'siliconflow',
      'openrouter',
    ]);
  });

  it('keeps auto on free engines when fallback is off', () => {
    expect(buildProviderChain({ ...base, autoFallbackDeepSeek: false })).toEqual([
      'microsoft',
      'google',
      'google2',
    ]);
  });

  it('keeps the paid safety net for a manual free engine', () => {
    expect(
      buildProviderChain({
        ...base,
        provider: 'google',
        autoPaidOrder: ['openai', 'deepseek', 'siliconflow', 'openrouter'],
      }),
    ).toEqual(['google', 'openai', 'deepseek', 'siliconflow', 'openrouter']);
  });

  it('never silently switches away from a manual paid engine', () => {
    expect(buildProviderChain({ ...base, provider: 'openai' })).toEqual(['openai']);
    expect(buildProviderChain({ ...base, provider: 'deepseek' })).toEqual(['deepseek']);
  });

  it('classifies paid fallback providers', () => {
    expect(isPaidFallbackProvider({ provider: 'auto', autoFallbackDeepSeek: true }, 'deepseek')).toBe(
      true,
    );
    expect(isPaidFallbackProvider({ provider: 'google', autoFallbackDeepSeek: true }, 'openai')).toBe(
      true,
    );
    expect(
      isPaidFallbackProvider({ provider: 'deepseek', autoFallbackDeepSeek: true }, 'deepseek'),
    ).toBe(false);
    expect(isPaidFallbackProvider({ provider: 'auto', autoFallbackDeepSeek: false }, 'deepseek')).toBe(
      false,
    );
  });

  it('auto cache lookup covers every provider', () => {
    expect(autoCacheProviders()).toEqual([
      'auto',
      'system',
      'microsoft',
      'google',
      'google2',
      'deepseek',
      'siliconflow',
      'openrouter',
      'openai',
    ]);
  });
});

describe('translation engine drag layout', () => {
  it('maps fixed DOM order to current business slots', () => {
    expect(
      computeEngineDomSlots(['google', 'google2', 'microsoft'], ['microsoft', 'google', 'google2']),
    ).toEqual([1, 2, 0]);
    expect(
      computeEngineDomSlots(
        ['deepseek', 'siliconflow', 'openrouter', 'openai'],
        ['siliconflow', 'openrouter', 'deepseek', 'openai'],
      ),
    ).toEqual([2, 0, 1, 3]);
  });

  it('falls back to DOM index for rows missing from the order', () => {
    expect(computeEngineDomSlots(['a', 'b', 'c'], ['c', 'a'])).toEqual([1, 1, 0]);
  });

  it('shifts slots without holes', () => {
    expect(shiftedDragSlot(0, 0, 2)).toBe(0);
    expect(shiftedDragSlot(1, 0, 2)).toBe(0);
    expect(shiftedDragSlot(2, 0, 2)).toBe(1);
    expect(shiftedDragSlot(3, 0, 2)).toBe(3);
    expect(shiftedDragSlot(0, 2, 0)).toBe(1);
    expect(shiftedDragSlot(1, 2, 0)).toBe(2);
    expect(shiftedDragSlot(2, 2, 0)).toBe(2);
    expect(shiftedDragSlot(3, 2, 0)).toBe(3);
    expect(shiftedDragSlot(1, 1, 1)).toBe(1);
  });

  it('keeps unique slots after any drag and matches the committed order', () => {
    const order = ['microsoft', 'google', 'google2'];
    for (let from = 0; from < order.length; from += 1) {
      for (let to = 0; to < order.length; to += 1) {
        const slots = computeEngineDomSlots(order, order);
        const afterDrag = slots.map((slot, domIndex) =>
          domIndex === from ? to : shiftedDragSlot(slot, from, to),
        );
        expect([...afterDrag].sort((a, b) => a - b)).toEqual([0, 1, 2]);
        expect(computeEngineDomSlots(order, moveAutoOrderItem(order, from, to))).toEqual(afterDrag);
      }
    }
  });
});

describe('translation cache selection', () => {
  const cues = [
    { start: 0, end: 1, text: 'one' },
    { start: 1, end: 2, text: 'two' },
    { start: 2, end: 3, text: 'three' },
  ];

  function entry(at: number, provider: string, translations: string[]) {
    return {
      at,
      value: {
        provider: provider as 'microsoft',
        cues: cues.map((cue, index) => ({
          ...cue,
          translation: translations[index] ?? '',
        })),
      },
    };
  }

  it('prefers the cache with the most translated lines', () => {
    const picked = pickBestCueCache(cues, [
      entry(10, 'microsoft', ['一', '二']),
      entry(20, 'deepseek', ['一', '二', '三']),
    ]);
    expect(picked?.provider).toBe('deepseek');
    expect(picked?.translations).toEqual(['一', '二', '三']);
  });

  it('breaks coverage ties by recency', () => {
    const picked = pickBestCueCache(cues, [
      entry(10, 'microsoft', ['一', '二']),
      entry(20, 'google', ['一', '二']),
    ]);
    expect(picked?.provider).toBe('google');
  });

  it('ignores caches for a different cue list or with no translations', () => {
    const other = {
      at: 99,
      value: {
        provider: 'deepseek' as const,
        cues: cues.map((cue) => ({ ...cue, text: `${cue.text} changed`, translation: 'x' })),
      },
    };
    expect(pickBestCueCache(cues, [other])).toBeNull();
    expect(pickBestCueCache(cues, [entry(10, 'google', ['', '', ''])])).toBeNull();
    expect(cueCacheMatches(cues, other.value)).toBe(false);
  });

  it('tolerates sub-2ms timing drift but not text changes', () => {
    const drifted = {
      provider: 'google' as const,
      cues: cues.map((cue, index) => ({
        ...cue,
        start: cue.start + (index === 0 ? 0.001 : 0),
        translation: '译',
      })),
    };
    expect(cueCacheMatches(cues, drifted)).toBe(true);
    expect(
      cueCacheMatches(cues, {
        ...drifted,
        cues: drifted.cues.map((cue, index) => (index === 1 ? { ...cue, text: 'changed' } : cue)),
      }),
    ).toBe(false);
  });
});
