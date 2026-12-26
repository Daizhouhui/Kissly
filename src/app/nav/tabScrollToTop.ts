import { useEffect } from 'react';

type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();

export function requestScrollToTop(tab: string): void {
  const set = listeners.get(tab);
  if (!set) return;
  for (const listener of set) listener();
}

export function subscribeScrollToTop(tab: string, listener: Listener): () => void {
  let set = listeners.get(tab);
  if (!set) {
    set = new Set();
    listeners.set(tab, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) listeners.delete(tab);
  };
}

export function useScrollToTopEvent(tab: string, handler: Listener): void {
  useEffect(() => subscribeScrollToTop(tab, handler), [tab, handler]);
}
