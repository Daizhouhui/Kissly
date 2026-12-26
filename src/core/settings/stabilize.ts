import type { Settings } from './types';

function sameJsonElements(prev: readonly unknown[], next: readonly unknown[]): boolean {
  if (prev.length !== next.length) return false;
  for (let index = 0; index < prev.length; index += 1) {
    if (prev[index] === next[index]) continue;
    if (JSON.stringify(prev[index]) !== JSON.stringify(next[index])) return false;
  }
  return true;
}

function reuseStringArray<T extends string>(prev: readonly T[], next: readonly T[]): readonly T[] {
  if (prev === next) return next;
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
    return next;
  }
  for (let index = 0; index < prev.length; index += 1) {
    if (prev[index] !== next[index]) return next;
  }
  return prev;
}

function reuseObjectArray<T>(
  prev: readonly T[],
  next: readonly T[],
  maxSerializedItems = 64,
): readonly T[] {
  if (prev === next) return next;
  if (!Array.isArray(prev) || !Array.isArray(next)) return next;
  if (next.length > maxSerializedItems) return next;
  return sameJsonElements(prev, next) ? prev : next;
}

function shallowEqualObject(prev: Record<string, unknown>, next: Record<string, unknown>): boolean {
  if (prev === next) return true;
  if (!prev || !next || typeof prev !== 'object' || typeof next !== 'object') {
    return false;
  }
  if (Array.isArray(prev) || Array.isArray(next)) return false;
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return false;
  for (const key of prevKeys) {
    if (!Object.prototype.hasOwnProperty.call(next, key)) return false;
    if (!Object.is(prev[key], next[key])) return false;
  }
  return true;
}

function reuseFlatObject<T extends Record<string, unknown>>(prev: T, next: T): T {
  if (!prev || !next || Array.isArray(prev) || Array.isArray(next)) return next;
  return shallowEqualObject(prev, next) ? prev : next;
}

export function stabilizeSettings(prev: Settings, next: Settings): Settings {
  if (!prev) return next;
  if (prev === next) return prev;

  const stabilized: Settings = {
    ...next,
    autoFreeOrder: reuseStringArray(
      prev.autoFreeOrder,
      next.autoFreeOrder,
    ) as Settings['autoFreeOrder'],
    autoPaidOrder: reuseStringArray(
      prev.autoPaidOrder,
      next.autoPaidOrder,
    ) as Settings['autoPaidOrder'],
    openaiProfiles: reuseObjectArray(
      prev.openaiProfiles,
      next.openaiProfiles,
    ) as Settings['openaiProfiles'],
    customSubtitleTemplates: reuseObjectArray(
      prev.customSubtitleTemplates,
      next.customSubtitleTemplates,
    ) as Settings['customSubtitleTemplates'],
    subtitle: reuseFlatObject(
      prev.subtitle as unknown as Record<string, unknown>,
      next.subtitle as unknown as Record<string, unknown>,
    ) as unknown as Settings['subtitle'],
    webdav: reuseFlatObject(
      prev.webdav as unknown as Record<string, unknown>,
      next.webdav as unknown as Record<string, unknown>,
    ) as unknown as Settings['webdav'],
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
