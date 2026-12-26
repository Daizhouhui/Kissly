import type { FavoriteItem, HistoryItem, SentenceFavorite } from '@/src/core/learning';

const BOM = '\uFEFF';

function cell(value: unknown): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function toCsv(header: string[], rows: unknown[][]): string {
  return (
    BOM + [header.map(cell).join(','), ...rows.map((row) => row.map(cell).join(','))].join('\n')
  );
}

export function historyToCsv(items: HistoryItem[]): string {
  return toCsv(
    ['videoId', 'title', 'author', 'progress', 'resumeAt', 'duration', 'lastWatchedAt', 'savedAt'],
    items.map((item) => [
      item.videoId,
      item.title,
      item.author,
      item.progress,
      item.resumeAt ?? '',
      item.duration ?? '',
      item.lastWatchedAt,
      item.savedAt,
    ]),
  );
}

export function favoritesToCsv(items: FavoriteItem[]): string {
  return toCsv(
    ['videoId', 'title', 'author', 'progress', 'duration', 'savedAt'],
    items.map((item) => [
      item.videoId,
      item.title,
      item.author,
      item.progress ?? '',
      item.duration ?? '',
      item.savedAt,
    ]),
  );
}

export function sentencesToCsv(items: SentenceFavorite[]): string {
  return toCsv(
    ['videoId', 'videoTitle', 'videoAuthor', 'start', 'end', 'text', 'translation', 'savedAt'],
    items.map((item) => [
      item.videoId,
      item.videoTitle,
      item.videoAuthor,
      item.start,
      item.end,
      item.text,
      item.translation ?? '',
      item.savedAt,
    ]),
  );
}
