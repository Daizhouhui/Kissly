import assert from 'node:assert/strict';

import { DEFAULT_SETTINGS } from '../src/core/defaults.ts';
import { DESIGN_VERSION, migrateSettingsForDesign } from '../src/core/settingsMigration.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

function settings(patch = {}) {
  return { ...structuredClone(DEFAULT_SETTINGS), ...patch };
}

check('迁移基线已升到 2，默认值同步', () => {
  assert.equal(DESIGN_VERSION, 2);
  assert.equal(DEFAULT_SETTINGS.designVersion, 2);
  assert.equal(settings().themeAccent, 'blue');
  assert.equal(settings().discoverLayout, 'list');
  assert.equal(settings().subtitle.originalWeight, 'medium');
  assert.equal(settings().tabBarLiquidGlass, true);
});

check('v2 只把被迫关闭的玻璃底栏恢复一次，其他选择原样保留', () => {
  const input = settings({
    tabBarLiquidGlass: false,
    discoverLayout: 'grid',
    themeAccent: 'violet',
  });
  const migrated = migrateSettingsForDesign(1, input);
  assert.equal(migrated.tabBarLiquidGlass, true);
  assert.equal(migrated.discoverLayout, 'grid');
  assert.equal(migrated.themeAccent, 'violet');
  assert.equal(migrated.designVersion, DESIGN_VERSION);

  // 已经是 v2 的安装，用户自己关掉就不再被覆盖
  const userChoice = settings({ tabBarLiquidGlass: false, designVersion: 2 });
  assert.equal(
    migrateSettingsForDesign(2, userChoice).tabBarLiquidGlass,
    false
  );
});

check('基线迁移只写入 designVersion，不覆盖任何现有选择', () => {
  const input = settings({
    discoverLayout: 'grid',
    titleTranslationMode: 'bilingual',
    themeAccent: 'violet',
  });
  input.subtitle = {
    ...input.subtitle,
    autoNext: true,
    originalWeight: 'heavy',
  };
  const migrated = migrateSettingsForDesign(0, input);
  assert.equal(migrated.designVersion, DESIGN_VERSION);
  assert.equal(migrated.discoverLayout, 'grid');
  assert.equal(migrated.titleTranslationMode, 'bilingual');
  assert.equal(migrated.themeAccent, 'violet');
  assert.equal(migrated.subtitle.autoNext, true);
  assert.equal(migrated.subtitle.originalWeight, 'heavy');
});

check('迁移为纯函数且幂等', () => {
  const input = settings({ discoverLayout: 'grid', designVersion: 1 });
  const once = migrateSettingsForDesign(1, input);
  assert.equal(input.discoverLayout, 'grid', '不修改传入对象');
  assert.equal(input.designVersion, 1, '不修改传入对象');
  assert.equal(once.designVersion, DESIGN_VERSION);
  const twice = migrateSettingsForDesign(1, once);
  assert.deepEqual(twice, once);
});

console.log(`settings-migration: ${count} checks passed`);