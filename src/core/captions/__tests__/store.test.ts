import { AppError } from '../../foundation/result';
import { MemorySubtitleFileSystem, encodeUtf8 } from '../fileSystem';
import { createSubtitleStore, defaultSubtitleFileKey } from '../store';
import { MAX_WINDOW_CUES } from '../window';
import { buildSubtitleExport } from '../export';
import type { RawCue } from '../../youtube/types';
import type { Cue, SubtitleFileSystem } from '../types';

function makeCues(count: number, step = 1): RawCue[] {
  return Array.from({ length: count }, (_, index) => ({
    start: index * step,
    end: (index + 1) * step,
    text: `line ${index}`,
  }));
}

function makeBilingualCues(): RawCue[] {
  return [
    { start: 0, end: 2, text: 'Hello world', translation: '你好世界' },
    { start: 2, end: 4, text: 'Bye', translation: '世界再见' },
    { start: 4, end: 6, text: 'Third line' },
  ] as RawCue[];
}

describe('SubtitleDiskStore core lifecycle', () => {
  it('writes cues to disk and only keeps timestamps and offsets in memory', async () => {
    const files = new MemorySubtitleFileSystem();
    const store = createSubtitleStore({ files });
    await store.open('vid1', makeCues(300));
    expect(store.videoId).toBe('vid1');
    expect(store.size).toBe(300);
    expect(store.fileKey).toBe(defaultSubtitleFileKey('vid1'));
    expect(await files.exists(defaultSubtitleFileKey('vid1'))).toBe(true);
    const entries = store.indexEntries();
    expect(entries).toHaveLength(300);
    expect(Object.keys(entries[0]).sort()).toEqual(['end', 'length', 'offset', 'start']);
    const diskLines = (files.snapshotText(defaultSubtitleFileKey('vid1')) ?? '').trim().split('\n');
    expect(diskLines).toHaveLength(300);
    expect(JSON.parse(diskLines[0])).toEqual({
      start: 0,
      end: 1,
      text: 'line 0',
    });
    await store.close();
    expect(store.size).toBe(0);
    expect(store.videoId).toBeNull();
  });

  it('sorts cues by start and filters invalid entries on open', async () => {
    const files = new MemorySubtitleFileSystem();
    const store = createSubtitleStore({ files });
    await store.open('vid', [
      { start: 10, end: 11, text: 'later' },
      { start: 0, end: 1, text: 'first' },
      { start: NaN, end: 2, text: 'bad' },
      { start: 2, end: 3, text: 'middle' },
    ]);
    expect(store.size).toBe(3);
    const cues: Cue[] = [];
    for await (const cue of store.iterate()) cues.push(cue);
    expect(cues.map((cue) => cue.text)).toEqual(['first', 'middle', 'later']);
    await store.close();
  });

  it('rejects an empty video id', async () => {
    const store = createSubtitleStore();
    await expect(store.open('  ', [])).rejects.toBeInstanceOf(AppError);
    await expect(store.open('', [])).rejects.toMatchObject({
      kind: 'parse',
      code: 'invalid_video_id',
    });
  });

  it('supports empty cue lists', async () => {
    const store = createSubtitleStore();
    await store.open('empty', []);
    expect(store.size).toBe(0);
    expect(await store.windowAt(0)).toEqual([]);
    expect(await store.readWindow(0)).toBeNull();
    expect(await store.readRange(0, 5)).toEqual([]);
    expect(await store.search('x')).toEqual([]);
    expect(await store.exportSubtitles('srt', 'original')).toBe('');
    expect(await store.exportSubtitles('vtt', 'original')).toBe('WEBVTT\n\n');
    await store.close();
  });

  it('closes and returns empty windows afterwards', async () => {
    const store = createSubtitleStore();
    await store.open('vid', makeCues(10));
    await store.close();
    expect(await store.windowAt(0)).toEqual([]);
    expect(await store.readWindow(0)).toBeNull();
    expect(await store.readRange(0, 5)).toEqual([]);
    const collected: Cue[] = [];
    for await (const cue of store.iterate()) collected.push(cue);
    expect(collected).toEqual([]);
  });
});

