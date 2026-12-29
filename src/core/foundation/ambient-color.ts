/**
 * Ambient (top-of-page) background colour pipeline for design spec §7.
 *
 * Pure colour maths only – no platform runtime imports (foundation layer rule).
 * The ambient layer is a decorative, low-chroma wash: dynamic cover colours are
 * converted to OKLCH, clamped to the §7 limits (light l ≥ 0.92 / c ≤ 0.07,
 * dark l ≤ 0.22 / c ≤ 0.05) and only ever used for the gradient itself –
 * text / card / border tokens never derive from it.
 */

export type AmbientMode = 'light' | 'dark';
export type AmbientStrength = 'soft' | 'strong';

export type AmbientGradient = {
  /** Top ambient colour (opaque). */
  top: string;
  /** Mid transition colour, blending into `base`. */
  mid: string;
  /** Page base colour; the gradient lands here. */
  base: string;
  /** How much of the screen height the ambient wash covers. */
  heightRatio: number;
};

export type AmbientTint = {
  /** OKLCH hue in degrees, 0–360. */
  hueDeg: number;
  /** Unclamped source chroma (clamped per mode inside buildAmbientGradient). */
  chroma: number;
};

export type RgbColor = { r: number; g: number; b: number };
export type OklchColor = { l: number; c: number; h: number };

/** §7 clamp table: ambient lightness bound and max chroma per mode. */
export const AMBIENT_TOP_LIGHTNESS: Record<AmbientMode, number> = {
  light: 0.92,
  dark: 0.22,
};

export const AMBIENT_MAX_CHROMA: Record<AmbientMode, number> = {
  light: 0.07,
  dark: 0.05,
};

const AMBIENT_MIN_CHROMA: Record<AmbientMode, number> = {
  light: 0.02,
  dark: 0.008,
};

/** Source chroma at which the ambient wash reaches its clamped maximum. */
const FULL_CHROMA = 0.14;
const STRENGTH_FACTOR: Record<AmbientStrength, number> = { soft: 0.82, strong: 1 };

/** Static rose fallback (spec §7.2) — used until a cover tint resolves, or offline. */
const STATIC_AMBIENT: Record<AmbientMode, Record<AmbientStrength, AmbientGradient>> = {
  light: {
    soft: { top: '#F4D8DC', mid: '#F5EDEF', base: '#F5F5FA', heightRatio: 0.6 },
    strong: { top: '#F2D0D9', mid: '#F5E7EC', base: '#F5F5FA', heightRatio: 0.68 },
  },
  dark: {
    soft: { top: '#1C1618', mid: '#141113', base: '#110F10', heightRatio: 0.58 },
    strong: { top: '#221A1C', mid: '#171315', base: '#110F10', heightRatio: 0.64 },
  },
};

