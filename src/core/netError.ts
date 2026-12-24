/**
 * 网络类错误的统一判定与用户可读文案。
 *
 * 之前「这个报错算不算网络问题」在播放器（src/ui/playerHelpers.ts）和
 * 添加订阅页里各写了一套正则，改一处漏一处。判定和文案只保留这一份，
 * 其他模块直接引用，避免同类提示在不同页面分裂成不同说法。
 */

import { tr } from './i18n';

export const NETWORK_ERROR_MESSAGE = '网络请求失败：请检查本机代理是否可用，或稍后重试。';

/** fetch 失败、超时、被取消、以及 RN 的 TypeError 都按网络类问题处理。 */
export function isNetworkLikeError(error: unknown): boolean {
  const err = error as { name?: string; code?: string; message?: string } | null;
  const message = String(err?.message ?? error ?? '');
  return (
    err?.name === 'TypeError' ||
    err?.name === 'HttpTimeoutError' ||
    err?.code === 'ETIMEDOUT' ||
    /network request failed|failed to fetch|load failed|timed out|timeout|超时|abort/i.test(
      message
    )
  );
}

/** 网络类错误换成统一中文说明，其他错误照原样返回，交给调用方展示。 */
export function describeNetworkError(error: unknown): string {
  if (isNetworkLikeError(error)) return tr(NETWORK_ERROR_MESSAGE);
  return error instanceof Error ? error.message : String(error);
}