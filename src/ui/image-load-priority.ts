export type ImageLoadPriority = 'low' | 'normal' | 'high';

/**
 * 列表头像按屏幕位置分层：顶部优先，靠后的降低优先级，
 * 避免所有头像同时挂载后由网络队列导致顶部头像最后才完成。
 */
export function avatarLoadPriority(index: number): ImageLoadPriority {
  if (index < 4) return 'high';
  if (index < 8) return 'normal';
  return 'low';
}

/**
 * 原生列表批量挂载子视图时可能从后往前触发图片请求，
 * 单靠 priority 仍会出现同一优先级内底部先完成；用逐行轻量错峰让请求大致从上往下发起。
 */
export function avatarLoadDelayMs(index: number): number {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return Math.min(safeIndex, 8) * 20;
}