import type { Cue } from './types';

/** F-06：播放页字幕搜索（原文 + 译文，不区分大小写）。 */

export type CueSearchMatch = {
  index: number;
  cue: Cue;
  field: 'original' | 'translation' | 'both';
  snippet: string;
};

export function normalizeSearchQuery(query: string): string {
  return String(query ?? '').trim().toLowerCase();
}

function makeSnippet(text: string, query: string): string {
  const lower = text.toLowerCase();
  const at = lower.indexOf(query);
  if (at < 0) return text.trim();
  const start = Math.max(0, at - 16);
  const end = Math.min(text.length, at + query.length + 24);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

export function searchCues(
  cues: Cue[],
  query: string,
  limit = 60
): CueSearchMatch[] {
  const needle = normalizeSearchQuery(query);
  if (!needle || !Array.isArray(cues)) return [];
  const result: CueSearchMatch[] = [];
  for (let index = 0; index < cues.length; index += 1) {
    const cue = cues[index];
    const original = String(cue.text ?? '');
    const translation = String(cue.translation ?? '');
    const inOriginal = original.toLowerCase().includes(needle);
    const inTranslation = translation.toLowerCase().includes(needle);
    if (!inOriginal && !inTranslation) continue;
    result.push({
      index,
      cue,
      field: inOriginal && inTranslation ? 'both' : inOriginal ? 'original' : 'translation',
      snippet: makeSnippet(inOriginal ? original : translation, needle),
    });
    if (result.length >= limit) break;
  }
  return result;
}