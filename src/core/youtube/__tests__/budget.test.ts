import { createManualClock } from '../../foundation/clock';
import { RequestBudget, utf8ByteLength } from '../budget';

describe('RequestBudget', () => {
  it('limits concurrent grants and releases waiters in FIFO order', async () => {
    const clock = createManualClock(0);
    const budget = new RequestBudget({
      maxConcurrent: 1,
      maxRequestsPerWindow: 100,
      clock,
    });
    const order: string[] = [];
    const releaseA = await budget.acquire();
    const pendingB = budget.acquire().then((release) => {
      order.push('b');
      return release;
    });
    const pendingC = budget.acquire().then((release) => {
      order.push('c');
      return release;
    });
    expect(budget.snapshot().inFlight).toBe(1);
    expect(budget.snapshot().pending).toBe(2);
    releaseA();
    const releaseB = await pendingB;
    expect(order).toEqual(['b']);
    releaseB();
    const releaseC = await pendingC;
    expect(order).toEqual(['b', 'c']);
    releaseC();
    expect(budget.snapshot().inFlight).toBe(0);
  });

  it('blocks requests beyond the window rate until the clock advances', async () => {
    const clock = createManualClock(0);
    const budget = new RequestBudget({
      maxConcurrent: 10,
      maxRequestsPerWindow: 2,
      windowMs: 1000,
      clock,
    });
    const releaseA = await budget.acquire();
    const releaseB = await budget.acquire();
    releaseA();
    releaseB();
    let granted = false;
    const pending = budget.acquire().then((release) => {
      granted = true;
      return release;
    });
    await Promise.resolve();
    expect(granted).toBe(false);
    expect(budget.snapshot().pending).toBe(1);
    clock.advance(1000);
    const releaseC = await pending;
    expect(granted).toBe(true);
    releaseC();
    expect(budget.snapshot().totalRequests).toBe(3);
  });

  it('reports cancelled waiters when the abort signal fires', async () => {
    const clock = createManualClock(0);
    const budget = new RequestBudget({
      maxConcurrent: 1,
      maxRequestsPerWindow: 100,
      clock,
    });
    const release = await budget.acquire();
    const controller = new AbortController();
    const pending = budget.acquire(controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({
      kind: 'cancelled',
      code: 'aborted',
    });
    release();
    await expect(budget.acquire(controller.signal)).rejects.toMatchObject({
      kind: 'cancelled',
    });
  });

  it('tracks response bytes', () => {
    const budget = new RequestBudget();
    budget.recordBytes(120);
    budget.recordBytes(-5);
    expect(budget.snapshot().totalBytes).toBe(120);
  });
});

describe('utf8ByteLength', () => {
  it('counts ascii, two-byte, three-byte and astral characters', () => {
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('中')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
  });
});
