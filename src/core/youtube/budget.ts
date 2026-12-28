import { AppError } from '../foundation/result';
import { systemClock, type Clock } from '../foundation/clock';

export type RequestBudgetOptions = {
  maxConcurrent?: number;
  maxRequestsPerWindow?: number;
  windowMs?: number;
  maxResponseBytes?: number;
  clock?: Clock;
};

export type RequestBudgetSnapshot = {
  inFlight: number;
  pending: number;
  grantedInWindow: number;
  totalRequests: number;
  totalBytes: number;
  maxConcurrent: number;
  maxRequestsPerWindow: number;
  windowMs: number;
  maxResponseBytes: number;
};

const DEFAULT_MAX_CONCURRENT = 4;
const DEFAULT_MAX_REQUESTS_PER_WINDOW = 60;
const DEFAULT_WINDOW_MS = 60_000;
/** Same 8 MiB response ceiling used by the reference app's caption paths. */
export const DEFAULT_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

export class RequestBudget {
  private readonly clock: Clock;
  private readonly maxConcurrent: number;
  private readonly maxRequestsPerWindow: number;
  private readonly windowMs: number;
  readonly maxResponseBytes: number;
  private inFlight = 0;
  private readonly granted: number[] = [];
  private readonly waiters: Array<{
    resolve: (release: () => void) => void;
    reject: (error: unknown) => void;
    signal?: AbortSignal;
    onAbort?: () => void;
    timer?: unknown;
  }> = [];
  private totalRequests = 0;
  private totalBytes = 0;

  constructor(options: RequestBudgetOptions = {}) {
    this.clock = options.clock ?? systemClock;
    this.maxConcurrent = Math.max(1, options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT);
    this.maxRequestsPerWindow = Math.max(
      1,
      options.maxRequestsPerWindow ?? DEFAULT_MAX_REQUESTS_PER_WINDOW,
    );
    this.windowMs = Math.max(1, options.windowMs ?? DEFAULT_WINDOW_MS);
    this.maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  }

  snapshot(): RequestBudgetSnapshot {
    this.prune();
    return {
      inFlight: this.inFlight,
      pending: this.waiters.length,
      grantedInWindow: this.granted.length,
      totalRequests: this.totalRequests,
      totalBytes: this.totalBytes,
      maxConcurrent: this.maxConcurrent,
      maxRequestsPerWindow: this.maxRequestsPerWindow,
      windowMs: this.windowMs,
      maxResponseBytes: this.maxResponseBytes,
    };
  }

  acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) {
      return Promise.reject(
        AppError.cancelled('request budget acquire aborted', { code: 'aborted' }),
      );
    }
    this.prune();
    if (this.canGrant()) {
      return Promise.resolve(this.grant());
    }
    return new Promise<() => void>((resolve, reject) => {
      const waiter: (typeof this.waiters)[number] = { resolve, reject, signal };
      if (signal) {
        waiter.onAbort = () => {
          const index = this.waiters.indexOf(waiter);
          if (index >= 0) this.waiters.splice(index, 1);
          if (waiter.timer !== undefined) this.clock.clearTimeout(waiter.timer);
          reject(
            AppError.cancelled('request budget acquire aborted', {
              code: 'aborted',
            }),
          );
        };
        signal.addEventListener('abort', waiter.onAbort, { once: true });
      }
      this.waiters.push(waiter);
      this.scheduleWake();
    });
  }

  recordBytes(bytes: number): void {
    this.totalBytes += Math.max(0, Math.floor(bytes));
  }

  private canGrant(): boolean {
    return this.inFlight < this.maxConcurrent && this.granted.length < this.maxRequestsPerWindow;
  }

  private grant(): () => void {
    this.inFlight += 1;
    this.granted.push(this.clock.now());
    this.totalRequests += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.inFlight -= 1;
      this.pump();
    };
  }

  private prune(): void {
    const cutoff = this.clock.now() - this.windowMs;
    while (this.granted.length && this.granted[0] <= cutoff) {
      this.granted.shift();
    }
  }

  private pump(): void {
    this.prune();
    while (this.waiters.length && this.canGrant()) {
      const waiter = this.waiters.shift();
      if (!waiter) break;
      if (waiter.signal?.aborted) continue;
      if (waiter.onAbort && waiter.signal) {
        waiter.signal.removeEventListener('abort', waiter.onAbort);
      }
      if (waiter.timer !== undefined) this.clock.clearTimeout(waiter.timer);
      waiter.resolve(this.grant());
    }
    this.scheduleWake();
  }

  private scheduleWake(): void {
    if (!this.waiters.length) return;
    const head = this.waiters[0];
    if (head.timer !== undefined) return;
    if (this.granted.length < this.maxRequestsPerWindow) return;
    const waitMs = Math.max(1, this.granted[0] + this.windowMs - this.clock.now());
    head.timer = this.clock.setTimeout(() => {
      head.timer = undefined;
      this.pump();
    }, waitMs);
  }
}
