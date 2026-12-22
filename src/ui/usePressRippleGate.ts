import { useCallback, useEffect, useRef } from 'react';
import type { GestureResponderEvent } from 'react-native';
import { exceedsRippleMoveSlop } from './rippleGeometry';

type PressRippleGateOptions = {
  /** 按下后等待多久再确认显示水波纹（毫秒） */
  delay: number;
  /** 触点位移超过多少 dp 就判定为滑动 */
  slop: number;
  /** 稳定按住达到 delay 且未滑动时回调，用于真正开始波纹动画 */
  onTrigger: (event: GestureResponderEvent) => void;
  /** 已经显示波纹后手指开始滑动时回调，用于立即收起波纹 */
  onMoveCancel?: () => void;
};

/**
 * 水波纹的按压判定器：
 * 按下先不画波纹，短暂观察是否发生滑动；只有稳定按住才触发，
 * 滑动或位移超过阈值时取消，避免滚动列表时误闪水波纹。
 */
export function usePressRippleGate(options: PressRippleGateOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const activeRef = useRef(false);
  const triggeredRef = useRef(false);
  const tokenRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      triggeredRef.current = false;
      tokenRef.current += 1;
      clearTimer();
    };
  }, [clearTimer]);

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      clearTimer();
      const token = tokenRef.current + 1;
      tokenRef.current = token;
      activeRef.current = true;
      triggeredRef.current = false;
      const native = event.nativeEvent;
      const pageX = Number(native.pageX);
      const pageY = Number(native.pageY);
      originRef.current =
        Number.isFinite(pageX) && Number.isFinite(pageY)
          ? { x: pageX, y: pageY }
          : null;
      try {
        (event as any).persist?.();
      } catch {}
      const delay = Math.max(0, optionsRef.current.delay);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (token !== tokenRef.current || !activeRef.current || triggeredRef.current) {
          return;
        }
        triggeredRef.current = true;
        optionsRef.current.onTrigger(event);
      }, delay);
    },
    [clearTimer]
  );

  const handlePressMove = useCallback(
    (event: GestureResponderEvent) => {
      if (!activeRef.current) return;
      const origin = originRef.current;
      if (!origin) return;
      const native = event.nativeEvent;
      const current = { x: Number(native.pageX), y: Number(native.pageY) };
      if (!exceedsRippleMoveSlop(origin, current, optionsRef.current.slop)) return;
      clearTimer();
      tokenRef.current += 1;
      activeRef.current = false;
      if (triggeredRef.current) {
        triggeredRef.current = false;
        optionsRef.current.onMoveCancel?.();
      }
    },
    [clearTimer]
  );

  const handlePressOut = useCallback(() => {
    clearTimer();
    tokenRef.current += 1;
    activeRef.current = false;
    triggeredRef.current = false;
  }, [clearTimer]);

  return {
    handlePressIn,
    handlePressMove,
    handlePressOut,
    isTriggered: () => triggeredRef.current,
  };
}