import { useCallback, useEffect, useRef, useState } from 'react';
import { toAppError, type AppError, type Result } from '@/src/core/foundation';
import type { AsyncState } from '@/src/ui/components/asyncState';

export type AsyncResource<T> = {
  state: AsyncState<T>;
  reload: () => void;
  setData: (value: T) => void;
};

function staleValueOf<T>(state: AsyncState<T>): T | undefined {
  if (state.status === 'data') return state.value;
  if (state.status === 'error') return state.value;
  return undefined;
}

function errorState<T>(previous: AsyncState<T>, error: AppError, retry: () => void): AsyncState<T> {
  const stale = staleValueOf(previous);
  return stale === undefined
    ? { status: 'error', error, retry }
    : { status: 'error', error, retry, value: stale };
}

function beginRefresh<T>(previous: AsyncState<T>, depsChanged: boolean): AsyncState<T> {
  if (depsChanged) return { status: 'loading' };
  if (previous.status === 'data') return { ...previous, refreshing: true };
  if (previous.status === 'error' && previous.value !== undefined) {
    return { status: 'data', value: previous.value, refreshing: true };
  }
  return { status: 'loading' };
}

function depsEqual(previous: ReadonlyArray<unknown>, next: ReadonlyArray<unknown>): boolean {
  if (previous.length !== next.length) return false;
  for (let index = 0; index < previous.length; index += 1) {
    if (!Object.is(previous[index], next[index])) return false;
  }
  return true;
}

export function useAsyncResource<T>(
  loader: () => Promise<Result<T>>,
  deps: ReadonlyArray<unknown>,
): AsyncResource<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const loaderRef = useRef(loader);
  const previousDepsRef = useRef<ReadonlyArray<unknown> | null>(null);
  loaderRef.current = loader;

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback((value: T) => setState({ status: 'data', value }), []);

  useEffect(() => {
    let active = true;
    const previousDeps = previousDepsRef.current;
    const depsChanged = previousDeps !== null && !depsEqual(previousDeps, deps);
    previousDepsRef.current = [...deps];
    setState((previous) => beginRefresh(previous, depsChanged));
    const run = async () => {
      try {
        const result = await loaderRef.current();
        if (!active) return;
        if (result.ok) setState({ status: 'data', value: result.value });
        else setState((previous) => errorState(previous, result.error, reload));
      } catch (error) {
        if (!active) return;
        setState((previous) => errorState(previous, toAppError(error), reload));
      }
    };
    void run();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, reload]);

  return { state, reload, setData };
}
