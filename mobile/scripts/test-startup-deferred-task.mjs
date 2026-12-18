import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { scheduleDeferredStartupTask } = await import('../src/core/startupTasks.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

function createScheduler() {
  let nextHandle = 1;
  const timers = new Map();
  const interactions = [];
  let cleared = 0;
  return {
    scheduler: {
      setTimeout: (callback, delay) => {
        const handle = nextHandle++;
        timers.set(handle, { callback, delay });
        return handle;
      },
      clearTimeout: (handle) => {
        if (timers.delete(handle)) cleared += 1;
      },
      runWhenIdle: (callback) => {
        interactions.push(callback);
      },
    },
    timers,
    interactions,
    get cleared() {
      return cleared;
    },
    fireAllTimers() {
      const pending = [...timers.entries()];
      timers.clear();
      pending.forEach(([, timer]) => timer.callback());
    },
    flushInteractions() {
      const pending = interactions.splice(0, interactions.length);
      pending.forEach((callback) => callback());
    },
  };
}

check('OPT-O4: 延迟 2.5s 后还要等交互空闲才执行一次', () => {
  const fake = createScheduler();
  let runs = 0;
  scheduleDeferredStartupTask(2500, () => {
    runs += 1;
  }, fake.scheduler);
  assert.equal(fake.timers.size, 1);
  assert.equal([...fake.timers.values()][0].delay, 2500);
  assert.equal(runs, 0, '延时未到不执行');
  fake.fireAllTimers();
  assert.equal(fake.interactions.length, 1, '到点后排队等交互空闲');
  assert.equal(runs, 0);
  fake.flushInteractions();
  assert.equal(runs, 1);
  // 交互队列若再次触发同一回调也不会重复执行
  fake.interactions[0]?.();
  assert.equal(runs, 1);
});

check('OPT-O4: 取消后不再排队或执行任务', () => {
  const fake = createScheduler();
  let runs = 0;
  const cancel = scheduleDeferredStartupTask(2500, () => {
    runs += 1;
  }, fake.scheduler);
  cancel();
  assert.equal(fake.cleared, 1);
  assert.equal(fake.timers.size, 0);
  fake.fireAllTimers();
  assert.equal(fake.interactions.length, 0);
  assert.equal(runs, 0);

  // 到点已排队但尚未空闲时取消：交互回调仍可能被调用，但任务不执行
  const fake2 = createScheduler();
  let runs2 = 0;
  const cancel2 = scheduleDeferredStartupTask(100, () => {
    runs2 += 1;
  }, fake2.scheduler);
  fake2.fireAllTimers();
  assert.equal(fake2.interactions.length, 1);
  cancel2();
  fake2.flushInteractions();
  assert.equal(runs2, 0);
});

check('OPT-O4: 负数或非法延时不早于下一轮事件循环（钳制为 0）', () => {
  const fake = createScheduler();
  let runs = 0;
  scheduleDeferredStartupTask(-50, () => {
    runs += 1;
  }, fake.scheduler);
  assert.equal([...fake.timers.values()][0].delay, 0);
  fake.fireAllTimers();
  fake.flushInteractions();
  assert.equal(runs, 1);
  const fake2 = createScheduler();
  scheduleDeferredStartupTask(Number.NaN, () => {}, fake2.scheduler);
  assert.equal([...fake2.timers.values()][0].delay, 0);
});

check('OPT-O4: _layout 冷启动改用延迟+交互空闲调度，不再直接立即 prune', () => {
  const layout = readFileSync(
    new URL('../app/_layout.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(layout.includes('scheduleDeferredStartupTask('), '应使用延迟调度器');
  assert.ok(/scheduleDeferredStartupTask\(\s*2500,/.test(layout), '延迟 2500ms 再清理');
  assert.ok(layout.includes('requestIdleCallback'), '应使用 requestIdleCallback 等空闲时机');
  assert.ok(!layout.includes('InteractionManager'), 'RN 0.88 已移除 InteractionManager，不得引用');
  const effectStart = layout.indexOf('const day = 24 * 60 * 60 * 1000;');
  const effectEnd = layout.indexOf('maybeAutoSync()', effectStart);
  const block = layout.slice(effectStart, effectEnd);
  assert.ok(
    /scheduleDeferredStartupTask\([\s\S]*pruneExpiredCaches\(/.test(block),
    'pruneExpiredCaches 必须在延迟调度回调内'
  );
  assert.ok(!/\n {4}pruneExpiredCaches\(/.test(block), '不能在启动 effect 中直接调用 pruneExpiredCaches');
});

console.log(`startup-deferred-task: ${count} checks passed`);