import type { SubtitleFileHandle, SubtitleFileSystem } from './types';

/**
 * UTF-8 encode/decode without relying on platform globals: Hermes and older
 * React Native runtimes do not always ship TextEncoder/TextDecoder.
 */
export function encodeUtf8(value: string): Uint8Array {
  const out: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        const point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        out.push(
          0xf0 | (point >> 18),
          0x80 | ((point >> 12) & 0x3f),
          0x80 | ((point >> 6) & 0x3f),
          0x80 | (point & 0x3f),
        );
        index += 1;
      } else {
        out.push(0xef, 0xbf, 0xbd);
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out.push(0xef, 0xbf, 0xbd);
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return Uint8Array.from(out);
}

export function decodeUtf8(bytes: Uint8Array): string {
  let result = '';
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index];
    if (first < 0x80) {
      result += String.fromCharCode(first);
      index += 1;
      continue;
    }
    if (first >= 0xc0 && first < 0xe0 && index + 1 < bytes.length) {
      const code = ((first & 0x1f) << 6) | (bytes[index + 1] & 0x3f);
      result += String.fromCharCode(code);
      index += 2;
      continue;
    }
    if (first >= 0xe0 && first < 0xf0 && index + 2 < bytes.length) {
      const code =
        ((first & 0x0f) << 12) | ((bytes[index + 1] & 0x3f) << 6) | (bytes[index + 2] & 0x3f);
      result += String.fromCharCode(code);
      index += 3;
      continue;
    }
    if (first >= 0xf0 && first < 0xf8 && index + 3 < bytes.length) {
      const point =
        ((first & 0x07) << 18) |
        ((bytes[index + 1] & 0x3f) << 12) |
        ((bytes[index + 2] & 0x3f) << 6) |
        (bytes[index + 3] & 0x3f);
      const offset = point - 0x10000;
      result += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
      index += 4;
      continue;
    }
    result += '\uFFFD';
    index += 1;
    while (index < bytes.length && (bytes[index] & 0xc0) === 0x80 && first >= 0xc0) {
      index += 1;
    }
  }
  return result;
}

type FileBuffer = {
  chunks: Uint8Array[];
  size: number;
};

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * In-memory file system used by tests and as a safe fallback when the platform
 * disk adapter is unavailable. Semantics mirror a real random-access file.
 */
export class MemorySubtitleFileSystem implements SubtitleFileSystem {
  private readonly files = new Map<string, FileBuffer>();

  async create(key: string): Promise<SubtitleFileHandle> {
    const buffer: FileBuffer = { chunks: [], size: 0 };
    this.files.set(key, buffer);
    return this.handle(buffer);
  }

  async open(key: string): Promise<SubtitleFileHandle | null> {
    const buffer = this.files.get(key);
    if (!buffer) return null;
    return this.handle(buffer);
  }

  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    return this.files.has(key);
  }

  async replace(sourceKey: string, targetKey: string): Promise<void> {
    const source = this.files.get(sourceKey);
    if (!source) throw new Error(`source file not found: ${sourceKey}`);
    this.files.delete(targetKey);
    this.files.set(targetKey, source);
    this.files.delete(sourceKey);
  }

  snapshotBytes(key: string): Uint8Array | null {
    const buffer = this.files.get(key);
    if (!buffer) return null;
    return concatBytes(buffer.chunks);
  }

  snapshotText(key: string): string | null {
    const bytes = this.snapshotBytes(key);
    return bytes ? decodeUtf8(bytes) : null;
  }

  keys(): string[] {
    return Array.from(this.files.keys());
  }

  private handle(buffer: FileBuffer): SubtitleFileHandle {
    let closed = false;
    return {
      append: async (bytes: Uint8Array) => {
        if (closed) throw new Error('file handle is closed');
        const copy = new Uint8Array(bytes.length);
        copy.set(bytes);
        buffer.chunks.push(copy);
        buffer.size += copy.length;
      },
      readRange: async (offset: number, length: number) => {
        if (closed) throw new Error('file handle is closed');
        const start = Math.max(0, Math.floor(offset));
        const end = Math.max(start, Math.min(buffer.size, start + Math.floor(length)));
        if (start >= buffer.size || end <= start) return new Uint8Array(0);
        const out = new Uint8Array(end - start);
        let outOffset = 0;
        let cursor = 0;
        for (const chunk of buffer.chunks) {
          const chunkEnd = cursor + chunk.length;
          if (chunkEnd <= start) {
            cursor = chunkEnd;
            continue;
          }
          if (cursor >= end) break;
          const sliceStart = Math.max(0, start - cursor);
          const sliceEnd = Math.min(chunk.length, end - cursor);
          out.set(chunk.subarray(sliceStart, sliceEnd), outOffset);
          outOffset += sliceEnd - sliceStart;
          cursor = chunkEnd;
        }
        return out;
      },
      size: async () => buffer.size,
      close: async () => {
        closed = true;
      },
    };
  }
}