describe('SubtitleDiskStore windows', () => {
  it('returns cues within ±60s around the active cue', async () => {
    const store = createSubtitleStore();
    await store.open('vid', makeCues(300));
    const window = await store.readWindow(100);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(window.startIndex).toBe(40);
    expect(window.endIndex).toBe(160);
    expect(window.cues).toHaveLength(121);
    expect(window.cues[0].start).toBe(40);
    expect(window.cues[window.cues.length - 1].start).toBe(160);
    const cues = await store.windowAt(100);
    expect(cues[window.anchorIndex - window.startIndex].start).toBe(100);
    await store.close();
  });

  it('hard-caps the window at 128 cues for dense tracks', async () => {
    const store = createSubtitleStore();
    await store.open('dense', makeCues(5000, 0.5));
    const cues = await store.windowAt(1000);
    expect(cues).toHaveLength(MAX_WINDOW_CUES);
    expect(cues.some((cue) => cue.start === 1000)).toBe(true);
    await store.close();
  });

  it('reads arbitrary index ranges', async () => {
    const store = createSubtitleStore();
    await store.open('vid', makeCues(20));
    const cues = await store.readRange(5, 3);
    expect(cues.map((cue) => cue.text)).toEqual(['line 5', 'line 6', 'line 7']);
    expect(await store.readRange(-5, 2)).toEqual(await store.readRange(0, 2));
    expect(await store.readRange(100, 3)).toEqual([]);
    expect(await store.readRange(0, 0)).toEqual([]);
    await store.close();
  });

  it('returned windows keep translations, tokens and speech bounds', async () => {
    const store = createSubtitleStore();
    const rich: RawCue[] = [
      {
        start: 0,
        end: 2,
        text: 'Hello world',
        translation: '你好世界',
        timingPrecision: 'word',
        tokens: [
          { text: 'Hello', start: 0, end: 1 },
          { text: 'world', start: 1, end: 2 },
        ],
      } as RawCue,
    ];
    await store.open('rich', rich);
    const cues = await store.windowAt(0);
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({
      text: 'Hello world',
      translation: '你好世界',
      timingPrecision: 'word',
      tokens: [
        { text: 'Hello', start: 0, end: 1 },
        { text: 'world', start: 1, end: 2 },
      ],
    });
    await store.close();
  });
});

describe('SubtitleDiskStore streaming reads', () => {
  it('streams all cues across small byte chunks including multibyte text', async () => {
    const files = new MemorySubtitleFileSystem();
    const store = createSubtitleStore({ files, chunkBytes: 7 });
    const cues: RawCue[] = Array.from({ length: 40 }, (_, index) => ({
      start: index,
      end: index + 1,
      text: `第${index}行 😀 café`,
    }));
    await store.open('utf8', cues);
    const collected: Cue[] = [];
    for await (const cue of store.iterate()) collected.push(cue);
    expect(collected).toHaveLength(40);
    expect(collected[0].text).toBe('第0行 😀 café');
    expect(collected[39].text).toBe('第39行 😀 café');
    expect(await store.windowAt(20)).toHaveLength(40);
    await store.close();
  });

  it('streams search across original and translation with a limit', async () => {
    const store = createSubtitleStore({ chunkBytes: 32 });
    await store.open('vid', makeBilingualCues() as RawCue[]);
    const byOriginal = await store.search('hello');
    expect(byOriginal).toHaveLength(1);
    expect(byOriginal[0].index).toBe(0);
    expect(byOriginal[0].field).toBe('original');
    const byTranslation = await store.search('世界');
    expect(byTranslation.map((match) => match.index)).toEqual([0, 1]);
    expect(byTranslation[0].field).toBe('translation');
    expect(await store.search('  ')).toEqual([]);
    expect(await store.search('line', 1)).toHaveLength(1);
    expect(await store.search('nonexistent')).toEqual([]);
    await store.close();
  });

  it('streams exports matching the pure export builders', async () => {
    const store = createSubtitleStore({ chunkBytes: 32 });
    const raw = makeBilingualCues();
    await store.open('vid', raw);
    const cues = raw as Cue[];
    expect(await store.exportSubtitles('srt', 'bilingual')).toBe(
      buildSubtitleExport(cues, 'srt', 'bilingual'),
    );
    expect(await store.exportSubtitles('vtt', 'original')).toBe(
      buildSubtitleExport(cues, 'vtt', 'original'),
    );
    expect(await store.exportSubtitles('srt', 'translation')).toContain('你好世界');
    expect(await store.exportSubtitles('srt', 'translation')).not.toContain('Third line');
    await store.close();
  });
});

