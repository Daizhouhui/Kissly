import { useCallback, useRef } from 'react';

/**
 * 弹层关闭后焦点回落所指向的触发元素 ref。
 * 与 `focusView(ref)` 的入参契约一致：宿主实例（Pressable/View）均可。
 */
export type TriggerRef = { current: unknown };

/**
 * 列表/多行屏内触发元素 ref 注册表：按稳定 key（如 entry.id / videoId）惰性创建，
 * 回调 ref 写入对应实例，避免闭包丢引用或整表重建。静态单点控件直接用 `useRef` 即可。
 */
export function useTriggerRefs() {
  const refs = useRef(new Map<string, TriggerRef>());

  const getRef = useCallback((key: string): TriggerRef => {
    let ref = refs.current.get(key);
    if (!ref) {
      ref = { current: null };
      refs.current.set(key, ref);
    }
    return ref;
  }, []);

  const setRef = useCallback(
    (key: string) => (node: unknown) => {
      getRef(key).current = node;
    },
    [getRef],
  );

  return { getRef, setRef };
}
