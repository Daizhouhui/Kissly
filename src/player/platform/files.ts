import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';

import type { SubtitleFileHandle, SubtitleFileSystem } from '../../core/captions';

const ROOT_DIR = 'subtitles';

function resolveFile(key: string): File {
  const parts = String(key ?? '')
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part));
  const name = parts.pop() ?? 'subtitle.ndjson';
  const dir = new Directory(Paths.document, ROOT_DIR, ...parts);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return new File(dir, name);
}

function wrapHandle(handle: FileHandle, writable: boolean): SubtitleFileHandle {
  return {
    async append(bytes) {
      if (!writable) throw new Error('subtitle file is read-only');
      handle.offset = handle.size ?? 0;
      await handle.writeBytes(bytes);
    },
    async readRange(offset, length) {
      handle.offset = Math.max(0, Math.floor(offset));
      const bytes = await handle.readBytes(Math.max(0, Math.floor(length)));
      return bytes;
    },
    async size() {
      return handle.size ?? 0;
    },
    async close() {
      handle.close();
    },
  };
}

/**
 * Subtitle file system on top of expo-file-system's document directory.
 * Keys are relative paths such as `subtitles/<videoId>.ndjson`.
 */
export function createExpoSubtitleFileSystem(): SubtitleFileSystem {
  return {
    async create(key) {
      const file = resolveFile(key);
      if (file.exists) file.delete();
      file.create({ intermediates: true, overwrite: true });
      return wrapHandle(file.open(FileMode.ReadWrite), true);
    },
    async open(key) {
      const file = resolveFile(key);
      if (!file.exists) return null;
      return wrapHandle(file.open(FileMode.ReadOnly), false);
    },
    async delete(key) {
      const file = resolveFile(key);
      if (file.exists) file.delete();
    },
    async exists(key) {
      return resolveFile(key).exists;
    },
    async replace(sourceKey, targetKey) {
      const source = resolveFile(sourceKey);
      if (!source.exists) throw new Error(`source file not found: ${sourceKey}`);
      const target = resolveFile(targetKey);
      if (target.exists) target.delete();
      await source.move(target, { overwrite: true });
    },
  };
}