const MIN_CANDIDATE_L = 0.28;
const MAX_CANDIDATE_L = 0.88;
const MID_LOW = 0.4;
const MID_HIGH = 0.78;
const MIN_TINT_CHROMA = 0.03;
const TOP_SAMPLE_COUNT = 6;

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function linearToSrgb(channel: number): number {
  const clamped = Math.max(0, Math.min(1, channel));
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function linearRgbToOklch(r: number, g: number, b: number): OklchColor {
  const okL = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const okM = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const okS = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(okL);
  const m_ = Math.cbrt(okM);
  const s_ = Math.cbrt(okS);
  const l = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  return { l, c: Math.sqrt(a * a + bb * bb), h: Math.atan2(bb, a) };
}

function toHexChannel(channel: number): string {
  return Math.round(Math.max(0, Math.min(1, channel)) * 255)
    .toString(16)
    .padStart(2, '0');
}

export function hexToOklch(hex: string): OklchColor {
  const value = hex.replace('#', '');
  const r = srgbToLinear(parseInt(value.slice(0, 2), 16) / 255);
  const g = srgbToLinear(parseInt(value.slice(2, 4), 16) / 255);
  const b = srgbToLinear(parseInt(value.slice(4, 6), 16) / 255);
  return linearRgbToOklch(r, g, b);
}

export function rgbToOklch(rgb: RgbColor): OklchColor {
  return linearRgbToOklch(
    srgbToLinear(rgb.r / 255),
    srgbToLinear(rgb.g / 255),
    srgbToLinear(rgb.b / 255),
  );
}

export function oklchToHex({ l, c, h }: OklchColor): string {
  const a = c * Math.cos(h);
  const bb = c * Math.sin(h);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * bb;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * bb;
  const s_ = l - 0.0894841775 * a - 1.291485548 * bb;
  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;
  const r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const b = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;
  return `#${toHexChannel(linearToSrgb(r))}${toHexChannel(linearToSrgb(g))}${toHexChannel(
    linearToSrgb(b),
  )}`.toUpperCase();
}

export function clampAmbientChroma(mode: AmbientMode, strength: AmbientStrength, chroma: number) {
  const maxC = AMBIENT_MAX_CHROMA[mode];
  const normalized = Math.min(1, Math.max(0, chroma / FULL_CHROMA));
  const scaled = maxC * normalized * STRENGTH_FACTOR[strength];
  return Math.min(maxC, Math.max(AMBIENT_MIN_CHROMA[mode], scaled));
}

function angularDelta(a: number, b: number): number {
  let delta = Math.abs(a - b) % (Math.PI * 2);
  if (delta > Math.PI) delta = Math.PI * 2 - delta;
  return delta;
}

/**
 * Quantise an OKLCH colour to a #RRGGBB hex while guaranteeing the §7 clamps
 * still hold after 8-bit rounding, preferring candidates that keep the hue.
 */
function fitAmbientHex(mode: AmbientMode, l: number, c: number, h: number): string {
  const maxC = AMBIENT_MAX_CHROMA[mode];
  const minC = AMBIENT_MIN_CHROMA[mode];
  const bound = AMBIENT_TOP_LIGHTNESS[mode];
  const lightnessOk = (v: number) => (mode === 'light' ? v >= bound : v <= bound);
  let bestHex = oklchToHex({ l, c, h });
  let bestScore = Number.POSITIVE_INFINITY;
  for (let lStep = 0; lStep <= 12; lStep++) {
    const candL = mode === 'light' ? l + lStep * 0.001 : l - lStep * 0.001;
    for (let cStep = 0; cStep <= 40; cStep++) {
      const candC = Math.min(maxC, Math.max(minC, c * (1 - cStep * 0.01)));
      const hex = oklchToHex({ l: candL, c: candC, h });
      const actual = hexToOklch(hex);
      if (!lightnessOk(actual.l)) continue;
      if (actual.c > maxC + 0.0001) continue;
      const score =
        angularDelta(actual.h, h) * 5 + Math.abs(actual.c - c) * 10 + Math.abs(actual.l - l) * 20;
      if (score < bestScore) {
        bestScore = score;
        bestHex = hex;
      }
    }
  }
  return bestHex;
}

/**
 * Build the ambient gradient for a page.
 * Without a tint the static rose fallback (§7.2) is returned unchanged.
 * With a tint only the hue is reused; lightness and chroma stay inside the §7 clamps.
 */
export function buildAmbientGradient(
  mode: AmbientMode,
  strength: AmbientStrength = 'soft',
  tint?: AmbientTint | null,
): AmbientGradient {
  const fallback = STATIC_AMBIENT[mode][strength];
  if (!tint || !Number.isFinite(tint.hueDeg) || !Number.isFinite(tint.chroma)) return fallback;

  const hueDeg = ((tint.hueDeg % 360) + 360) % 360;
  const hue = (hueDeg * Math.PI) / 180;
  const topL = AMBIENT_TOP_LIGHTNESS[mode];
  const topC = clampAmbientChroma(mode, strength, tint.chroma);
  const base = hexToOklch(fallback.base);
  const top = fitAmbientHex(mode, topL, topC, hue);
  const mid = fitAmbientHex(
    mode,
    topL + (base.l - topL) * 0.62,
    topC + (base.c - topC) * 0.62,
    hue,
  );
  return { top, mid, base: fallback.base, heightRatio: fallback.heightRatio };
}

/**
 * Pick an ambient tint from sampled cover colours.
 * Chooses the most chromatic mid-lightness samples (spec §7.1: 色度最高、亮度中档)
 * and averages them on the colour wheel so a single noisy block cannot dominate.
 */
export function pickDominantTint(blocks: readonly RgbColor[]): AmbientTint | null {
  const candidates: OklchColor[] = [];
  for (const block of blocks) {
    const oklch = rgbToOklch(block);
    if (oklch.l < MIN_CANDIDATE_L || oklch.l > MAX_CANDIDATE_L || oklch.c < MIN_TINT_CHROMA) {
      continue;
    }
    candidates.push(oklch);
  }
  if (candidates.length === 0) return null;

  const mid = candidates.filter((o) => o.l >= MID_LOW && o.l <= MID_HIGH);
  const pool = mid.length > 0 ? mid : candidates;
  pool.sort((a, b) => b.c - a.c);
  const top = pool.slice(0, Math.min(TOP_SAMPLE_COUNT, pool.length));

  let sumA = 0;
  let sumB = 0;
  for (const o of top) {
    sumA += o.c * Math.cos(o.h);
    sumB += o.c * Math.sin(o.h);
  }
  const meanA = sumA / top.length;
  const meanB = sumB / top.length;
  const chroma = Math.sqrt(meanA * meanA + meanB * meanB);
  if (chroma < MIN_TINT_CHROMA) return null;
  const hueDeg = ((Math.atan2(meanB, meanA) * 180) / Math.PI + 360) % 360;
  return { hueDeg, chroma };
}
