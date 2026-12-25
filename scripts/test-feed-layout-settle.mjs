import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));

function loadTs(file) {
  const absolute = resolve(file);
  const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: () => {
      throw new Error('Unexpected import');
    },
  });
  return module.exports;
}

const { LAYOUT_SETTLE, settleDelayForRow, shouldSettleOnMount, layoutSettleTotalDuration } = loadTs(
  resolve(scriptDir, '../src/ui/feed/layoutSettle.ts')
);

// 切换必须"点完就到"：总时长控制在 200ms 内，且没有任何遮罩层。
// 浅色主题下遮罩会整屏泛白，所以这条是硬约束，不是偏好。
assert.equal(LAYOUT_SETTLE.scrim, undefined);
assert.ok(layoutSettleTotalDuration() <= 200);

// 卡片收位：短、幅度小、不改变可见度（opacity 不在参数里）。
assert.equal(LAYOUT_SETTLE.card.duration, 140);
assert.equal(LAYOUT_SETTLE.card.stagger, 12);
assert.equal(LAYOUT_SETTLE.card.rise, 6);
assert.ok(LAYOUT_SETTLE.card.scaleFrom > 0.94 && LAYOUT_SETTLE.card.scaleFrom < 1);

// 错峰：前 2 行依次 +12ms，之后封顶，避免行数多时尾巴拖长。
assert.equal(settleDelayForRow(0), 0);
assert.equal(settleDelayForRow(1), 12);
assert.equal(settleDelayForRow(2), 24);
assert.equal(settleDelayForRow(4), 24);
assert.equal(settleDelayForRow(9), 24);
assert.equal(settleDelayForRow(-3), 0);
assert.equal(settleDelayForRow(Number.NaN), 0);
assert.equal(settleDelayForRow(1.7), 12);

// 时间窗：没切过布局、切换太久以前、时钟倒退都不播收位；
// 切换后 window 内挂载或重渲染的行才播。
assert.equal(shouldSettleOnMount(0, 1_000), false);
assert.equal(shouldSettleOnMount(Number.NaN, 1_000), false);
assert.equal(shouldSettleOnMount(-1, 1_000), false);
assert.equal(shouldSettleOnMount(1_000, 1_000), true);
assert.equal(shouldSettleOnMount(1_000, 1_000 + LAYOUT_SETTLE.window), true);
assert.equal(shouldSettleOnMount(1_000, 1_000 + LAYOUT_SETTLE.window + 1), false);
assert.equal(shouldSettleOnMount(1_000, 999), false);

console.log('test-feed-layout-settle: ok');