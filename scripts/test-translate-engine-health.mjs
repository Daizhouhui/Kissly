import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { planProviderAttempts } = await import(
  '../src/core/translate/engineHealth.ts'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('OPT-A2: 全部候选冷却时等待最早恢复的引擎', () => {
  const plan = planProviderAttempts(['microsoft', 'google', 'deepseek'], {
    isCooling: () => true,
    cooldownRemainingMs: (p) => (p === 'microsoft' ? 5000 : p === 'google' ? 1800 : 900),
  });
  assert.equal(plan.waitMs, 900);
  assert.deepEqual(
    plan.attempts.map((a) => [a.provider, a.cooling, a.cooldownRemainingMs]),
    [
      ['microsoft', true, 5000],
      ['google', true, 1800],
      ['deepseek', true, 900],
    ]
  );
});

check('OPT-A2: 存在未冷却候选时不等待，并标记冷却候选以便跳过', () => {
  const plan = planProviderAttempts(['microsoft', 'google', 'deepseek'], {
    isCooling: (p) => p !== 'google',
    cooldownRemainingMs: (p) => (p === 'microsoft' ? 5000 : p === 'deepseek' ? 900 : 0),
  });
  assert.equal(plan.waitMs, 0);
  assert.deepEqual(
    plan.attempts.map((a) => [a.provider, a.cooling]),
    [
      ['microsoft', true],
      ['google', false],
      ['deepseek', true],
    ]
  );
});

check('OPT-A2: 空候选列表与负数/NaN 剩余时间边界安全', () => {
  assert.deepEqual(planProviderAttempts([]), { attempts: [], waitMs: 0 });
  const plan = planProviderAttempts(['openai', 'system'], {
    isCooling: () => true,
    cooldownRemainingMs: (p) => (p === 'openai' ? -100 : 0),
  });
  assert.equal(plan.waitMs, 0);
  assert.equal(plan.attempts[0].cooldownRemainingMs, 0);
});

check('OPT-A2: translateTexts 改用 planProviderAttempts，旧的 mini 冷却调度已移除', () => {
  const index = readFileSync(
    new URL('../src/core/translate/index.ts', import.meta.url),
    'utf8'
  );
  assert.ok(index.includes("from './engineHealth'"));
  assert.ok(index.includes('const plan = planProviderAttempts(tryList)'));
  assert.ok(index.includes('for (const { provider } of plan.attempts)'));
  assert.ok(!index.includes('tryList.every((provider) => isProviderCoolingDown(provider))'));
  // 逐引擎动态冷却跳过仍保留
  assert.ok(index.includes('if (isProviderCoolingDown(provider))'));
});

console.log(`translate-engine-health: ${count} checks passed`);