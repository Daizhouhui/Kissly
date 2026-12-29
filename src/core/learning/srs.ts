import type { ReviewGrade, ReviewResult, VocabularySummary, WordEntry } from './types';

/**
 * Spaced repetition scheduling.
 *
 * `ReviewScheduler` is the replaceable seam: the default implementation keeps
 * the legacy fixed 1/3/7/15-day intervals (three grades: known / fuzzy /
 * unknown). A full FSRS scheduler is approved for wave 2 and will implement the
 * same interface without touching repositories or UI.
 */

export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 15] as const;
export const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReviewScheduler {
  readonly id: string;
  schedule(entry: WordEntry, grade: ReviewGrade, now: number): ReviewResult;
}

export function createFixedIntervalScheduler(): ReviewScheduler {
  return {
    id: 'fixed-1-3-7-15',
    schedule(entry, grade, now) {
      const nextCount = Math.max(0, (entry.reviewCount ?? 0) + 1);
      if (grade === 'unknown') {
        return {
          mastery: 'new',
          reviewCount: nextCount,
          dueAt: now + REVIEW_INTERVAL_DAYS[0] * DAY_MS,
          lastReviewedAt: now,
        };
      }
      if (grade === 'fuzzy') {
        return {
          mastery: 'learning',
          reviewCount: nextCount,
          dueAt: now + REVIEW_INTERVAL_DAYS[0] * DAY_MS,
          lastReviewedAt: now,
        };
      }
      const index = Math.min(nextCount - 1, REVIEW_INTERVAL_DAYS.length - 1);
      return {
        mastery: 'known',
        reviewCount: nextCount,
        dueAt: now + REVIEW_INTERVAL_DAYS[index] * DAY_MS,
        lastReviewedAt: now,
      };
    },
  };
}

export const defaultReviewScheduler: ReviewScheduler = createFixedIntervalScheduler();

export function scheduleReview(
  entry: WordEntry,
  grade: ReviewGrade,
  now = Date.now(),
): ReviewResult {
  return defaultReviewScheduler.schedule(entry, grade, now);
}

export function isWordDue(entry: WordEntry, now = Date.now()): boolean {
  return entry.dueAt <= now;
}

export function dueWordCount(entries: WordEntry[], now = Date.now()): number {
  return entries.filter((entry) => isWordDue(entry, now)).length;
}

export function vocabularySummary(entries: WordEntry[], now = Date.now()): VocabularySummary {
  let due = 0;
  let learning = 0;
  let known = 0;
  let reviewing = 0;
  let familiar = 0;
  let fresh = 0;
  for (const entry of entries) {
    if (isWordDue(entry, now)) due += 1;
    if (entry.mastery === 'known') known += 1;
    else if (entry.mastery === 'learning') learning += 1;
    else if (entry.mastery === 'reviewing') reviewing += 1;
    else if (entry.mastery === 'familiar') familiar += 1;
    else fresh += 1;
  }
  return { total: entries.length, due, learning, known, new: fresh, reviewing, familiar };
}

/** Due first, then most recently updated, for the review queue. */
export function reviewQueue(entries: WordEntry[], now = Date.now()): WordEntry[] {
  return [...entries]
    .filter((entry) => isWordDue(entry, now))
    .sort(
      (a, b) => a.dueAt - b.dueAt || (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt),
    );
}
