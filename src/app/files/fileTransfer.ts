import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { sanitizeFilename } from '@/src/core/learning';

export type ShareTextResult = 'shared' | 'unavailable';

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
  const content = await FileSystem.readAsStringAsync(asset.uri);
  return { name: asset.name ?? 'file', content };
}
