import { useCallback, useEffect, useRef, useState } from 'react';
import { toAppError, type Result } from '@/src/core/foundation';
import type { AsyncState } from '@/src/ui/components/asyncState';

export type AsyncResource<T> = {
  state: AsyncState<T>;
  reload: () => void;
  setData: (value: T) => void;
};

export function useAsyncResource<T>(
  loader: () => Promise<Result<T>>,
  deps: ReadonlyArray<unknown>,
): AsyncResource<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback((value: T) => setState({ status: 'data', value }), []);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    const run = async () => {
      try {
        const result = await loaderRef.current();
        if (!active) return;
        if (result.ok) setState({ status: 'data', value: result.value });
        else setState({ status: 'error', error: result.error, retry: reload });
      } catch (error) {
        if (!active) return;
        setState({ status: 'error', error: toAppError(error), retry: reload });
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
