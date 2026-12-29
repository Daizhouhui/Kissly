import { AccessibilityInfo, findNodeHandle } from 'react-native';
import type { ComponentRef, ComponentType, RefObject } from 'react';

/**
 * 把读屏焦点落到指定受控组件上。ref.current 可以是 Pressable/View 等任意宿主实例，
 * findNodeHandle 只需要宿主句柄，类型上用 ComponentRef 兜底。
 */
export function focusView(ref: RefObject<unknown>): void {
  const node = ref.current;
  if (node == null) return;
  const handle = findNodeHandle(node as ComponentRef<ComponentType>);
  if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle);
}
