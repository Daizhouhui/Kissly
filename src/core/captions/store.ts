import { AppError } from '../foundation/result';
import type { RawCue } from '../youtube/types';
import { isRecord } from '../youtube/guards';
import { decodeUtf8, encodeUtf8, MemorySubtitleFileSystem } from './fileSystem';
import { computeWindowBounds } from './window';
import { matchCue, normalizeSearchQuery, SEARCH_DEFAULT_LIMIT } from './search';
import { cueExportLines, formatSrtTime, formatVttTime } from './export';
import type {
  Cue,
  CueSearchMatch,
  CueWindow,
  SubtitleExportFormat,
  SubtitleExportMode,
  SubtitleFileHandle,
  SubtitleFileSystem,
  SubtitleStoreHandle,
} from './types';

export type CueIndexEntry = {
  start: number;
  end: number;
  /** Byte offset of the JSON line in the subtitle file. */
  offset: number;
  /** Byte length of the JSON line (including trailing newline). */
  length: number;
};

export type SubtitleStoreOptions = {
  files?: SubtitleFileSystem;
  /** Override the on-disk file key for a video. */
  fileKeyFor?: (videoId: string) => string;
  /** Streaming read chunk size in bytes (default 16 KiB). */
  chunkBytes?: number;
};

const DEFAULT_CHUNK_BYTES = 16 * 1024;
const WRITE_BATCH_BYTES = 16 * 1024;

export function defaultSubtitleFileKey(videoId: string): string {
  return `subtitles/${encodeURIComponent(videoId)}.ndjson`;
}

function parseCueLine(line: string): Cue | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const { start, end, text } = parsed;
  if (
    typeof start !== 'number' ||
    !Number.isFinite(start) ||
    typeof end !== 'number' ||
    !Number.isFinite(end) ||
    typeof text !== 'string'
  ) {
    return null;
  }
  const cue: Cue = { start, end, text };
  if (typeof parsed.translation === 'string') cue.translation = parsed.translation;
  if (parsed.timingPrecision === 'word' || parsed.timingPrecision === 'cue') {
    cue.timingPrecision = parsed.timingPrecision;
  }
  if (typeof parsed.speechStart === 'number' && Number.isFinite(parsed.speechStart)) {
    cue.speechStart = parsed.speechStart;
  }
  if (typeof parsed.speechEnd === 'number' && Number.isFinite(parsed.speechEnd)) {
    cue.speechEnd = parsed.speechEnd;
  }
  if (Array.isArray(parsed.tokens)) {
    const tokens: NonNullable<Cue['tokens']> = [];
    for (const token of parsed.tokens) {
      if (!isRecord(token)) continue;
      const tText = token.text;
      const tStart = token.start;
      const tEnd = token.end;
      if (
        typeof tText === 'string' &&
        typeof tStart === 'number' &&
        Number.isFinite(tStart) &&
        typeof tEnd === 'number' &&
        Number.isFinite(tEnd)
      ) {
        tokens.push({ text: tText, start: tStart, end: tEnd });
      }
    }
    if (tokens.length) cue.tokens = tokens;
  }
  return cue;
}

