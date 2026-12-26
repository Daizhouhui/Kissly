export type TimerHandle = unknown;

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, Math.max(0, ms)),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type ManualTimer = {
  id: number;
  at: number;
  intervalMs?: number;
  callback: () => void;
  cleared: boolean;
};

export type ManualClock = Clock & {
  advance(ms: number): void;
  pending(): number;
  setNow(value: number): void;
};

export function createManualClock(initialNow = 0): ManualClock {
  let now = initialNow;
  let nextId = 1;
  const timers = new Map<number, ManualTimer>();
  const activeTimers = () =>
    Array.from(timers.values())
      .filter((timer) => !timer.cleared)
      .sort((a, b) => a.at - b.at || a.id - b.id);

  return {
    now: () => now,
    setTimeout(callback, ms) {
      const id = nextId++;
      const timer: ManualTimer = {
        id,
        at: now + Math.max(0, ms),
        callback,
        cleared: false,
      };
      timers.set(id, timer);
      return timer;
    },
    clearTimeout(handle) {
      const timer = handle as ManualTimer | undefined;
      if (timer) timer.cleared = true;
    },
    advance(ms) {
      const target = now + Math.max(0, ms);
      for (let guard = 0; guard < 10000; guard += 1) {
        const due = activeTimers().find((timer) => timer.at <= target);
        if (!due) break;
        now = due.at;
        timerFire(due);
      }
      now = target;
    },
    pending() {
      return activeTimers().length;
    },
    setNow(value) {
      now = value;
    },
  };
}

function timerFire(timer: ManualTimer): void {
  timer.cleared = true;
  timer.callback();
}

export type ScheduledTaskOptions = {
  name: string;
  delayMs: number;
  intervalMs?: number;
  onRun: () => void | Promise<void>;
  onError?: (error: unknown) => void;
};

export type ScheduledTaskHandle = {
  readonly name: string;
  cancel(): void;
  readonly cancelled: boolean;
};

export interface TaskScheduler {
  schedule(options: ScheduledTaskOptions): ScheduledTaskHandle;
}

export function createScheduler(clock: Clock = systemClock): TaskScheduler {
  return {
    schedule(options) {
      let cancelled = false;
      let handle: TimerHandle | undefined;

      const run = () => {
        if (cancelled) return;
        const invoke = async () => {
          try {
            await options.onRun();
          } catch (error) {
            options.onError?.(error);
          }
        };
        void invoke();
        if (!cancelled && options.intervalMs && options.intervalMs > 0) {
          handle = clock.setTimeout(run, options.intervalMs);
        }
      };

      const delay = options.intervalMs ? options.delayMs : options.delayMs;
      handle = clock.setTimeout(run, delay);

      return {
        name: options.name,
        get cancelled() {
          return cancelled;
        },
        cancel() {
          cancelled = true;
          if (handle !== undefined) clock.clearTimeout(handle);
        },
      };
    },
  };
}

export function delay(ms: number, clock: Clock = systemClock): Promise<void> {
  return new Promise((resolve) => {
    clock.setTimeout(resolve, ms);
  });
}
