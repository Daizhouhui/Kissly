import type { Settings } from './types';

/**
 * 1.4.0 是当前仓库的第一版，设置数据迁移基线为 1。
 * 后续版本若修改默认值或字段含义：
 * 1. 递增 DESIGN_VERSION（2、3…）；
 * 2. 在 migrateSettingsForDesign 内追加 `if (previousDesign < N) { ... }` 分支，
 *    只迁移仍停留在旧默认值的安装，保留用户显式选择；
 * 3. 保持纯函数与幂等，并同步更新 scripts/test-settings-migration.mjs。
 */
export const DESIGN_VERSION = 1;

export function migrateSettingsForDesign(
  previousDesign: number,
  settings: Settings
): Settings {
  void previousDesign;
  return { ...settings, designVersion: DESIGN_VERSION };
}