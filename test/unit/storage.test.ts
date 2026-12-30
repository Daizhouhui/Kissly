import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getStorageWriteFailureStats,
  loadCached,
  loadJson,
  removeKey,
  resetStorageWriteFailureStats,
  saveJson,
} from '../../src/core/storage';

describe('core/storage 缓存容错回退', () => {
  beforeEach(() => {
    resetStorageWriteFailureStats();
    (
      AsyncStorage as unknown as { __INTERNAL_MOCK_STORAGE__: Record<string, string> }
    ).__INTERNAL_MOCK_STORAGE__ = {};
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('正常情况下 JSON 可往返读写', async () => {
    await saveJson('round-trip', { x: 1 });
    await expect(loadJson('round-trip', null)).resolves.toEqual({ x: 1 });
  });

  it('读取/解析失败按 fallback 回退，不抛错阻断 UI', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('storage down'));

    await expect(loadJson('missing', 'fallback')).resolves.toBe('fallback');
    await expect(loadCached('missing', 1000)).resolves.toBeNull();
  });

  it('删除缓存项失败静默完成，不抛错', async () => {
    jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValue(new Error('storage down'));

    await expect(removeKey('stale')).resolves.toBeUndefined();
  });

  it('读取/清理失败同一 key 只告警一次，不刷屏', async () => {
    const warns: string[] = [];
    const warnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation((...args: unknown[]) => warns.push(args.join(' ')));
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('down'));

    await loadJson('once', 'fb');
    await loadJson('once', 'fb');

    expect(warns.filter((line) => line.includes('once'))).toHaveLength(1);
    warnSpy.mockRestore();
  });

  it('写入失败仍计入失败统计（既有行为不变，不上抛）', async () => {
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('disk full'));

    await saveJson('alpha', { ok: true });

    expect(getStorageWriteFailureStats().total).toBe(1);
  });
});
