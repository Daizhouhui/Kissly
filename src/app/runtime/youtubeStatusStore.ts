import { useSyncExternalStore } from 'react';
import { kv } from './services';

export type YoutubeLoginStatus = 'unknown' | 'loggedIn' | 'loggedOut' | 'failed';

export type YoutubeStatusSnapshot = {
  status: YoutubeLoginStatus;
  checkedAt: number;
  avatar: string;
};

const STORAGE_KEY = 'appShell.youtube.v1';

let snapshot: YoutubeStatusSnapshot = { status: 'unknown', checkedAt: 0, avatar: '' };
const listeners = new Set<() => void>();

function emit(next: YoutubeStatusSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function getYoutubeStatus(): YoutubeStatusSnapshot {
  return snapshot;
}

export function subscribeYoutubeStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useYoutubeStatus(): YoutubeStatusSnapshot {
  return useSyncExternalStore(subscribeYoutubeStatus, getYoutubeStatus);
}

export function setYoutubeStatus(patch: Partial<YoutubeStatusSnapshot>): void {
  const next = { ...snapshot, ...patch };
  emit(next);
  // Login status persistence is best effort; the kv store already tracks the failure.
  void kv.set(STORAGE_KEY, next).catch(() => undefined);
}

export async function hydrateYoutubeStatus(): Promise<void> {
  const saved = await kv.get<Partial<YoutubeStatusSnapshot>>(STORAGE_KEY);
  if (!saved || typeof saved !== 'object') return;
  const status: YoutubeLoginStatus =
    saved.status === 'loggedIn' ||
    saved.status === 'loggedOut' ||
    saved.status === 'failed' ||
    saved.status === 'unknown'
      ? saved.status
      : 'unknown';
  emit({
    status,
    checkedAt: typeof saved.checkedAt === 'number' ? saved.checkedAt : 0,
    avatar: typeof saved.avatar === 'string' ? saved.avatar : '',
  });
}
