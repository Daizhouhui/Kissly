import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * 性能卫生断言（2026-12-26 会话遗留）：
 * 1. 登录探针只注入一次检查脚本——之前 injectedJavaScript 与 onLoadEnd 各注入一遍，
 *    每个探针页面会白跑两份定时检测。
 * 2. 翻译设置页的 1s 刷新只在有引擎冷却时挂载——无条件每秒整页重渲染会打断输入框。
 */

const loginProbe = readFileSync(
  new URL('../src/ui/youtube-login-probe.tsx', import.meta.url),
  'utf8'
);
const translationSettings = readFileSync(
  new URL('../app/settings/translation.tsx', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('登录探针：LOGIN_CHECK_SCRIPT 只在 injectedJavaScript 注入一次', () => {
  const propUses = loginProbe.match(/injectedJavaScript=\{LOGIN_CHECK_SCRIPT\}/g) || [];
  assert.equal(propUses.length, 1, '应保留且仅保留 injectedJavaScript 一处注入');
  assert.ok(
    !loginProbe.includes('injectJavaScript(LOGIN_CHECK_SCRIPT)'),
    '不得再通过 injectJavaScript 重复注入同一脚本'
  );
  assert.ok(
    !/onLoadEnd=\{[\s\S]{0,120}?injectJavaScript/.test(loginProbe),
    'onLoadEnd 中不应再注入检查脚本'
  );
  assert.ok(!loginProbe.includes('webRef'), '移除专为重复注入保留的 webRef');
});

check('翻译设置页：每秒刷新仅在引擎冷却时挂载', () => {
  assert.ok(
    /const anyCooling = healthList\.some\(\(item\) => item\.cooling\);/.test(translationSettings),
    '应由 listProviderHealth 结果推导 anyCooling'
  );
  assert.ok(
    /if \(!anyCooling\) return;/.test(translationSettings),
    '没有引擎冷却时不应挂 1s 定时器'
  );
  assert.ok(
    /\}, \[anyCooling\]\);/.test(translationSettings),
    '冷却定时器的 effect 依赖必须是 anyCooling，冷却结束即卸载'
  );
  assert.ok(
    !/setInterval\([\s\S]{0,120}?1000[\s\S]{0,240}?\}, \[\]\);/.test(translationSettings),
    '不得恢复无条件的 1s 整页重渲染'
  );
});

console.log(`perf-hygiene: ${count} checks passed`);