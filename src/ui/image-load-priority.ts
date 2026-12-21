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