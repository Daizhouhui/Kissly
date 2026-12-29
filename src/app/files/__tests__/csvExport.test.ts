import {
  favoritesToCsv,
  historyToCsv,
  sentencesToCsv,
} from '../csvExport';
import type { FavoriteItem, HistoryItem, SentenceFavorite } from '@/src/core/learning';

/** Minimal RFC 4180 field splitter used only to read our own export back. */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  fields.push(field);
  return fields;
}

function splitRows(csv: string): string[] {
  return csv
    .replace(/^\uFEFF/, '')
    .split('\n')
    .filter((line) => line.length > 0);
}

describe('csvExport field escaping', () => {
  it('keeps the UTF-8 BOM and quotes every field', () => {
    const history: HistoryItem[] = [
      { videoId: 'v1', title: 'Plain', author: 'A', progress: 0.25, lastWatchedAt: 1, savedAt: 2 },
    ];
    const csv = historyToCsv(history);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const rows = splitRows(csv);
    expect(rows).toHaveLength(2);
    expect(parseCsvLine(rows[0])).toEqual([
      'videoId',
      'title',
      'author',
      'progress',
      'resumeAt',
      'duration',
      'lastWatchedAt',
      'savedAt',
    ]);
  });

  it('escapes commas, doubled quotes and CR/CRLF/LF newlines in history rows', () => {
    const history: HistoryItem[] = [
      {
        videoId: 'v1',
        title: 'Title, with, commas',
        author: 'A "quoted" author',
        progress: 0.5,
        resumeAt: 10,
        duration: 120,
        lastWatchedAt: 1_700_000_000_000,
        savedAt: 1_700_000_000_001,
      },
    ];
    const csv = historyToCsv(history);
    expect(csv).toContain('"Title, with, commas"');
    expect(csv).toContain('"A ""quoted"" author"');
    const rows = splitRows(csv);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).not.toContain('\n');
      expect(row).not.toContain('\r');
    }
    const fields = parseCsvLine(rows[1]);
    expect(fields[1]).toBe('Title, with, commas');
    expect(fields[2]).toBe('A "quoted" author');
  });

  it('collapses embedded LF/CR newlines to <br> in favorites rows', () => {
    const favorites: FavoriteItem[] = [
      {
        videoId: 'v2',
        title: 'First line\nsecond line',
        author: 'Author\rby CR',
        savedAt: 3,
      },
    ];
    const csv = favoritesToCsv(favorites);
    expect(csv).toContain('First line<br>second line');
    expect(csv).toContain('Author<br>by CR');
    const rows = splitRows(csv);
    expect(rows).toHaveLength(2);
    const fields = parseCsvLine(rows[1]);
    expect(fields[1]).toBe('First line<br>second line');
    expect(fields[2]).toBe('Author<br>by CR');
  });

  it('escapes CRLF newlines in sentence favorite text and translation', () => {
    const sentences: SentenceFavorite[] = [
      {
        id: 's1',
        videoId: 'v3',
        videoTitle: 'Video',
        videoAuthor: 'Creator',
        start: 0,
        end: 1,
        text: 'line1\r\nline2',
        translation: '译\r\n第二行',
        savedAt: 9,
      },
    ];
    const csv = sentencesToCsv(sentences);
    expect(csv).toContain('line1<br>line2');
    expect(csv).toContain('译<br>第二行');
    const rows = splitRows(csv);
    expect(rows).toHaveLength(2);
    const fields = parseCsvLine(rows[1]);
    expect(fields[5]).toBe('line1<br>line2');
    expect(fields[6]).toBe('译<br>第二行');
  });

  it('exports a header-only CSV for empty lists (legacy-compatible)', () => {
    expect(historyToCsv([]).replace(/^\uFEFF/, '')).toBe(
      '"videoId","title","author","progress","resumeAt","duration","lastWatchedAt","savedAt"',
    );
    expect(favoritesToCsv([]).replace(/^\uFEFF/, '')).toBe(
      '"videoId","title","author","progress","duration","savedAt"',
    );
    expect(sentencesToCsv([]).replace(/^\uFEFF/, '')).toBe(
      '"videoId","videoTitle","videoAuthor","start","end","text","translation","savedAt"',
    );
  });
});
