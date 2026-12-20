import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(scriptsDir)
  .filter((name) => /^test-.*\.mjs$/.test(name))
  .sort();

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, [join(scriptsDir, file)], {
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    failed += 1;
    console.error(`FAILED: ${file}`);
  }
}

console.log(`tests: ${files.length - failed}/${files.length} passed`);
if (failed > 0) process.exit(1);