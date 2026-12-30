import * as Haptics from 'expo-haptics';

/**
 * 触觉反馈统一包装。expo-haptics 在不可用设备/系统限制/抛错时静默降级，
 * 不阻断后续流程；业务代码一律走本模块，不要直接 import expo-haptics。
 */
function runSafely(action: () => void): void {
  try {
    action();
  } catch {
    // 同步抛错（模块未安装/平台限制），静默降级。
  }
}

/** 步进/勾选等轻选择反馈。 */
export function selectionHaptic(): void {
  runSafely(() => {
    Haptics.selectionAsync().catch(() => {
      // 异步触觉反馈失败（平台限制/设备不支持），静默降级。
    });
  });
}

/** 吸附/落位/提交等冲击反馈；默认 Light，重物落地/破坏性操作传 Medium。 */
export function impactHaptic(
  style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light,
): void {
  runSafely(() => {
    Haptics.impactAsync(style).catch(() => {
      // 异步触觉反馈失败，静默降级。
    });
  });
}

/** 操作成功的通知反馈。 */
export function successHaptic(): void {
  runSafely(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
      // 异步触觉反馈失败，静默降级。
    });
  });
}

/** 操作失败的通知反馈。 */
export function errorHaptic(): void {
  runSafely(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {
      // 异步触觉反馈失败，静默降级。
    });
  });
}
