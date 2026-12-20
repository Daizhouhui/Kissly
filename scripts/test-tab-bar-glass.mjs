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

const {
  canUseLiquidGlassTabBar,
  isLiquidGlassTabBarEnabled,
} = loadTs(resolve(scriptDir, '../src/core/tabBarGlass.ts'));

assert.equal(canUseLiquidGlassTabBar('ios', true, true), true);
assert.equal(canUseLiquidGlassTabBar('ios', false, true), false);
assert.equal(canUseLiquidGlassTabBar('ios', true, false), false);
assert.equal(canUseLiquidGlassTabBar('android', true, true), false);
assert.equal(canUseLiquidGlassTabBar('web', true, true), false);

assert.equal(isLiquidGlassTabBarEnabled(true, true), true);
assert.equal(isLiquidGlassTabBarEnabled(true, undefined), true);
assert.equal(isLiquidGlassTabBarEnabled(true, false), false);
assert.equal(isLiquidGlassTabBarEnabled(false, true), false);
assert.equal(isLiquidGlassTabBarEnabled(false, undefined), false);

console.log('tab-bar-glass: passed');