import * as Haptics from 'expo-haptics';

/**
 * 长按识别成功的轻触觉反馈。expo-haptics 在不可用设备/系统限制/抛错时静默降级，
 * 不阻断后续面板弹出流程。
 */
export function selectionHaptic(): void {
  try {
    Haptics.selectionAsync().catch(() => {
      // 异步触觉反馈失败（平台限制/设备不支持），静默降级。
    });
  } catch {
    // 同步抛错（模块未安装/平台限制），静默降级。
  }
}
