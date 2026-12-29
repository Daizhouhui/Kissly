import type { AlignedWord } from './types';

/**
 * Needleman–Wunsch token alignment between the reference sequence and the
 * hypothesis sequence. Match cost 0; substitution / insertion / deletion cost
 * 1. Traceback walks the matrix and emits per-token alignment ops.
 *
 * Tie-breaking prefers a diagonal step (match / substitution) over an
 * insertion or deletion so contiguous mismatches stay on the diagonal.
 */
export function alignTokens(reference: string[], transcript: string[]): AlignedWord[] {
  const n = reference.length;
  const m = transcript.length;
  if (n === 0 && m === 0) return [];

  const dp: number[][] = Array.from({ length: n + 1 }, (_, i) => [i]);
  for (let j = 1; j <= m; j += 1) dp[0][j] = j;

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const matchCost = reference[i - 1] === transcript[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j - 1] + matchCost, dp[i - 1][j] + 1, dp[i][j - 1] + 1);
    }
  }

  const aligned: AlignedWord[] = [];
  let i = n;
  let j = m;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && reference[i - 1] === transcript[j - 1]) {
      aligned.push({
        status: 'correct',
        reference: reference[i - 1],
        transcript: transcript[j - 1],
        referenceIndex: i - 1,
        transcriptIndex: j - 1,
      });
      i -= 1;
      j -= 1;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      aligned.push({
        status: 'substituted',
        reference: reference[i - 1],
        transcript: transcript[j - 1],
        referenceIndex: i - 1,
        transcriptIndex: j - 1,
      });
      i -= 1;
      j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      aligned.push({
        status: 'missing',
        reference: reference[i - 1],
        referenceIndex: i - 1,
      });
      i -= 1;
    } else {
      aligned.push({
        status: 'inserted',
        transcript: transcript[j - 1],
        transcriptIndex: j - 1,
      });
      j -= 1;
    }
  }

  return aligned.reverse();
}

/** Classic Levenshtein edit distance for the character-level CER metric. */
export function levenshtein(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const current: number[] = new Array(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(prev[j - 1] + cost, prev[j] + 1, current[j - 1] + 1);
    }
    prev.splice(0, prev.length, ...current);
  }

  return prev[b.length];
}
