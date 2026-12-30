import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as foundation from '../../src/core/foundation';
import { createLogBuffer, createLogger } from '../../src/core/foundation';
import {
  COVER_TINT_CACHE_LIMIT,
  COVER_TINT_FETCH_TIMEOUT_MS,
  getCachedCoverTint,
  resetCoverTintCache,
  sampleCoverTint,
  storeCoverTint,
} from '../../src/ui/theme/cover-color';

// 解码器默认走真实实现；仅 decode-error 用例临时替换为抛错实现。
jest.mock('../../src/core/foundation', () => {
  const actual = jest.requireActual('../../src/core/foundation');
  return {
    ...actual,
    deriveAmbientTintFromCoverBytes: jest.fn(actual.deriveAmbientTintFromCoverBytes),
  };
});

const FIXTURE_DIR = join(__dirname, '..', 'fixtures', 'covers');

function fixtureBuffer(name: string): ArrayBuffer {
  const buffer = readFileSync(join(FIXTURE_DIR, name));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

function mockFetchBytes(bytes: ArrayBuffer): ReturnType<typeof jest.spyOn> {
  return jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    arrayBuffer: () => Promise.resolve(bytes),
  } as unknown as Response);
}

function makeTestLogger() {
  const buffer = createLogBuffer(20);
  const logger = createLogger({ scope: 'ambient-test', minLevel: 'debug', buffer });
  return { buffer, logger };
}

