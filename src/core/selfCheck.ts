export type SelfCheckStatus = 'pass' | 'warn' | 'fail' | 'skip';

export type SelfCheckResult = {
  id: string;
  label: string;
  status: SelfCheckStatus;
  detail: string;
  durationMs: number;
};

export type SelfCheckStorage = {
  save: (key: string, value: unknown) => Promise<void>;
  load: (key: string) => Promise<unknown>;
  remove: (key: string) => Promise<void>;
};

export const SELF_CHECK_STORAGE_KEY = 'diag:self-check';

export async function runSelfCheck(
  id: string,
  label: string,
  task: () => Promise<string> | string,
  options?: { skipDetail?: string }
): Promise<SelfCheckResult> {
  const startedAt = Date.now();
  if (options?.skipDetail) {
    return {
      id,
      label,
      status: 'skip',
      detail: options.skipDetail,
      durationMs: Date.now() - startedAt,
    };
  }
  try {
    const detail = await task();
    return {
      id,
      label,
      status: 'pass',
      detail,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      id,
      label,
      status: 'fail',
      detail: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startedAt,
    };
  }
}

const ORIENTATION_NAMES: Record<number, string> = {
  0: 'UNKNOWN',
  1: 'PORTRAIT_UP',
  2: 'PORTRAIT_DOWN',
  3: 'LANDSCAPE_LEFT',
  4: 'LANDSCAPE_RIGHT',
};

/**
 * Settings and non-player screens must stay portrait. Returns fail on a
 * landscape reading so the user immediately sees a broken lock.
 */
export function classifyOrientation(value: number): {
  status: SelfCheckStatus;
  detail: string;
} {
  const name = ORIENTATION_NAMES[value] ?? `UNKNOWN(${value})`;
  if (value === 1 || value === 2) {
    return { status: 'pass', detail: `当前方向：${name}` };
  }
  if (value === 3 || value === 4) {
    return { status: 'fail', detail: `当前方向：${name}（应为竖屏）` };
  }
  return { status: 'warn', detail: `当前方向：${name}` };
}

export async function runStorageRoundTrip(
  storage: SelfCheckStorage,
  key: string = SELF_CHECK_STORAGE_KEY
): Promise<string> {
  const token = `check-${Date.now()}`;
  try {
    await storage.save(key, { token });
    const loaded = (await storage.load(key)) as { token?: unknown } | null;
    if (!loaded || loaded.token !== token) {
      throw new Error('存储回读内容不一致');
    }
    return '读写正常';
  } finally {
    await storage.remove(key).catch(() => undefined);
  }
}

export async function checkReleaseSource(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(
      'https://api.github.com/repos/Daizhouhui/Kissly/releases/latest',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Kissly-Self-Check',
        },
        signal: controller.signal,
      }
    );
    if (!response.ok) {
      throw new Error(`更新源返回 ${response.status}`);
    }
    const payload = (await response.json()) as { tag_name?: unknown };
    const tag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : '';
    if (!tag) throw new Error('更新源没有返回版本号');
    return `最新版本 ${tag}`;
  } finally {
    clearTimeout(timer);
  }
}