function normalizeCues(cues: RawCue[]): RawCue[] {
  return cues
    .filter(
      (cue) =>
        cue &&
        typeof cue.text === 'string' &&
        Number.isFinite(cue.start) &&
        Number.isFinite(cue.end),
    )
    .slice()
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

function safeUtf8Length(bytes: Uint8Array): number {
  const length = bytes.length;
  if (!length) return 0;
  let index = length - 1;
  let continuation = 0;
  while (index >= 0 && (bytes[index] & 0xc0) === 0x80 && continuation < 3) {
    index -= 1;
    continuation += 1;
  }
  if (index < 0) return length;
  const lead = bytes[index];
  let expected = 1;
  if ((lead & 0x80) === 0) expected = 1;
  else if ((lead & 0xe0) === 0xc0) expected = 2;
  else if ((lead & 0xf0) === 0xe0) expected = 3;
  else if ((lead & 0xf8) === 0xf0) expected = 4;
  else return length;
  return length - index >= expected ? length : index;
}

type ByteLine = {
  line: string;
  offset: number;
  length: number;
};

async function* readByteLines(
  handle: SubtitleFileHandle,
  chunkBytes: number,
): AsyncIterable<ByteLine> {
  const total = await handle.size();
  let fileOffset = 0;
  let leftover: Uint8Array = new Uint8Array(0);
  let pending = '';
  let pendingOffset = 0;
  while (fileOffset < total) {
    const wanted = Math.min(chunkBytes, total - fileOffset);
    const chunk = await handle.readRange(fileOffset, wanted);
    if (!chunk.length) break;
    const chunkStart = fileOffset;
    const previousLeftover = leftover.length;
    fileOffset += chunk.length;
    const combined = new Uint8Array(previousLeftover + chunk.length);
    combined.set(leftover, 0);
    combined.set(chunk, previousLeftover);
    const combinedStart = chunkStart - previousLeftover;
    const safeLength = safeUtf8Length(combined);
    leftover = combined.slice(safeLength);
    if (safeLength > 0) {
      const text = decodeUtf8(combined.slice(0, safeLength));
      if (!pending) pendingOffset = combinedStart;
      pending += text;
    }
    let newlineAt = pending.indexOf('\n');
    while (newlineAt >= 0) {
      const line = pending.slice(0, newlineAt);
      const length = encodeUtf8(`${line}\n`).length;
      yield { line, offset: pendingOffset, length };
      pendingOffset += length;
      pending = pending.slice(newlineAt + 1);
      newlineAt = pending.indexOf('\n');
    }
  }
  if (pending) {
    yield {
      line: pending,
      offset: pendingOffset,
      length: encodeUtf8(pending).length,
    };
  }
}

/**
 * Disk-resident subtitle store: only timestamps and file offsets stay in
 * memory, cue bodies live in a file behind a single open handle. Reads are
 * streaming and the playback window is hard-capped (128 cues, ±60s).
 */
export class SubtitleDiskStore implements SubtitleStoreHandle {
  private readonly files: SubtitleFileSystem;
  private readonly fileKeyFor: (videoId: string) => string;
  private readonly chunkBytes: number;
  private handle: SubtitleFileHandle | null = null;
  private index: CueIndexEntry[] = [];
  private currentVideoId: string | null = null;
  private currentFileKey: string | null = null;

  constructor(options: SubtitleStoreOptions = {}) {
    this.files = options.files ?? new MemorySubtitleFileSystem();
    this.fileKeyFor = options.fileKeyFor ?? defaultSubtitleFileKey;
    this.chunkBytes = Math.max(64, options.chunkBytes ?? DEFAULT_CHUNK_BYTES);
  }

  get videoId(): string | null {
    return this.currentVideoId;
  }

  get size(): number {
    return this.index.length;
  }

  get fileKey(): string | null {
    return this.currentFileKey;
  }

  indexEntries(): readonly CueIndexEntry[] {
    return this.index;
  }

  async open(videoId: string, cues: RawCue[]): Promise<void> {
    const id = String(videoId ?? '').trim();
    if (!id) {
      throw AppError.parse('videoId is required', { code: 'invalid_video_id' });
    }
    await this.close();
    const fileKey = this.fileKeyFor(id);
    const canReplace = typeof this.files.replace === 'function';
    // Write to a temporary file first and only swap it onto the real key once
    // every batch has flushed; a mid-write failure leaves the previous file
    // intact instead of deleting it first (atomic write).
    const tempKey = canReplace
      ? `${fileKey}.tmp-${Math.random().toString(36).slice(2, 10)}`
      : fileKey;
    if (canReplace) {
      await this.files.delete(tempKey);
    } else {
      await this.files.delete(fileKey);
    }
    const handle = await this.files.create(tempKey);
    const sorted = normalizeCues(Array.isArray(cues) ? cues : []);
    const index: CueIndexEntry[] = [];
    let offset = 0;
    let pending: Uint8Array[] = [];
    let pendingBytes = 0;
    const flush = async () => {
      if (!pendingBytes) return;
      const combined = new Uint8Array(pendingBytes);
      let cursor = 0;
      for (const part of pending) {
        combined.set(part, cursor);
        cursor += part.length;
      }
      await handle.append(combined);
      pending = [];
      pendingBytes = 0;
    };
    try {
      for (const cue of sorted) {
        const bytes = encodeUtf8(`${JSON.stringify(cue)}\n`);
        index.push({
          start: cue.start,
          end: cue.end,
          offset,
          length: bytes.length,
        });
        offset += bytes.length;
        pending.push(bytes);
        pendingBytes += bytes.length;
        if (pendingBytes >= WRITE_BATCH_BYTES) await flush();
      }
      await flush();
      await handle.close();
      if (canReplace) {
        await this.files.replace!(tempKey, fileKey);
      }
    } catch (error) {
      await handle.close().catch(() => undefined);
      if (canReplace) await this.files.delete(tempKey).catch(() => undefined);
      throw error;
    }
    const reopened = await this.files.open(fileKey);
    if (!reopened) {
      throw AppError.parse('subtitle file write failed', { code: 'subtitle-write' });
    }
    this.handle = reopened;
    this.index = index;
    this.currentVideoId = id;
    this.currentFileKey = fileKey;
  }

  /**
   * Re-attach to an existing subtitle file and rebuild the timestamp/offset
   * index by streaming it, without keeping any cue bodies in memory.
   */
  async reopen(videoId: string, fileKey: string): Promise<boolean> {
    await this.close();
    const handle = await this.files.open(fileKey);
    if (!handle) return false;
    const index: CueIndexEntry[] = [];
    for await (const item of readByteLines(handle, this.chunkBytes)) {
      if (!item.line.trim()) continue;
      const cue = parseCueLine(item.line);
      if (!cue) continue;
      index.push({
        start: cue.start,
        end: cue.end,
        offset: item.offset,
        length: item.length,
      });
    }
    this.handle = handle;
    this.index = index;
    this.currentVideoId = videoId;
    this.currentFileKey = fileKey;
    return true;
  }

  async close(): Promise<void> {
    const handle = this.handle;
    this.handle = null;
    this.index = [];
    this.currentVideoId = null;
    this.currentFileKey = null;
    if (handle) await handle.close();
  }

  async readWindow(timeSec: number): Promise<CueWindow | null> {
    if (!this.handle || !this.index.length) return null;
    const bounds = computeWindowBounds(this.index, timeSec);
    if (!bounds) return null;
    const cues = await this.readIndices(bounds.startIndex, bounds.endIndex);
    return { ...bounds, cues };
  }

  async windowAt(timeSec: number): Promise<Cue[]> {
    const window = await this.readWindow(timeSec);
    return window?.cues ?? [];
  }

  async readRange(startIndex: number, count: number): Promise<Cue[]> {
    if (!this.handle || count <= 0) return [];
    const start = Math.max(0, Math.floor(startIndex));
    return this.readIndices(start, start + Math.floor(count) - 1);
  }

  async *iterate(): AsyncIterable<Cue> {
    const handle = this.handle;
    if (!handle) return;
    for await (const item of readByteLines(handle, this.chunkBytes)) {
      if (!item.line.trim()) continue;
      const cue = parseCueLine(item.line);
      if (cue) yield cue;
    }
  }

  async search(query: string, limit = SEARCH_DEFAULT_LIMIT): Promise<CueSearchMatch[]> {
    const needle = normalizeSearchQuery(query);
    if (!needle || limit <= 0) return [];
    const matches: CueSearchMatch[] = [];
    let index = 0;
    for await (const cue of this.iterate()) {
      const match = matchCue(cue, index, needle);
      index += 1;
      if (!match) continue;
      matches.push(match);
      if (matches.length >= limit) break;
    }
    return matches;
  }

  async exportSubtitles(format: SubtitleExportFormat, mode: SubtitleExportMode): Promise<string> {
    if (format === 'vtt') {
      const blocks: string[] = [];
      for await (const cue of this.iterate()) {
        const lines = cueExportLines(cue, mode);
        if (!lines.length) continue;
        blocks.push(
          `${formatVttTime(cue.start)} --> ${formatVttTime(
            Math.max(cue.end, cue.start + 0.001),
          )}\n${lines.join('\n')}`,
        );
      }
      return `WEBVTT\n\n${blocks.length ? `${blocks.join('\n\n')}\n` : ''}`;
    }
    const blocks: string[] = [];
    for await (const cue of this.iterate()) {
      const lines = cueExportLines(cue, mode);
      if (!lines.length) continue;
      blocks.push(
        `${blocks.length + 1}\r\n${formatSrtTime(cue.start)} --> ${formatSrtTime(
          Math.max(cue.end, cue.start + 0.001),
        )}\r\n${lines.join('\r\n')}`,
      );
    }
    return blocks.length ? `${blocks.join('\r\n\r\n')}\r\n` : '';
  }

  private async readIndices(startIndex: number, endIndex: number): Promise<Cue[]> {
    const handle = this.handle;
    if (!handle || !this.index.length) return [];
    const start = Math.max(0, startIndex);
    const end = Math.min(this.index.length - 1, endIndex);
    if (end < start) return [];
    const first = this.index[start];
    const last = this.index[end];
    const length = last.offset + last.length - first.offset;
    if (length <= 0) return [];
    const bytes = await handle.readRange(first.offset, length);
    const text = decodeUtf8(bytes);
    const cues: Cue[] = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      const cue = parseCueLine(line);
      if (cue) cues.push(cue);
    }
    return cues.slice(0, end - start + 1);
  }
}

export function createSubtitleStore(options: SubtitleStoreOptions = {}): SubtitleDiskStore {
  return new SubtitleDiskStore(options);
}
