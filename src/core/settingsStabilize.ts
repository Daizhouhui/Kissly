import type { Settings } from './types';

/**
 * P0 / L1 设置结构共享与同值短路：
 * normalizeSettings 每次都会为 subtitle、openaiProfiles、autoFreeOrder、
 * autoPaidOrder、customSubtitleTemplates 生成新引用。本函数在字段值未变时
 * 复用 prev 中对应子对象引用；若 44 个顶层字段全部未变，直接返回 prev 本身，
 * 让 patchSettings 提前 return state，切断无关 store 订阅与持久化广播。
 */

function reuseStringArray<T extends string>(prev: T[], next: T[]): T[] {
  if (prev === next) return next;
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
    return next;
  }
  for (let i = 0; i < prev.length; i++) {
    if (prev[i] !== next[i]) return next;
  }
  return prev;
}

function sameJsonElements(
  prev: readonly unknown[],
  next: readonly unknown[]
): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    if (prev[i] === next[i]) continue;
    if (JSON.stringify(prev[i]) !== JSON.stringify(next[i])) return false;
  }
  return true;
}

function reuseObjectArray<T>(
  prev: readonly T[],
  next: readonly T[],
  maxSerializedItems = 64
): T[] {
  if (prev === next) return next as T[];
  if (!Array.isArray(prev) || !Array.isArray(next)) return next as T[];
  // 列表异常庞大时保守返回新引用，避免同步 JSON.stringify 反而增加耗时
  if (next.length > maxSerializedItems) return next as T[];
  return sameJsonElements(prev, next) ? (prev as T[]) : (next as T[]);
}

function shallowEqualObject(
  prev: Record<string, unknown>,
  next: Record<string, unknown>
): boolean {
  if (prev === next) return true;
  if (!prev || !next || typeof prev !== 'object' || typeof next !== 'object') return false;
  if (Array.isArray(prev) || Array.isArray(next)) return false;
  const ka = Object.keys(prev);
  const kb = Object.keys(next);
  if (ka.length !== kb.length) return false;
  for (const key of ka) {
    if (!Object.prototype.hasOwnProperty.call(next, key)) return false;
    if (!Object.is(prev[key], next[key])) return false;
  }
  return true;
}

function reuseFlatObject<T extends Record<string, unknown>>(prev: T, next: T): T {
  if (!prev || !next || Array.isArray(prev) || Array.isArray(next)) return next;
  return shallowEqualObject(prev, next) ? prev : next;
}

/**
 * 返回引用稳定后的 settings。若 prev 与 next 值完全等价，返回 prev（===）。
 */
export function stabilizeSettings(prev: Settings, next: Settings): Settings {
  if (!prev) return next;
  if (prev === next) return prev;

  const stabilized: Settings = {
    ...next,
    autoFreeOrder: reuseStringArray(prev.autoFreeOrder, next.autoFreeOrder),
    autoPaidOrder: reuseStringArray(prev.autoPaidOrder, next.autoPaidOrder),
    openaiProfiles: reuseObjectArray(prev.openaiProfiles, next.openaiProfiles),
    customSubtitleTemplates: reuseObjectArray(
      prev.customSubtitleTemplates,
      next.customSubtitleTemplates
    ),
    subtitle: reuseFlatObject(prev.subtitle, next.subtitle),
    webdav: reuseFlatObject(prev.webdav, next.webdav),
  };

  const prevKeys = Object.keys(prev) as Array<keyof Settings>;
  const nextKeys = Object.keys(stabilized) as Array<keyof Settings>;
  if (prevKeys.length !== nextKeys.length) return stabilized;
  for (const key of nextKeys) {
    if (!Object.prototype.hasOwnProperty.call(prev, key)) return stabilized;
    if (!Object.is(prev[key], stabilized[key])) return stabilized;
  }
  return prev;
}