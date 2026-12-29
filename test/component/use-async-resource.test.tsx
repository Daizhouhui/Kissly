import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppError, err, ok, type Result } from '@/src/core/foundation';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('useAsyncResource（stale-while-revalidate）', () => {
  it('首屏无数据时显示 loading，成功后进入 data', async () => {
    const pending = deferred<Result<string>>();
    const { result } = await renderHook(() => useAsyncResource(() => pending.promise, []));
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => {
      pending.resolve(ok('first'));
    });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 'first' });
    });
  });

  it('reload 时保留旧 value 并标记 refreshing，不回退到骨架 loading', async () => {
    let call = 0;
    const pending = deferred<Result<string>>();
    const { result } = await renderHook(() =>
      useAsyncResource(() => {
        call += 1;
        return call === 1 ? Promise.resolve(ok('first')) : pending.promise;
      }, []),
    );
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 'first' });
    });

    await act(async () => {
      result.current.reload();
    });
    expect(result.current.state).toEqual({ status: 'data', value: 'first', refreshing: true });

    await act(async () => {
      pending.resolve(ok('second'));
    });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 'second' });
    });
  });

  it('reload 失败时进入 error 且保留上次数据，重试可回到旧数据态', async () => {
    let call = 0;
    const failure = AppError.network('offline');
    const { result } = await renderHook(() =>
      useAsyncResource((): Promise<Result<string>> => {
        call += 1;
        if (call === 1) return Promise.resolve(ok('cached'));
        if (call === 2) return Promise.resolve(err(failure));
        return new Promise<Result<string>>(() => undefined);
      }, []),
    );
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 'cached' });
    });

    await act(async () => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(result.current.state).toEqual({
        status: 'error',
        error: failure,
        retry: result.current.reload,
        value: 'cached',
      });
    });

    await act(async () => {
      if (result.current.state.status === 'error') result.current.state.retry?.();
    });
    expect(result.current.state).toEqual({ status: 'data', value: 'cached', refreshing: true });
  });

  it('loader 抛异常时转换为 AppError 且保留旧数据', async () => {
    let call = 0;
    const { result } = await renderHook(() =>
      useAsyncResource(async (): Promise<Result<number>> => {
        call += 1;
        if (call === 1) return ok(42);
        throw new Error('boom');
      }, []),
    );
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 42 });
    });
    await act(async () => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('error');
    });
    if (result.current.state.status === 'error') {
      expect(result.current.state.error.kind).toBe('unknown');
      expect(result.current.state.value).toBe(42);
    }
  });

  it('资源依赖切换时仍回到 loading，避免展示旧资源数据', async () => {
    const pending = deferred<Result<string>>();
    const { result, rerender } = await renderHook(
      ({ key }: { key: string }) =>
        useAsyncResource(
          () => (key === 'a' ? Promise.resolve(ok('A')) : pending.promise),
          [key],
        ),
      { initialProps: { key: 'a' } },
    );
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 'A' });
    });
    await act(async () => {
      await rerender({ key: 'b' });
    });
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => {
      pending.resolve(ok('B'));
    });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'data', value: 'B' });
    });
  });
});