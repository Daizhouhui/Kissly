/**
 * iOS 26+ 悬浮液态玻璃底栏的纯策略判断。
 * 原生 UIGlassEffect 与系统版本/构建 SDK 相关，这里只负责收口调用条件。
 */
export function canUseLiquidGlassTabBar(
  platform: string,
  liquidGlassAvailable: boolean,
  glassEffectApiAvailable: boolean
): boolean {
  return (
    platform === 'ios' &&
    liquidGlassAvailable === true &&
    glassEffectApiAvailable === true
  );
}

export function isLiquidGlassTabBarEnabled(
  available: boolean,
  preference: boolean | undefined
): boolean {
  return available === true && preference !== false;
}