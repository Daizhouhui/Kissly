import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { sanitizeFilename } from '@/src/core/learning';

export type ShareTextResult = 'shared' | 'unavailable';

/** Hard caps for imported text files (settings JSON, subscriptions CSV, legacy backups). */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_IMPORT_CHARS = 2_000_000;

export type ImportGuardReason = 'too-large' | 'empty' | 'bad-encoding';

export type ImportGuardResult =
  | { ok: true; content: string }
  | { ok: false; reason: ImportGuardReason };

/** Thrown when a picked file fails the import guard; callers surface a generic message. */
export class ImportTransferError extends Error {
  readonly reason: ImportGuardReason;

  constructor(reason: ImportGuardReason) {
    super(`import-transfer-${reason}`);
    this.name = 'ImportTransferError';
    this.reason = reason;
  }
}

/** Strip a leading UTF-8 BOM so downstream parsers never see it. */
export function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/**
 * Boundary guard for imported text files: byte/char size caps, empty check,
 * UTF-8 BOM normalization and mojibake (U+FFFD) detection. Legal imports pass
 * through unchanged apart from the leading BOM; existing parsers keep their
 * own format-specific validation.
 */
export function guardImportText(
  raw: unknown,
  sizeBytes?: number | null,
): ImportGuardResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'bad-encoding' };
  if (
    typeof sizeBytes === 'number' &&
    Number.isFinite(sizeBytes) &&
    sizeBytes > MAX_IMPORT_BYTES
  ) {
    return { ok: false, reason: 'too-large' };
  }
  const content = stripBom(raw);
  if (!content.trim()) return { ok: false, reason: 'empty' };
  if (content.length > MAX_IMPORT_CHARS) return { ok: false, reason: 'too-large' };
  if (content.includes('\uFFFD')) return { ok: false, reason: 'bad-encoding' };
  return { ok: true, content };
}


export async function shareTextFile(
  filename: string,
  content: string,
  mimeType: string,
  dialogTitle: string,
): Promise<ShareTextResult> {
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  const path = `${FileSystem.cacheDirectory}${sanitizeFilename(filename)}`;
  try {
    await FileSystem.writeAsStringAsync(path, content);
    await Sharing.shareAsync(path, {
      mimeType,
      dialogTitle,
      UTI:
        mimeType === 'text/csv'
          ? 'public.comma-separated-values-text'
          : mimeType === 'text/tab-separated-values'
            ? 'public.tab-separated-values-text'
            : 'public.json',
    });
    return 'shared';
  } finally {
    try {
      await FileSystem.deleteAsync(path, { idempotent: true });
    } catch {
      // Temp export cleanup failure must not mask the share result.
    }
  }
}

export type PickedTextFile = {
  name: string;
  content: string;
};

export async function pickTextFile(mimeTypes: string[]): Promise<PickedTextFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: mimeTypes,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  let sizeBytes: number | null = null;
  try {
    const info = await FileSystem.getInfoAsync(asset.uri);
    if (info?.exists && typeof info.size === 'number') sizeBytes = info.size;
  } catch {
    // Stat failure must not block a legal import; the text-level guard still applies.
  }
  // Pre-read byte cap: avoid loading an oversized file into memory at all.
  if (sizeBytes !== null && sizeBytes > MAX_IMPORT_BYTES) {
    throw new ImportTransferError('too-large');
  }
  const raw = await FileSystem.readAsStringAsync(asset.uri);
  const guarded = guardImportText(raw, sizeBytes);
  if (!guarded.ok) throw new ImportTransferError(guarded.reason);
  return { name: asset.name ?? 'file', content: guarded.content };
}
