import { alignTokens, levenshtein } from './alignment';
import { normalizeText, normalizeTokens } from './normalize';
import type {
  AlignedWord,
  EvaluationInput,
  FluencyReason,
  Score01,
  SpeakingCounts,
  SpeakingScore,
  SpeakingTiming,
} from './types';

const clamp01 = (value: number): Score01 => Math.min(1, Math.max(0, value));

/** Ideal English shadowing band: 90–170 words per minute. */
const WPM_IDEAL_LOW = 90;
const WPM_IDEAL_HIGH = 170;
const WPM_SLOW_FLOOR = 0;
const WPM_FAST_CEILING = 240;

function countAligned(aligned: AlignedWord[]): SpeakingCounts {
  const counts: SpeakingCounts = {
    reference: 0,
    correct: 0,
    substituted: 0,
    missing: 0,
    inserted: 0,
  };
  for (const word of aligned) {
    if (word.reference !== undefined) counts.reference += 1;
    switch (word.status) {
      case 'correct':
        counts.correct += 1;
        break;
      case 'substituted':
        counts.substituted += 1;
        break;
      case 'missing':
        counts.missing += 1;
        break;
      case 'inserted':
        counts.inserted += 1;
        break;
    }
  }
  return counts;
}

/** Score the speaking rate against the ideal wpm band; 0 outside the floors. */
function rateScoreForWpm(wpm: number): Score01 {
  if (!Number.isFinite(wpm)) return 0;
  if (wpm >= WPM_IDEAL_LOW && wpm <= WPM_IDEAL_HIGH) return 1;
  if (wpm < WPM_IDEAL_LOW) {
    if (wpm <= WPM_SLOW_FLOOR) return 0;
    return clamp01(wpm / WPM_IDEAL_LOW);
  }
  return clamp01(Math.max(0, 1 - (wpm - WPM_IDEAL_HIGH) / (WPM_FAST_CEILING - WPM_IDEAL_HIGH)));
}

/**
 * Penalize pauses beyond one pause per 10 seconds of speech. No pause data
 * means no penalty (neutral 1), because an absent signal is not evidence.
 */
function pauseScoreFor(pauses: number, durationSeconds: number): Score01 {
  if (!Number.isFinite(pauses) || pauses <= 0) return 1;
  const ideal = Math.max(1, Math.floor(durationSeconds / 10));
  return clamp01(Math.max(0, 1 - Math.max(0, pauses - ideal) / ideal));
}

type FluencyOutcome = {
  fluency: Score01 | null;
  reason: FluencyReason;
  wpm: number | null;
};

function computeFluency(timing: SpeakingTiming | undefined, spokenWords: number): FluencyOutcome {
  const words = timing?.words ?? [];
  const explicitDuration = timing?.durationSeconds;
  const inferredDuration =
    explicitDuration ?? (words.length > 0 ? words[words.length - 1].end : undefined);

  if (
    inferredDuration === undefined ||
    !Number.isFinite(inferredDuration) ||
    inferredDuration <= 0
  ) {
    // Stable degradation rule: without any duration evidence the scorer does
    // not invent a fluency score; the overall composite drops the fluency
    // weight instead.
    return { fluency: null, reason: 'no-duration', wpm: null };
  }

  const spoken = spokenWords > 0 ? spokenWords : words.length;
  const wpm = spoken / (inferredDuration / 60);
  const rateScore = rateScoreForWpm(wpm);
  const pauseScore = pauseScoreFor(timing?.pauses ?? 0, inferredDuration);
  return {
    fluency: clamp01(0.6 * rateScore + 0.4 * pauseScore),
    reason: 'ok',
    wpm: Number.isFinite(wpm) ? wpm : null,
  };
}

function charErrorRate(reference: string, transcript: string): number {
  const ref = normalizeText(reference);
  const hyp = normalizeText(transcript);
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;
  return levenshtein(ref, hyp) / ref.length;
}

/**
 * Score one reference/transcript pair. Pure: no clock, no I/O, no injected
 * runtime. Timing evidence is optional; missing evidence degrades fluency to
 * null rather than guessing.
 */
export function evaluateTranscript(input: EvaluationInput): SpeakingScore {
  const referenceTokens = normalizeTokens(input.reference);
  const transcriptTokens = normalizeTokens(input.transcript);
  const aligned = alignTokens(referenceTokens, transcriptTokens);
  const counts = countAligned(aligned);

  const completeness =
    counts.reference === 0 ? 1 : (counts.correct + counts.substituted) / counts.reference;
  const accuracy = counts.reference === 0 ? 1 : counts.correct / counts.reference;
  const wer =
    counts.reference === 0
      ? counts.inserted === 0
        ? 0
        : 1
      : (counts.substituted + counts.missing + counts.inserted) / counts.reference;
  const cer = charErrorRate(input.reference, input.transcript);

  const { fluency, reason, wpm } = computeFluency(input.timing, transcriptTokens.length);

  const overall =
    fluency === null
      ? 0.5 * completeness + 0.5 * accuracy
      : 0.35 * completeness + 0.35 * accuracy + 0.3 * fluency;

  return {
    overall: clamp01(overall),
    dimensions: {
      completeness: clamp01(completeness),
      accuracy: clamp01(accuracy),
      fluency,
    },
    counts,
    wer,
    cer,
    aligned,
    fluencyReason: reason,
    wpm,
  };
}
