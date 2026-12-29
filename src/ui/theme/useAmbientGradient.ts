import { useEffect, useMemo, useState } from 'react';
import {
  buildAmbientGradient,
  type AmbientGradient,
  type AmbientStrength,
  type AmbientTint,
  type ThemeMode,
} from '@/src/core/foundation';
import { getCachedCoverTint, sampleCoverTint } from './cover-color';

export type { AmbientGradient, AmbientStrength };

/**
 * What drives the ambient wash for a page:
 * - `cover`: sample the cover image (YouTube mqdefault) and reuse its dominant hue;
 * - `tint`: an explicit hue/chroma (caller already knows the colour);
 * - `static`: the fixed rose fallback from design spec §7.2.
 */
export type AmbientSource =
  | { kind: 'static' }
  | { kind: 'tint'; hueDeg: number; chroma?: number }
  | { kind: 'cover'; coverUri: string; cacheKey: string };

export const STATIC_AMBIENT_SOURCE: AmbientSource = { kind: 'static' };

/** Chroma assumed when a `tint` source omits it (full-strength clamp). */
const DEFAULT_TINT_CHROMA = 0.14;

type ResolvedCoverTint = { key: string; tint: AmbientTint | null };

export function useAmbientGradient(
  mode: ThemeMode,
  strength: AmbientStrength = 'soft',
  source: AmbientSource = STATIC_AMBIENT_SOURCE,
): AmbientGradient {
  const sourceKind = source.kind;
  const coverKey = source.kind === 'cover' ? source.cacheKey : '';
  const coverUri = source.kind === 'cover' ? source.coverUri : '';
  const tintHue = source.kind === 'tint' ? source.hueDeg : 0;
  const tintChroma = source.kind === 'tint' ? (source.chroma ?? DEFAULT_TINT_CHROMA) : 0;

  const [resolved, setResolved] = useState<ResolvedCoverTint | null>(() => {
    if (!coverKey) return null;
    return { key: coverKey, tint: getCachedCoverTint(coverKey) ?? null };
  });

  useEffect(() => {
    if (!coverKey || !coverUri) return;
    const cached = getCachedCoverTint(coverKey);
    if (cached !== undefined) {
      setResolved({ key: coverKey, tint: cached });
      return;
    }
    let active = true;
    setResolved((prev) => (prev && prev.key === coverKey ? prev : { key: coverKey, tint: null }));
    // The sampled JPEG decode is a synchronous ~10–20ms JS task; defer it one
    // macrotask so it lands after the current render / input handling finishes.
    const timer = setTimeout(() => {
      void sampleCoverTint(coverUri, coverKey).then((tint) => {
        if (active) setResolved({ key: coverKey, tint });
      });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [coverKey, coverUri]);

  const tint = useMemo<AmbientTint | undefined>(() => {
    if (sourceKind === 'tint') return { hueDeg: tintHue, chroma: tintChroma };
    if (sourceKind === 'cover' && resolved && resolved.key === coverKey && resolved.tint) {
      return resolved.tint;
    }
    return undefined;
  }, [sourceKind, tintHue, tintChroma, resolved, coverKey]);

  return useMemo(() => buildAmbientGradient(mode, strength, tint), [mode, strength, tint]);
}
