import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requirePackage = createRequire(resolve(scriptDir, '../package.json'));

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
    console,
    require: requirePackage,
  });
  return module.exports;
}

const { avatarLoadDelayMs, avatarLoadPriority } = loadTs(
  resolve(scriptDir, '../src/ui/image-load-priority.ts')
);
const addSub = readFileSync(resolve(scriptDir, '../app/add-subscription.tsx'), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('顶部头像高优先级，中间普通，靠后的降低优先级', () => {
  assert.equal(avatarLoadPriority(0), 'high');
  assert.equal(avatarLoadPriority(3), 'high');
  assert.equal(avatarLoadPriority(4), 'normal');
  assert.equal(avatarLoadPriority(7), 'normal');
  assert.equal(avatarLoadPriority(8), 'low');
  assert.equal(avatarLoadPriority(100), 'low');
});

check('逐行加载延迟顶部为 0，按 100ms 递增并封顶 800ms', () => {
  assert.equal(avatarLoadDelayMs(0), 0);
  assert.equal(avatarLoadDelayMs(1), 100);
  assert.equal(avatarLoadDelayMs(3), 300);
  assert.equal(avatarLoadDelayMs(8), 800);
  assert.equal(avatarLoadDelayMs(100), 800);
  assert.equal(avatarLoadDelayMs(-1), 0);
});

check('添加订阅页按列表索引传入头像优先级与逐行延迟', () => {
  assert.ok(addSub.includes("from '../src/ui/image-load-priority'"));
  assert.ok(addSub.includes('priority={avatarLoadPriority(index)}'));
  assert.ok(addSub.includes('index={index}'));
  assert.ok(addSub.includes('avatarLoadDelayMs(index)'));
  assert.ok(addSub.includes('priority={priority}'));
  assert.ok(addSub.includes('cachePolicy="memory-disk"'));
  assert.ok(addSub.includes('if (!loadStarted)'));
});

console.log(`avatar-load-priority: ${count} checks passed`);