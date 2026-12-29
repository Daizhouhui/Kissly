import { err, ok, type Result } from '../../src/core/foundation/result';
import { decodeUtf8, encodeUtf8, SyncConflictError } from '../../src/core/sync/transport';
import type { SyncTransport, SyncTransportEntry } from '../../src/core/sync/types';

export type MemoryWebDavFile = { data: Uint8Array; etag: string };

export type MemoryWebDavTransport = SyncTransport & {
  files: Map<string, MemoryWebDavFile>;
  putCalls: Array<{ path: string; ifMatchEtag?: string }>;
  getCalls: string[];
  lastGetSignal?: AbortSignal | null;
  lastPutSignal?: AbortSignal | null;
  writeRaw(path: string, value: unknown): void;
  readJson<T>(path: string): T | null;
  beforePut?: (path: string, transport: MemoryWebDavTransport) => void;
};

/** In-memory WebDAV account used by golden/interop tests (no network). */
export function createMemoryWebDavTransport(
  initial: Record<string, unknown> = {},
): MemoryWebDavTransport {
  const files = new Map<string, MemoryWebDavFile>();
  let etagSeq = 1;

  const transport: MemoryWebDavTransport = {
    files,
    putCalls: [],
    getCalls: [],
    writeRaw(path, value) {
      const text = typeof value === 'string' ? value : JSON.stringify(value);
      files.set(path, { data: encodeUtf8(text), etag: `"e${etagSeq++}"` });
    },
    readJson<T>(path: string): T | null {
      const file = files.get(path);
      if (!file) return null;
      const text = decodeUtf8(file.data);
      return text.trim() ? (JSON.parse(text) as T) : null;
    },
    async get(path, signal): Promise<Result<SyncTransportEntry | null>> {
      transport.lastGetSignal = signal ?? null;
      transport.getCalls.push(path);
      const file = files.get(path);
      if (!file) return ok(null);
      return ok({ data: file.data, etag: file.etag });
    },
    async put(path, data, ifMatchEtag, signal) {
      transport.lastPutSignal = signal ?? null;
      transport.putCalls.push({ path, ifMatchEtag });
      transport.beforePut?.(path, transport);
      const current = files.get(path);
      if (ifMatchEtag && (!current || current.etag !== ifMatchEtag)) {
        return err(new SyncConflictError());
      }
      const etag = `"e${etagSeq++}"`;
      files.set(path, { data, etag });
      return ok({ etag });
    },
    async ensureFolder() {
      return ok(undefined);
    },
    async test() {
      return ok(undefined);
    },
  };

  for (const [path, value] of Object.entries(initial)) transport.writeRaw(path, value);
  return transport;
}