describe('SubtitleDiskStore reopen and resilience', () => {
  it('rebuilds the index from an existing file without loading bodies into memory', async () => {
    const files = new MemorySubtitleFileSystem();
    const writer = createSubtitleStore({ files });
    await writer.open('vid', makeCues(50));
    await writer.close();
    const reader = createSubtitleStore({ files, chunkBytes: 13 });
    expect(await reader.reopen('vid', defaultSubtitleFileKey('vid'))).toBe(true);
    expect(reader.size).toBe(50);
    expect(reader.indexEntries().every((entry) => !('text' in entry))).toBe(true);
    const window = await reader.windowAt(10);
    expect(window.map((cue) => cue.text)).toEqual(
      Array.from({ length: 50 }, (_, index) => `line ${index}`),
    );
    await reader.close();
  });

  it('returns false when reopening a missing file', async () => {
    const store = createSubtitleStore();
    expect(await store.reopen('vid', 'missing.ndjson')).toBe(false);
    expect(store.size).toBe(0);
  });

  it('skips malformed and truncated lines when streaming', async () => {
    const files = new MemorySubtitleFileSystem();
    const handle = await files.create('broken.ndjson');
    const valid1 = `${JSON.stringify({ start: 0, end: 1, text: 'ok' })}\n`;
    const invalidJson = '{not json\n';
    const invalidShape = `${JSON.stringify({ start: 'x', end: 1, text: 'bad' })}\n`;
    const valid2 = `${JSON.stringify({ start: 1, end: 2, text: 'ok2', tokens: [{ text: 'ok2', start: 1, end: 2 }, { bad: true }] })}\n`;
    await handle.append(encodeUtf8(valid1 + invalidJson + invalidShape + valid2));
    await handle.close();
    const store = createSubtitleStore({ files, chunkBytes: 8 });
    expect(await store.reopen('vid', 'broken.ndjson')).toBe(true);
    expect(store.size).toBe(2);
    const cues: Cue[] = [];
    for await (const cue of store.iterate()) cues.push(cue);
    expect(cues.map((cue) => cue.text)).toEqual(['ok', 'ok2']);
    expect(cues[1].tokens).toEqual([{ text: 'ok2', start: 1, end: 2 }]);
    await store.close();
  });

  it('keeps the previous file intact when a rewrite fails midway', async () => {
    const files = new MemorySubtitleFileSystem();
    const writer = createSubtitleStore({ files });
    await writer.open('vid', [{ start: 0, end: 1, text: 'original' }]);
    await writer.close();
    const oldBytes = files.snapshotBytes(defaultSubtitleFileKey('vid'));
    expect(oldBytes).not.toBeNull();

    const failingFiles: SubtitleFileSystem = {
      open: (key) => files.open(key),
      delete: (key) => files.delete(key),
      exists: (key) => files.exists(key),
      replace: (sourceKey, targetKey) => files.replace(sourceKey, targetKey),
      async create(key) {
        const handle = await files.create(key);
        return {
          ...handle,
          append: async () => {
            throw new Error('disk full');
          },
        };
      },
    };
    const second = createSubtitleStore({ files: failingFiles });
    await expect(second.open('vid', [{ start: 0, end: 1, text: 'new' }])).rejects.toThrow(
      'disk full',
    );
    expect(await files.exists(defaultSubtitleFileKey('vid'))).toBe(true);
    expect(files.snapshotBytes(defaultSubtitleFileKey('vid'))).toEqual(oldBytes);
    expect(files.keys().every((key) => !key.includes('.tmp-'))).toBe(true);
  });
});
