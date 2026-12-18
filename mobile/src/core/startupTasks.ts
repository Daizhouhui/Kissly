/**
 * 冷启动后的低优先级任务调度（O-4）。
 *
 * 先等待 delayMs 让首屏渲染与路由过渡完成，再在空闲时机（RN 0.88 使用
 * requestIdleCallback）执行任务；任一步取消后都不会执行。
 */
export type DeferredTaskScheduler = {
  setTimeout: (callback: () => void, delayMs: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  runWhenIdle: (callback: () => void) => void;
};

export function scheduleDeferredStartupTask(
  delayMs: number,
  task: () => void,
  scheduler: DeferredTaskScheduler
): () => void {
  let finished = false;
  let cancelled = false;
  let handle: unknown = null;

  const run = () => {
    if (finished || cancelled) return;
    finished = true;
    handle = null;
    task();
  };

  handle = scheduler.setTimeout(() => {
    scheduler.runWhenIdle(run);
  }, Math.max(0, Number.isFinite(delayMs) ? delayMs : 0));

  return () => {
    cancelled = true;
    if (handle != null) {
      scheduler.clearTimeout(handle);
      handle = null;
    }
  };
}