import { err, ok, toAppError, type KeyValueStore } from '@/src/core/foundation';
import { runSelfCheck, type SelfCheckDeps } from './selfCheck';

const t = (key: string, vars?: Record<string, string | number>) =>
  vars ? `${key}:${JSON.stringify(vars)}` : key;

function createMemoryKv(): KeyValueStore {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return map.has(key) ? (map.get(key) as T) : undefined;
    },
    async set(key: string, value: unknown) {
      map.set(key, value);
    },
    async delete(key: string) {
      map.delete(key);
    },
    async keys(prefix = '') {
      return Array.from(map.keys()).filter((key) => key.startsWith(prefix));
    },
  };
}

function baseDeps(overrides: Partial<SelfCheckDeps> = {}): SelfCheckDeps {
  return {
    isWeb: false,
    getOrientation: async () => 1,
    kv: createMemoryKv(),
    webdavEnabled: false,
    testWebdav: async () => ok(undefined),
    checkUpdateSource: async () => ok('v1.4.4'),
    isAllowedProbe: (url) => url.startsWith('https://m.youtube.com/'),
    probeUrl: 'https://m.youtube.com/feed/channels',
    now: () => 1000,
    ...overrides,
  };
}

describe('runSelfCheck', () => {
  it('passes all checks in a healthy portrait environment', async () => {
    const items = await runSelfCheck(baseDeps(), t);
    expect(items.map((item) => item.id)).toEqual([
      'orientation',
      'loginProbe',
      'storage',
      'webdav',
      'updateSource',
    ]);
    expect(items.find((item) => item.id === 'orientation')?.status).toBe('pass');
    expect(items.find((item) => item.id === 'loginProbe')?.status).toBe('pass');
    expect(items.find((item) => item.id === 'storage')?.status).toBe('pass');
    expect(items.find((item) => item.id === 'webdav')?.status).toBe('skip');
    expect(items.find((item) => item.id === 'updateSource')?.status).toBe('pass');
  });

  it('fails orientation in landscape and skips on web', async () => {
    const landscape = await runSelfCheck(baseDeps({ getOrientation: async () => 3 }), t);
    expect(landscape.find((item) => item.id === 'orientation')?.status).toBe('fail');
    const web = await runSelfCheck(baseDeps({ isWeb: true }), t);
    expect(web.find((item) => item.id === 'orientation')?.status).toBe('skip');
  });

  it('detects a probe allowlist leak', async () => {
    const items = await runSelfCheck(baseDeps({ isAllowedProbe: () => true }), t);
    expect(items.find((item) => item.id === 'loginProbe')?.status).toBe('fail');
  });

  it('fails storage when read-back mismatches', async () => {
    const kv = createMemoryKv();
    kv.get = async <T>() => ({ token: 'wrong' }) as unknown as T;
    const items = await runSelfCheck(baseDeps({ kv }), t);
    expect(items.find((item) => item.id === 'storage')?.status).toBe('fail');
  });

  it('tests WebDAV only when enabled', async () => {
    const okItems = await runSelfCheck(
      baseDeps({ webdavEnabled: true, testWebdav: async () => ok(undefined) }),
      t,
    );
    expect(okItems.find((item) => item.id === 'webdav')?.status).toBe('pass');
    const failItems = await runSelfCheck(
      baseDeps({ webdavEnabled: true, testWebdav: async () => err(toAppError(new Error('nope'))) }),
      t,
    );
    expect(failItems.find((item) => item.id === 'webdav')?.status).toBe('fail');
  });

  it('reports update source failures', async () => {
    const items = await runSelfCheck(
      baseDeps({ checkUpdateSource: async () => err(toAppError(new Error('offline'))) }),
      t,
    );
    expect(items.find((item) => item.id === 'updateSource')?.status).toBe('fail');
  });
});
