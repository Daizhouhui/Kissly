import { jest } from '@jest/globals';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

import {
  guardImportText,
  ImportTransferError,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_CHARS,
  pickTextFile,
  stripBom,
  type ImportGuardReason,
} from '../fileTransfer';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file://cache/',
  writeAsStringAsync: jest.fn(),
  deleteAsync: jest.fn(),
  getInfoAsync: jest.fn(),
  readAsStringAsync: jest.fn(),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

// Test-local mocks for the Expo picker/FS modules; unknown-typed at the mock boundary.
type ExpoMock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const mockedPicker = DocumentPicker.getDocumentAsync as unknown as ExpoMock;
const mockedRead = FileSystem.readAsStringAsync as unknown as ExpoMock;
const mockedInfo = FileSystem.getInfoAsync as unknown as ExpoMock;

async function expectGuardRejection(
  promise: Promise<unknown>,
  reason: ImportGuardReason,
): Promise<void> {
  const caught = await promise.catch((error: unknown) => error);
  expect(caught).toBeInstanceOf(ImportTransferError);
  expect((caught as ImportTransferError).reason).toBe(reason);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('stripBom', () => {
  it('removes a leading UTF-8 BOM and leaves plain text untouched', () => {
    expect(stripBom('\uFEFF{"a":1}')).toBe('{"a":1}');
    expect(stripBom('plain text')).toBe('plain text');
    expect(stripBom('')).toBe('');
  });
});

function rejectReason(raw: unknown, sizeBytes?: number | null): ImportGuardReason {
  const result = guardImportText(raw, sizeBytes);
  if (result.ok) throw new Error('expected guard to reject');
  return result.reason;
}

describe('guardImportText', () => {
  it('passes valid JSON/CSV text through and strips a leading BOM', () => {
    expect(guardImportText('\uFEFF{"app":"Kissly"}')).toEqual({
      ok: true,
      content: '{"app":"Kissly"}',
    });
    expect(guardImportText('Channel ID,Title\nUC123,Name')).toEqual({
      ok: true,
      content: 'Channel ID,Title\nUC123,Name',
    });
  });

  it('rejects empty or whitespace-only files', () => {
    expect(rejectReason('')).toBe('empty');
    expect(rejectReason('   \r\n\t ')).toBe('empty');
  });

  it('rejects oversized files by byte size before reading content', () => {
    expect(rejectReason('small', MAX_IMPORT_BYTES + 1)).toBe('too-large');
  });

  it('rejects content exceeding the character cap', () => {
    expect(rejectReason('x'.repeat(MAX_IMPORT_CHARS + 1))).toBe('too-large');
  });

  it('rejects replacement-character mojibake as a bad encoding', () => {
    expect(rejectReason('broken\uFFFDtext')).toBe('bad-encoding');
  });

  it('rejects non-string input as a bad encoding', () => {
    expect(rejectReason(123)).toBe('bad-encoding');
    expect(rejectReason(null)).toBe('bad-encoding');
  });
});

describe('pickTextFile import guards', () => {
  it('returns picked text with BOM stripped', async () => {
    mockedPicker.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///x.csv', name: 'x.csv' }],
    });
    mockedInfo.mockResolvedValue({ exists: true, size: 42 });
    mockedRead.mockResolvedValue('\uFEFFChannel ID,Title');

    const picked = await pickTextFile(['text/csv']);
    expect(picked).toEqual({ name: 'x.csv', content: 'Channel ID,Title' });
    expect(mockedRead).toHaveBeenCalledWith('file:///x.csv');
  });

  it('rejects an oversized file before reading it as text', async () => {
    mockedPicker.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///big.json', name: 'big.json' }],
    });
    mockedInfo.mockResolvedValue({ exists: true, size: MAX_IMPORT_BYTES + 1 });

    await expectGuardRejection(pickTextFile(['application/json']), 'too-large');
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it('rejects bad-encoded content after reading', async () => {
    mockedPicker.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///gbk.csv', name: 'gbk.csv' }],
    });
    mockedInfo.mockResolvedValue({ exists: true, size: 10 });
    mockedRead.mockResolvedValue('\uFFFD\uFFFD');

    await expectGuardRejection(pickTextFile(['text/csv']), 'bad-encoding');
  });

  it('returns null when the user cancels the picker', async () => {
    mockedPicker.mockResolvedValue({ canceled: true, assets: [] });
    await expect(pickTextFile(['text/csv'])).resolves.toBeNull();
    expect(mockedInfo).not.toHaveBeenCalled();
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it('surfaces a size lookup failure without crashing the import', async () => {
    mockedPicker.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///ok.csv', name: 'ok.csv' }],
    });
    mockedInfo.mockRejectedValue(new Error('stat unavailable'));
    mockedRead.mockResolvedValue('Channel ID,Title');

    const picked = await pickTextFile(['text/csv']);
    expect(picked).toEqual({ name: 'ok.csv', content: 'Channel ID,Title' });
  });
});
