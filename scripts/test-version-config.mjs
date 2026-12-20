import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseReleaseVersion } from './release-preview.mjs';

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
const appJson = JSON.parse(
  readFileSync(new URL('../app.json', import.meta.url), 'utf8')
);
const appConfig = readFileSync(
  new URL('../app.config.ts', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('package.json version 符合版本命名规范', () => {
  const parsed = parseReleaseVersion(pkg.version);
  assert.ok(
    parsed,
    'version 必须是正式版 x.y.z 或预览版 x.y.z-preview.YYYYMMDD.N'
  );
  if (parsed.legacy) {
    assert.equal(
      pkg.version,
      '1.3.18-preview.2',
      '旧式 preview.N 仅允许 1.3.18-preview.2 作为历史例外'
    );
  }
});
check('app.json 不重复定义 version', () => {
  assert.equal('version' in appJson.expo, false, 'app.json must not duplicate the version');
});
check('app.config.ts 从 package.json 读取版本号', () => {
  assert.match(appConfig, /import pkg from '\.\/package\.json'/);
  assert.match(appConfig, /version:\s*pkg\.version/);
});
check('测试与 lint 脚本存在', () => {
  assert.equal(typeof pkg.scripts.test, 'string');
  assert.match(pkg.scripts.test, /run-tests\.mjs/);
  assert.equal(typeof pkg.scripts.lint, 'string');
});
check('release:preview 脚本存在', () => {
  assert.equal(typeof pkg.scripts['release:preview'], 'string');
  assert.match(pkg.scripts['release:preview'], /release-preview\.mjs/);
});

console.log(`version-config: ${count} checks passed`);