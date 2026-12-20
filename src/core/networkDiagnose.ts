import { Platform } from 'react-native';

/** 一次加载超时大致卡在哪一层。 */
export type LoadFailureKind = 'offline' | 'blocked' | 'slow';

async function probe(url: string, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      signal: controller.signal,
    });
    // 只要拿到任意 HTTP 响应（包括 403/404/501），就说明这一层网络是通的。
    return response.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function run(timeoutMs: number): Promise<LoadFailureKind> {
  const stamp = Date.now();
  // 三个探测并行，最坏耗时只等于单个超时；国内站点用多个，避免 VPN 下
  // 某一个域名 DNS 不解析时被误判成“设备没网”。
  const [youtubeOk, qqOk, baiduOk] = await Promise.all([
    probe(
      `https://www.youtube.com/generate_204?kiss_probe=${stamp}`,
      timeoutMs
    ),
    probe(`https://www.qq.com/?kiss_probe=${stamp}`, timeoutMs),
    probe(`https://www.baidu.com/favicon.ico?kiss_probe=${stamp}`, timeoutMs),
  ]);
  if (youtubeOk) return 'slow';
  if (qqOk || baiduOk) return 'blocked';
  return 'offline';
}

// 视频和字幕几乎同时超时：共享同一次探测结果，避免两处提示说法不一致；
// 短时间内复用结果，也避免提示文案来回跳变。
const CACHE_TTL_MS = 6000;
let cached: { kind: LoadFailureKind; at: number } | null = null;
let inflight: Promise<LoadFailureKind> | null = null;

/**
 * 判断一次加载超时属于哪种情况：
 * - YouTube 可达：只是当前网络/页面加载慢 → 'slow'
 * - YouTube 不可达但国内站点可达：大概率未开代理/VPN → 'blocked'
 * - 全部不可达：设备没网 → 'offline'
 * `fresh: true` 时跳过缓存重新探测（用于重试、提前探测等场景）。
 */
export function diagnoseLoadFailure(
  timeoutMs = 1500,
  options?: { fresh?: boolean }
): Promise<LoadFailureKind> {
  if (Platform.OS === 'web') return Promise.resolve('slow');
  const fresh = options?.fresh === true;
  if (!fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return Promise.resolve(cached.kind);
  }
  if (!fresh && inflight) return inflight;
  const task = run(timeoutMs)
    .then((kind) => {
      cached = { kind, at: Date.now() };
      if (inflight === task) inflight = null;
      return kind;
    })
    .catch(() => {
      if (inflight === task) inflight = null;
      return 'slow' as const;
    });
  inflight = task;
  return task;
}