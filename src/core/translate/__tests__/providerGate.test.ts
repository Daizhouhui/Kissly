import { AppError, createManualClock } from '../../foundation';
import { httpStatusError } from '../errors';
import {
  MAX_COOLDOWN_MS,
  createProviderGate,
  parseRetryAfterMs,
  providerGateConfig,
} from '../providerGate';
import { advanceClock, flushMicrotasks, runClockUntil, sleep } from './helpers';

describe('translation provider gate', () => {
  it('caps concurrency at two and spaces starts by the minimum interval', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    let active = 0;
    let maxActive = 0;
    const starts: number[] = [];
    let done = 0;
    const tasks = Array.from({ length: 8 }, () =>
      gate.withProviderGate('google', async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        starts.push(clock.now());
        await new Promise<void>((resolve) => clock.setTimeout(resolve, 250));
        active -= 1;
        done += 1;
        return { status: 200 };
      }),
    );
    await flushMicrotasks();
    await runClockUntil(clock, () => done === 8, 25, 2000);
    await Promise.all(tasks);
    expect(maxActive).toBe(2);
    starts.sort((a, b) => a - b);
    for (let index = 1; index < starts.length; index += 1) {
      expect(starts[index] - starts[index - 1]).toBeGreaterThanOrEqual(200);
    }
  });

  it('sets a cooldown from a 429 Retry-After header before the next request', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    const result = await gate.withProviderGate('google2', async () => ({
      status: 429,
      text: 'rate limited',
      headers: { 'retry-after': '0.3' },
    }));
    expect(result.status).toBe(429);
    const snapshot = gate.snapshot('google2');
    expect(snapshot.cooldownUntil - clock.now()).toBe(300);
    expect(gate.isCoolingDown('google2')).toBe(true);

    let nextStart = 0;
    let done = false;
    const next = gate.withProviderGate('google2', async () => {
      nextStart = clock.now();
      done = true;
      return { status: 200 };
    });
    await flushMicrotasks();
    expect(nextStart).toBe(0);
    await runClockUntil(clock, () => done, 25, 100);
    await next;
    expect(nextStart - 1000).toBeGreaterThanOrEqual(300);
  });

  it('clamps a huge Retry-After to 30 seconds', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    await gate.withProviderGate('openrouter', async () => ({
      status: 429,
      text: '',
      headers: { 'retry-after': '999' },
    }));
    const cooldown = gate.snapshot('openrouter').cooldownUntil - clock.now();
    expect(cooldown).toBe(MAX_COOLDOWN_MS);
  });

  it('releases the slot when a request throws', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    let settled = 0;
    const failing = Array.from({ length: 4 }, () =>
      gate
        .withProviderGate('microsoft', async () => {
          throw new Error('boom');
        })
        .catch(() => {
          settled += 1;
        }),
    );
    await runClockUntil(clock, () => settled === 4, 25, 500);
    await Promise.all(failing);
    let nextDone = false;
    const next = gate.withProviderGate('microsoft', async () => {
      nextDone = true;
      return { status: 200 };
    });
    await runClockUntil(clock, () => nextDone, 25, 100);
    await expect(next).resolves.toEqual({ status: 200 });
  });

  it('cools the provider down when a request throws a 429 error', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    const error = httpStatusError('DeepSeek', 429);
    await expect(
      gate.withProviderGate('deepseek', async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(gate.snapshot('deepseek').cooldownUntil - clock.now()).toBe(2000);
  });

  it('honours an explicit retryAfterMs on the error', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    const error = new AppError('network', 'DeepSeek HTTP 429', {
      code: 'HTTP_429',
      details: { status: 429, retryAfterMs: 450 },
    });
    await expect(
      gate.withProviderGate('deepseek', async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(gate.snapshot('deepseek').cooldownUntil - clock.now()).toBe(450);
  });

  it('parses Retry-After seconds, HTTP dates and garbage', () => {
    expect(parseRetryAfterMs('8')).toBe(8000);
    expect(parseRetryAfterMs('2.5')).toBe(2500);
    expect(parseRetryAfterMs('nonsense')).toBeNull();
    const now = Date.now();
    const parsed = parseRetryAfterMs(new Date(now + 10000).toUTCString(), now);
    expect(parsed).not.toBeNull();
    expect(parsed as number).toBeGreaterThanOrEqual(9000);
    expect(parsed as number).toBeLessThanOrEqual(10000);
    expect(parseRetryAfterMs(new Date(now - 5000).toUTCString(), now)).toBe(0);
  });

  it('reports health snapshots and resets state', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    await gate.withProviderGate('google', async () => ({
      status: 429,
      headers: { 'retry-after': '2' },
    }));
    const health = gate.listHealth(['google', 'microsoft'], clock.now());
    expect(health[0]).toMatchObject({
      provider: 'google',
      cooling: true,
      cooldownRemainingMs: 2000,
      inFlight: 0,
      waiting: 0,
    });
    expect(health[1]).toMatchObject({ provider: 'microsoft', cooling: false });
    gate.reset();
    expect(gate.isCoolingDown('google')).toBe(false);
    expect(gate.cooldownRemainingMs('google')).toBe(0);
  });

  it('can be disabled and falls back to google2 config for unknown providers', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock, enabled: false });
    let calls = 0;
    await gate.withProviderGate('google', async () => {
      calls += 1;
      return { status: 429 };
    });
    expect(calls).toBe(1);
    expect(gate.isCoolingDown('google')).toBe(false);
    expect(providerGateConfig('google').maxInFlight).toBe(2);
    expect(providerGateConfig('system').cooldownMs).toBe(0);
  });

  it('waits for the cooldown timer before granting a queued slot', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    await gate.withProviderGate('microsoft', async () => ({
      status: 429,
      headers: { 'retry-after': '1' },
    }));
    let started = false;
    const pending = gate.withProviderGate('microsoft', async () => {
      started = true;
      return { status: 200 };
    });
    await advanceClock(clock, 500);
    expect(started).toBe(false);
    await runClockUntil(clock, () => started, 25, 100);
    await pending;
    expect(started).toBe(true);
  });

  it('does not hang when a slot is released while another waiter is queued', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    let active = 0;
    let done = 0;
    const tasks = Array.from({ length: 3 }, () =>
      gate.withProviderGate('system', async () => {
        active += 1;
        await new Promise<void>((resolve) => clock.setTimeout(resolve, 10));
        active -= 1;
        done += 1;
        return { status: 200 };
      }),
    );
    await runClockUntil(clock, () => done === 3, 5, 200);
    await Promise.all(tasks);
    expect(active).toBe(0);
    expect(done).toBe(3);
  });

  it('keeps the gate usable after a real-clock race', async () => {
    const gate = createProviderGate();
    const result = await Promise.race([
      gate.withProviderGate('system', async () => ({ status: 200 })),
      sleep(500).then(() => 'timeout'),
    ]);
    expect(result).toEqual({ status: 200 });
  });

  it('rejects a queued waiter when its signal aborts without occupying a slot', async () => {
    const clock = createManualClock(1000);
    const gate = createProviderGate({ clock });
    const held: Array<() => void> = [];
    const holders = [
      gate.withProviderGate(
        'system',
        () =>
          new Promise<void>((resolve) => {
            held.push(resolve);
          }),
      ),
      gate.withProviderGate(
        'system',
        () =>
          new Promise<void>((resolve) => {
            held.push(resolve);
          }),
      ),
    ];
    await flushMicrotasks();
    expect(gate.snapshot('system').inFlight).toBe(2);

    const controller = new AbortController();
    const third = gate.withProviderGate(
      'system',
      async () => ({ status: 200 }),
      controller.signal,
    );
    await flushMicrotasks();
    expect(gate.snapshot('system').waiting).toBe(1);

    controller.abort();
    await expect(third).rejects.toMatchObject({
      kind: 'cancelled',
      code: 'GATE_CANCELLED',
    });
    expect(gate.snapshot('system').waiting).toBe(0);

    held.forEach((release) => release());
    await Promise.all(holders);

    // The gate still hands out a slot after the aborted waiter was removed.
    const next = await gate.withProviderGate('system', async () => ({ status: 200 }));
    expect(next).toEqual({ status: 200 });
  });

  it('rejects an already-aborted signal immediately without running the callback', async () => {
    const gate = createProviderGate();
    const controller = new AbortController();
    controller.abort();
    let called = 0;
    await expect(
      gate.withProviderGate(
        'system',
        async () => {
          called += 1;
          return { status: 200 };
        },
        controller.signal,
      ),
    ).rejects.toMatchObject({ kind: 'cancelled', code: 'GATE_CANCELLED' });
    expect(called).toBe(0);
  });
});
