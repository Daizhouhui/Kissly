import type { Cue, CueSearchMatch } from './types';

export const SEARCH_DEFAULT_LIMIT = 60;

export function normalizeSearchQuery(query: string): string {
  return String(query ?? '')
    .trim()
    .toLowerCase();
}

export function makeSnippet(text: string, needle: string): string {
  const lower = text.toLowerCase();
  const at = lower.indexOf(needle);
  if (at < 0) return text.trim();
  const start = Math.max(0, at - 16);
  const end = Math.min(text.length, at + needle.length + 24);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

export function matchCue(cue: Cue, index: number, needle: string): CueSearchMatch | null {
  if (!needle) return null;
  const original = String(cue.text ?? '');
  const translation = String(cue.translation ?? '');
  const inOriginal = original.toLowerCase().includes(needle);
  const inTranslation = translation.toLowerCase().includes(needle);
  if (!inOriginal && !inTranslation) return null;
  return {
    index,
    cue,
    field: inOriginal && inTranslation ? 'both' : inOriginal ? 'original' : 'translation',
    snippet: makeSnippet(inOriginal ? original : translation, needle),
  };
}

export function searchCues(
  cues: Cue[],
  query: string,
  limit = SEARCH_DEFAULT_LIMIT,
): CueSearchMatch[] {
  const needle = normalizeSearchQuery(query);
  if (!needle || !Array.isArray(cues)) return [];
  const result: CueSearchMatch[] = [];
  for (let index = 0; index < cues.length; index += 1) {
    const match = matchCue(cues[index], index, needle);
    if (!match) continue;
    result.push(match);
    if (result.length >= limit) break;
  }
  return result;
}
