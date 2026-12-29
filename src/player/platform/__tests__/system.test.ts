import { jest } from '@jest/globals';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { Linking } from 'react-native';
import type { Cue, SubtitleStoreHandle } from '../../../core/captions';
import {
  exportPdf,
  openExternal,
  probeNetwork,
  resetProbeNetworkCache,
  shareTextFile,
} from '../system';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Linking: { openURL: jest.fn(async () => undefined) },
  StatusBar: { setHidden: jest.fn() },
  Alert: { alert: jest.fn() },
  Share: { share: jest.fn(async () => ({})) },
}));

const mockLinkingOpenUrl = Linking.openURL as jest.MockedFunction<typeof Linking.openURL>;

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(),
}));
jest.mock('expo-navigation-bar', () => ({
  setVisibilityAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-screen-orientation', () => ({
  lockAsync: jest.fn(async () => undefined),
  OrientationLock: { PORTRAIT_UP: 1, LANDSCAPE: 2 },
}));
jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///tmp/out.pdf', numberOfPages: 1 })),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

const fileRegistry: Array<{ uri: string; deleted: boolean }> = [];
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    deleted = false;
    constructor(_dir: unknown, name: string) {
      this.uri = `file://cache/${name}`;
      fileRegistry.push(this as unknown as { uri: string; deleted: boolean });
    }
    get exists() {
      return !this.deleted;
    }
    create() {}
    write(_content: string) {}
    delete() {
      this.deleted = true;
    }
  }
  return { File, Paths: { cache: 'file://cache' } };
});

function fakeStore(cues: Cue[]): SubtitleStoreHandle {
  return {
    videoId: 'vid',
    size: cues.length,
    fileKey: 'k',
    open: async () => undefined,
    windowAt: async () => [],
    close: async () => undefined,
    readWindow: async () => null,
    readRange: async () => [],
    async *iterate() {
      for (const cue of cues) yield cue;
    },
    search: async () => [],
    exportSubtitles: async () => '',
  } as SubtitleStoreHandle;
}

describe('platform/system probe cache', () => {
  beforeEach(() => {
    resetProbeNetworkCache();
    jest.clearAllMocks();
    fileRegistry.length = 0;
  });

  it('reuses the in-TTL probe result and re-probes after reset', async () => {
    const fetchMock = jest.fn(async () => ({ status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const first = await probeNetwork();
    expect(first).toBe('slow');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const second = await probeNetwork();
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    resetProbeNetworkCache();
    const third = await probeNetwork();
    expect(third).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});

describe('platform/system shareTextFile', () => {
  beforeEach(() => {
    resetProbeNetworkCache();
    jest.clearAllMocks();
    (Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>).mockResolvedValue(
      undefined,
    );
    fileRegistry.length = 0;
  });

  it('cleans up the temporary file after a successful share', async () => {
    const ok = await shareTextFile({
      filename: 'subtitles.txt',
      content: 'Hello',
      mimeType: 'text/plain',
      dialogTitle: 'Share',
      uti: 'public.plain-text',
    });
    expect(ok).toBe(true);
    expect(
      Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>,
    ).toHaveBeenCalledTimes(1);
    expect(fileRegistry).toHaveLength(1);
    expect(fileRegistry[0].deleted).toBe(true);
  });

  it('still deletes the temporary file when sharing fails', async () => {
    (Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>).mockRejectedValue(
      new Error('share failed'),
    );
    const ok = await shareTextFile({
      filename: 'subtitles.txt',
      content: 'Hello',
      mimeType: 'text/plain',
      dialogTitle: 'Share',
      uti: 'public.plain-text',
    });
    expect(ok).toBe(false);
    expect(fileRegistry).toHaveLength(1);
    expect(fileRegistry[0].deleted).toBe(true);
  });
});

describe('platform/system exportPdf', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (
      Sharing.isAvailableAsync as jest.MockedFunction<typeof Sharing.isAvailableAsync>
    ).mockResolvedValue(true);
    (Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>).mockResolvedValue(
      undefined,
    );
  });

  it('builds HTML from bilingual cues and rejects an empty store', async () => {
    const cues: Cue[] = [
      { start: 0, end: 2, text: 'Hello', translation: '你好' },
      { start: 2.5, end: 4, text: 'World', translation: '世界' },
    ];
    const ok = await exportPdf({
      store: fakeStore(cues),
      videoId: 'vid',
      title: 'Title',
      author: 'Author',
      bilingual: true,
    });
    expect(ok).toBe(true);
    const html = ((Print.printToFileAsync as jest.Mock).mock.calls[0][0] as { html: string }).html;
    expect(html).toContain('Hello');
    expect(html).toContain('你好');
    expect(html).toContain('Author');

    const empty = await exportPdf({
      store: fakeStore([]),
      videoId: 'vid',
      title: 'T',
      author: 'A',
      bilingual: false,
    });
    expect(empty).toBe(false);
  });
});

describe('platform/system openExternal（C-08 外链白名单）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['https://example.com/article'],
    ['mailto:someone@example.com'],
    ['tel:+123456'],
    ['sms:+123456'],
  ])('opens the allowlisted external URL %s', async (url) => {
    await openExternal(url);
    expect(mockLinkingOpenUrl).toHaveBeenCalledTimes(1);
    expect(mockLinkingOpenUrl).toHaveBeenCalledWith(url);
  });

  it.each([
    ['https://www.youtube.com/watch?v=abc'],
    ['https://accounts.google.com/ServiceLogin'],
    ['https://googleads.g.doubleclick.net/pagead'],
    ['javascript:alert(1)'],
    ['kissly://settings'],
    ['not a url'],
    [''],
  ])('rejects the blocked URL %s without calling Linking', async (url) => {
    await openExternal(url);
    expect(mockLinkingOpenUrl).not.toHaveBeenCalled();
  });
});
