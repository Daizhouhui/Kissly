import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** 系统值尚未解析（null）时，保守按减弱动效处理，避免首帧漏抑制入场动效。 */
export function isReducedMotionActive(reduced: boolean | null): boolean {
  return reduced !== false;
}

export function useReducedMotion(): boolean {
  // 初值为 null：系统值异步落地前走保守分支。
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduced(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return isReducedMotionActive(reduced);
}
