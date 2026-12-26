import { createManualClock, createScheduler, delay } from '../../src/core/foundation/clock';
import {
  createLogBuffer,
  createLogger,
  createSelfCheckReport,
  exportLogText,
  formatLogEntry,
  redactLogData,
} from '../../src/core/foundation/log';

describe('foundation/log', () => {
  it('buffers entries, respects level thresholds and redacts secrets', () => {
    const callback = jest.fn();
    const clock = createManualClock(1000);
    const buffer = createLogBuffer(10);
    const logger = createLogger({
      scope: 'test',
      minLevel: 'debug',
      buffer,
      clock,
      sink: callback,
    });
    logger.debug('debug');
    logger.info('info', { password: 'hunter2', nested: { apiKey: 'k' }, list: [1] });
    logger.warn('warn', undefined, new Error('root'));
    logger.error('error', { ok: true }, new Error('boom'));
    logger.debug('overflow');
    const entries = buffer.entries();
    expect(entries.length).toBe(5);
    expect(entries[0].scope).toBe('test');
    expect(entries[1].data).toEqual({
      password: '[redacted]',
      nested: { apiKey: '[redacted]' },
      list: [1],
    });
    expect(entries[2].error).toBe('Error: root');
    expect(callback).toHaveBeenCalledTimes(5);
    const child = logger.child('child');
    child.info('from child');
    expect(buffer.entries().at(-1)?.scope).toBe('test.child');
    expect(child.child('').scope).toBe('test.child');

    expect(formatLogEntry(entries[1])).toContain('INFO');
    const report = createSelfCheckReport(buffer);
    expect(report.byLevel.error).toBe(1);
    expect(report.lastError?.message).toBe('error');
    expect(report.text.split('\n').length).toBe(6);
    expect(exportLogText(buffer, 'error').split('\n').length).toBe(1);
    buffer.clear();
    expect(buffer.entries()).toEqual([]);
    expect(redactLogData(undefined)).toBeUndefined();
    expect(redactLogData({ password: 1 }, ['password'])).toEqual({ password: '[redacted]' });
    expect(redactLogData({ deep: { a: { b: { c: { d: { e: 1 } } } } } })).toBeDefined();
  });

  it('filters entries below minLevel and supports default buffer', () => {
    const buffer = createLogBuffer(5);
    const logger = createLogger({ minLevel: 'warn', buffer });
    logger.info('ignored');
    logger.warn('kept');
    expect(buffer.entries().map((entry) => entry.message)).toEqual(['kept']);
    expect(createLogger().scope).toBe('app');
    expect(createLogBuffer(0).capacity).toBe(1);
  });
});

describe('foundation/clock', () => {
  it('manual clock advances timers in order and supports intervals', () => {
    const clock = createManualClock(0);
    const order: string[] = [];
    clock.setTimeout(() => order.push('late'), 50);
    const first = clock.setTimeout(() => order.push('early'), 10);
    clock.clearTimeout(first);
    clock.setTimeout(() => order.push('early-2'), 10);
    clock.advance(100);
    expect(order).toEqual(['early-2', 'late']);
    expect(clock.pending()).toBe(0);
    clock.setNow(500);
    expect(clock.now()).toBe(500);
    expect(typeof clock.clearTimeout(undefined)).toBe('undefined');
  });

  it('scheduler runs tasks, intervals, catches errors and cancels', async () => {
    const clock = createManualClock(0);
    const scheduler = createScheduler(clock);
    const runs: number[] = [];
    const errors: unknown[] = [];
    const task = scheduler.schedule({
      name: 'repeat',
      delayMs: 10,
      intervalMs: 10,
      onRun: () => {
        runs.push(clock.now());
        if (runs.length === 2) throw new Error('boom');
      },
      onError: (error) => errors.push(error),
    });
    expect(task.name).toBe('repeat');
    clock.advance(10);
    await Promise.resolve();
    clock.advance(10);
    await Promise.resolve();
    expect(runs.length).toBe(2);
    expect(errors.length).toBe(1);
    task.cancel();
    expect(task.cancelled).toBe(true);
    clock.advance(50);
    expect(runs.length).toBe(2);

    const once = scheduler.schedule({ name: 'once', delayMs: 5, onRun: () => undefined });
    once.cancel();
    expect(once.cancelled).toBe(true);
  });

  it('delay resolves after advancing the clock', async () => {
    const clock = createManualClock(0);
    let resolved = false;
    const pending = delay(20, clock).then(() => {
      resolved = true;
    });
    clock.advance(20);
    await pending;
    expect(resolved).toBe(true);
  });
});
