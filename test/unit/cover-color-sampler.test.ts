import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COVER_TINT_CACHE_LIMIT,
  getCachedCoverTint,
  resetCoverTintCache,
  sampleCoverTint,
  storeCoverTint,
} from '../../src/ui/theme/cover-color';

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
});

function tintKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < COVER_TINT_CACHE_LIMIT + 2; i++) {
    if (getCachedCoverTint(`k${i}`) !== undefined) keys.push(`k${i}`);
  }
  if (getCachedCoverTint('k-new') !== undefined) keys.push('k-new');
  return keys;
}
