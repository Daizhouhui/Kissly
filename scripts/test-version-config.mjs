import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

assert.equal(pkg.version, '1.3.18-preview.2');
assert.equal('version' in appJson.expo, false, 'app.json must not duplicate the version');
assert.match(appConfig, /import pkg from '\.\/package\.json'/);
assert.match(appConfig, /version:\s*pkg\.version/);
assert.equal(typeof pkg.scripts.test, 'string');
assert.match(pkg.scripts.test, /run-tests\.mjs/);
assert.equal(typeof pkg.scripts.lint, 'string');

console.log('version-config: 7 assertions passed');