describe('cover-color sampler（取色缓存 / 失败回退）', () => {
  beforeEach(() => {
    resetCoverTintCache();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('成功取色后写入 LRU 缓存，重复请求不再 fetch', async () => {
    const fetchSpy = mockFetchBytes(fixtureBuffer('solid-magenta.jpg'));
    const uri = 'https://example.test/cover-magenta.jpg';

    const first = await sampleCoverTint(uri, 'video:magenta');
    expect(first).not.toBeNull();
    expect(getCachedCoverTint('video:magenta')).toEqual(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const second = await sampleCoverTint(uri, 'video:magenta');
    expect(second).toEqual(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('灰度封面成功解码但无色度：缓存 null，避免重复下载', async () => {
    const fetchSpy = mockFetchBytes(fixtureBuffer('solid-gray.jpg'));
    const result = await sampleCoverTint('https://example.test/gray.jpg', 'video:gray');
    expect(result).toBeNull();
    expect(getCachedCoverTint('video:gray')).toBeNull();
    expect(await sampleCoverTint('https://example.test/gray.jpg', 'video:gray')).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('网络失败回退 null 且不缓存失败，下次仍会重试', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    expect(await sampleCoverTint('https://example.test/x.jpg', 'video:x')).toBeNull();
    expect(getCachedCoverTint('video:x')).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    fetchSpy.mockRestore();
    mockFetchBytes(fixtureBuffer('split-blue-gray.jpg'));
    const retried = await sampleCoverTint('https://example.test/x.jpg', 'video:x');
    expect(retried).not.toBeNull();
  });

  it('HTTP 非 2xx 视为失败（不缓存，回退静态）', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    } as unknown as Response);
    expect(await sampleCoverTint('https://example.test/404.jpg', 'video:404')).toBeNull();
    expect(getCachedCoverTint('video:404')).toBeUndefined();
  });

  it('LRU：超过容量淘汰最久未使用项，命中会刷新顺序', () => {
    for (let i = 0; i < COVER_TINT_CACHE_LIMIT; i++) {
      storeCoverTint(`k${i}`, { hueDeg: i, chroma: 0.1 });
    }
    // 触碰 k0 使其变为最新，k1 成为最旧
    expect(getCachedCoverTint('k0')).not.toBeUndefined();
    storeCoverTint('k-new', { hueDeg: 999, chroma: 0.1 });
    expect(tintKeys()).toHaveLength(COVER_TINT_CACHE_LIMIT);
    expect(getCachedCoverTint('k1')).toBeUndefined();
    expect(getCachedCoverTint('k0')).not.toBeUndefined();
    expect(getCachedCoverTint('k-new')).not.toBeUndefined();
  });

  it('并发同 key 请求复用同一 Promise（只下载一次）', async () => {
    const fetchSpy = mockFetchBytes(fixtureBuffer('solid-magenta.jpg'));
    const [a, b] = await Promise.all([
      sampleCoverTint('https://example.test/m.jpg', 'video:dup'),
      sampleCoverTint('https://example.test/m.jpg', 'video:dup'),
    ]);
    expect(a).toEqual(b);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('离线 fetch 失败：warn 记录原因与 cacheKey，不携带封面 URL，回退 null 且不缓存', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { buffer, logger } = makeTestLogger();
    const result = await sampleCoverTint(
      'https://example.test/secret-cover.jpg',
      'video:fail-offline',
      { logger },
    );
    expect(result).toBeNull();
    expect(getCachedCoverTint('video:fail-offline')).toBeUndefined();

    const entries = buffer.entries();
    expect(entries).toHaveLength(1);
    const entry = entries[0];
    expect(entry.level).toBe('warn');
    expect(entry.scope).toBe('ambient-test');
    expect(entry.data).toEqual({ cacheKey: 'video:fail-offline', reason: 'fetch-error' });
    expect(JSON.stringify(entry.data)).not.toContain('example.test');
    expect(entry.causes?.join(' ')).toContain('offline');
  });

  it('HTTP 非 2xx：warn 记录状态码，不缓存失败', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 404,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    } as unknown as Response);
    const { buffer, logger } = makeTestLogger();
    const result = await sampleCoverTint('https://example.test/404.jpg', 'video:fail-404', {
      logger,
    });
    expect(result).toBeNull();
    expect(getCachedCoverTint('video:fail-404')).toBeUndefined();

    const entry = buffer.entries()[0];
    expect(entry.level).toBe('warn');
    expect(entry.data).toEqual({
      cacheKey: 'video:fail-404',
      reason: 'http-status',
      status: 404,
    });
    expect(JSON.stringify(entry.data)).not.toContain('example.test');
  });

  it('成功下载但无可用色调：debug 记录 no-tint，缓存 null 后重复取样不再刷屏', async () => {
    const fetchSpy = mockFetchBytes(fixtureBuffer('solid-gray.jpg'));
    const { buffer, logger } = makeTestLogger();
    const first = await sampleCoverTint('https://example.test/gray.jpg', 'video:gray-log', {
      logger,
    });
    expect(first).toBeNull();
    expect(buffer.entries()).toHaveLength(1);
    const entry = buffer.entries()[0];
    expect(entry.level).toBe('debug');
    expect(entry.data?.reason).toBe('no-tint');
    expect(typeof entry.data?.byteLength).toBe('number');

    // 缓存 null 后第二次命中缓存，不应再产生日志
    const second = await sampleCoverTint('https://example.test/gray.jpg', 'video:gray-log', {
      logger,
    });
    expect(second).toBeNull();
    expect(buffer.entries()).toHaveLength(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('同 key 重复失败只记录一次（一次性限频），网络失败仍会重试', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { buffer, logger } = makeTestLogger();
    await sampleCoverTint('https://example.test/a.jpg', 'video:once', { logger });
    await sampleCoverTint('https://example.test/a.jpg', 'video:once', { logger });
    expect(buffer.entries()).toHaveLength(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('取色超时：warn 记录 timeout 原因', async () => {
    jest.useFakeTimers();
    try {
      jest.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => undefined));
      const { buffer, logger } = makeTestLogger();
      const pending = sampleCoverTint('https://example.test/t.jpg', 'video:timeout', { logger });
      await jest.advanceTimersByTimeAsync(COVER_TINT_FETCH_TIMEOUT_MS + 50);
      const result = await pending;
      expect(result).toBeNull();
      const entry = buffer.entries()[0];
      expect(entry.level).toBe('warn');
      expect(entry.data?.reason).toBe('timeout');
    } finally {
      jest.useRealTimers();
    }
  });

  it('成功取色：不产生失败日志', async () => {
    mockFetchBytes(fixtureBuffer('solid-magenta.jpg'));
    const { buffer, logger } = makeTestLogger();
    const tint = await sampleCoverTint('https://example.test/m.jpg', 'video:ok-log', { logger });
    expect(tint).not.toBeNull();
    expect(buffer.entries()).toHaveLength(0);
  });

  it('LRU 淘汰缓存条目时同步清理失败去重条目，淘汰后再次失败可重新记录', async () => {
    // 1. 离线失败一次：写入 fetch-error 一次性限频条目
    let fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { buffer, logger } = makeTestLogger();
    const first = await sampleCoverTint('https://example.test/evict.jpg', 'video:evict', {
      logger,
    });
    expect(first).toBeNull();
    expect(buffer.entries()).toHaveLength(1);

    // 2. 同 key 恢复后取色成功，进入 LRU 缓存（失败 guard 仍在）
    fetchSpy.mockRestore();
    fetchSpy = mockFetchBytes(fixtureBuffer('solid-magenta.jpg'));
    const recovered = await sampleCoverTint('https://example.test/evict.jpg', 'video:evict', {
      logger,
    });
    expect(recovered).not.toBeNull();
    expect(buffer.entries()).toHaveLength(1);

    // 3. 填满 LRU，把 video:evict 挤出去
    for (let i = 0; i < COVER_TINT_CACHE_LIMIT; i++) {
      storeCoverTint(`k${i}`, { hueDeg: i, chroma: 0.1 });
    }
    expect(getCachedCoverTint('video:evict')).toBeUndefined();

    // 4. 再次离线失败：guard 已随淘汰清理，应重新记录一条
    fetchSpy.mockRestore();
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const again = await sampleCoverTint('https://example.test/evict.jpg', 'video:evict', {
      logger,
    });
    expect(again).toBeNull();
    expect(getCachedCoverTint('video:evict')).toBeUndefined();
    expect(buffer.entries()).toHaveLength(2);
    const second = buffer.entries()[1];
    expect(second.level).toBe('warn');
    expect(second.data?.reason).toBe('fetch-error');
  });

  it('解码器抛错：warn 记录 decode-error，附 byteLength，不含 URL，不缓存', async () => {
    const deriveMock = foundation.deriveAmbientTintFromCoverBytes as unknown as jest.Mock;
    deriveMock.mockImplementationOnce(() => {
      throw new Error('decoder boom');
    });
    mockFetchBytes(fixtureBuffer('solid-magenta.jpg'));
    const { buffer, logger } = makeTestLogger();
    const result = await sampleCoverTint('https://example.test/decoder.jpg', 'video:decode', {
      logger,
    });
    expect(result).toBeNull();
    expect(getCachedCoverTint('video:decode')).toBeUndefined();

    const entry = buffer.entries()[0];
    expect(entry.level).toBe('warn');
    expect(entry.data).toEqual({
      cacheKey: 'video:decode',
      reason: 'decode-error',
      byteLength: expect.any(Number),
    });
    expect(JSON.stringify(entry.data)).not.toContain('example.test');
    expect(entry.causes?.join(' ')).toContain('decoder boom');
  });
});

function tintKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < COVER_TINT_CACHE_LIMIT + 2; i++) {
    if (getCachedCoverTint(`k${i}`) !== undefined) keys.push(`k${i}`);
  }
  if (getCachedCoverTint('k-new') !== undefined) keys.push('k-new');
  return keys;
}
