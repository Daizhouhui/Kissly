import type { Settings } from './types';

/**
 * 1.4.0 是当前仓库的第一版，设置数据迁移基线为 1。
 * 后续版本若修改默认值或字段含义：
 * 1. 递增 DESIGN_VERSION（2、3…）；
 * 2. 在 migrateSettingsForDesign 内追加 `if (previousDesign < N) { ... }` 分支，
 *    只迁移仍停留在旧默认值的安装，保留用户显式选择；
 * 3. 保持纯函数与幂等，并同步更新 scripts/test-settings-migration.mjs。
 */
export const DESIGN_VERSION = 2;

export function migrateSettingsForDesign(
  previousDesign: number,
  settings: Settings
): Settings {
  const next = { ...settings };

  if (previousDesign < 2) {
    // v2：1.4.3/1.4.4 期间 iOS 液态玻璃底栏切 Tab 必闪退，用户为规避而关掉
    // 「液态玻璃底栏」属于被迫操作，不是真实偏好。修复（禁用 fade 转场）后
    // 统一恢复一次；恢复之后用户仍可在外观页自行关闭，不会再次被覆盖。
    next.tabBarLiquidGlass = true;
  }

  return { ...next, designVersion: DESIGN_VERSION };
}