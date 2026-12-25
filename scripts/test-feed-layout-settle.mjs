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

// 档位必须落在动效身份的预算内：主体动效 200ms，总时长低于 500ms。
assert.equal(LAYOUT_SETTLE.card.duration, 200);
assert.equal(LAYOUT_SETTLE.card.stagger, 24);
assert.equal(LAYOUT_SETTLE.card.rise, 12);
assert.ok(LAYOUT_SETTLE.card.scaleFrom > 0.9 && LAYOUT_SETTLE.card.scaleFrom < 1);
assert.ok(layoutSettleTotalDuration() < 500);

// 错峰：前 4 行依次 +24ms，之后封顶，避免行数多时尾巴拖长。
assert.equal(settleDelayForRow(0), 0);
assert.equal(settleDelayForRow(1), 24);
assert.equal(settleDelayForRow(2), 48);
assert.equal(settleDelayForRow(3), 72);
assert.equal(settleDelayForRow(4), 96);
assert.equal(settleDelayForRow(9), 96);
assert.equal(settleDelayForRow(200), 96);
assert.equal(settleDelayForRow(-3), 0);
assert.equal(settleDelayForRow(Number.NaN), 0);
assert.equal(settleDelayForRow(2.7), 48);

// 时间窗：没切过布局、切换太久以前、时钟倒退都不播落位；
// 切换后 window 内挂载的行才播。
assert.equal(shouldSettleOnMount(0, 1_000), false);
assert.equal(shouldSettleOnMount(Number.NaN, 1_000), false);
assert.equal(shouldSettleOnMount(-1, 1_000), false);
assert.equal(shouldSettleOnMount(1_000, 1_000), true);
assert.equal(shouldSettleOnMount(1_000, 1_000 + LAYOUT_SETTLE.window), true);
assert.equal(shouldSettleOnMount(1_000, 1_000 + LAYOUT_SETTLE.window + 1), false);
assert.equal(shouldSettleOnMount(1_000, 999), false);

// 压暗只负责盖住重排的那一帧：进快出稍慢，最暗不超过半透明。
assert.ok(LAYOUT_SETTLE.scrim.fadeIn <= 80);
assert.ok(LAYOUT_SETTLE.scrim.fadeOut > LAYOUT_SETTLE.scrim.fadeIn);
assert.ok(LAYOUT_SETTLE.scrim.peak > 0 && LAYOUT_SETTLE.scrim.peak <= 0.55);

console.log('test-feed-layout-settle: ok');