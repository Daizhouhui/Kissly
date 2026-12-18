import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const about = readFileSync(
  new URL('../app/settings/about.tsx', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('S-4/S-5: 关于页常驻说明安装权限用途与内置浏览器复用 YouTube 登录态', () => {
  assert.ok(
    about.includes('内置浏览器会复用你的 YouTube 登录态用于播放与字幕抓取'),
    'S-5 隐私说明缺失'
  );
  assert.ok(
    about.includes('Android 安装权限仅用于安装 Kissly 更新包'),
    'S-4 安装权限用途说明缺失'
  );
  // 这两句必须在 showExplainer 条件块之外，保证所有用户都能看到
  const tailStart = about.indexOf('查看最新构建');
  const tailEnd = about.indexOf('</ScrollView>', tailStart);
  assert.ok(tailStart > 0 && tailEnd > tailStart, '关于页底部文案应位于按钮之后');
  const tail = about.slice(tailStart, tailEnd);
  assert.ok(tail.includes('内置浏览器会复用你的 YouTube 登录态'));
  assert.ok(tail.includes('Android 安装权限仅用于安装 Kissly 更新包'));
  assert.ok(!/showExplainer\s*\?[\s\S]*$/.test(tail), '底部合规说明不应依赖 showExplainer');
});

console.log(`about-compliance-copy: ${count} checks passed`);