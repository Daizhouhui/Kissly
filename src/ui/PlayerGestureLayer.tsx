import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppStore } from '@/src/core/store';
import { decidePlayerTap } from './playerTapDecision';

type PlayerGestureLayerProps = {
  width: number;
  height: number;
  tappable: boolean;
  /**
   * 「手势层自身的其它前提」（是否可点、是否广告中等），**不含**设置里的
   * 「播放手势」开关——那个由本组件自己订阅（S3：页面体不再为它重渲染）。
   */
  gestureAllowed?: boolean;
  playing: boolean;
  onTap: (event: any, width: number, height: number) => void;
  onSeek: (side: 'left' | 'right') => void;
  onRateHoldStart: () => void;
  onRateHoldEnd: () => void;
  style?: any;
};

/**
 * 播放器手势层：单击切换控制栏，双击左右侧 ±10s，长按 2× 倍速。
 * 竖屏挂在 VideoStage 内，横屏挂在全屏覆盖层内，保证双方向行为一致。
 */
export function PlayerGestureLayer({
  width,
  height,
  tappable,
  gestureAllowed = true,
  playing,
  onTap,
  onSeek,
  onRateHoldStart,
  onRateHoldEnd,
  style,
}: PlayerGestureLayerProps) {
  // 「播放手势」开关：下沉到手势层自己订阅，页面体不必为它整棵重提交。
  const gesturesOn = useAppStore(
    (state) => state.settings.playerGestures !== false
  );
  const gestureEnabled = gestureAllowed && gesturesOn;
  const longTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longActiveRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0 });
  const lastTapRef = useRef<{ at: number; side: 'left' | 'right' | 'center' }>({
    at: 0,
    side: 'center',
  });
  const holdEndRef = useRef(onRateHoldEnd);
  holdEndRef.current = onRateHoldEnd;

  const clearLong = () => {
    if (longTimerRef.current) {
      clearTimeout(longTimerRef.current);
      longTimerRef.current = null;
    }
  };
  const clearTap = () => {
    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
  };
  useEffect(() => {
    return () => {
      if (longTimerRef.current) clearTimeout(longTimerRef.current);
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      if (longActiveRef.current) {
        longActiveRef.current = false;
        holdEndRef.current();
      }
    };
  }, []);

  if (!tappable) return null;

  const handleGrant = (event: any) => {
    const { locationX, locationY } = event.nativeEvent;
    startRef.current = {
      x: Number(locationX ?? 0),
      y: Number(locationY ?? 0),
    };
    longActiveRef.current = false;
    if (!gestureEnabled || !playing) return;
    clearLong();
    longTimerRef.current = setTimeout(() => {
      longTimerRef.current = null;
      if (longActiveRef.current) return;
      longActiveRef.current = true;
      onRateHoldStart();
    }, 460);
  };

  const handleMove = (event: any) => {
    const { locationX, locationY } = event.nativeEvent;
    const dx = Math.abs(Number(locationX ?? 0) - startRef.current.x);
    const dy = Math.abs(Number(locationY ?? 0) - startRef.current.y);
    if (dx > 12 || dy > 12) clearLong();
  };

  const handleEnd = (event: any) => {
    clearLong();
    // 先清理上一次侧区单击留下的延迟定时器，避免“侧区→中间”或第二次点击
    // 命中双击分支后旧定时器再补发一次 onTap。
    clearTap();
    if (longActiveRef.current) {
      longActiveRef.current = false;
      onRateHoldEnd();
      return;
    }
    const start = startRef.current;
    const endX = Number(event?.nativeEvent?.locationX ?? start.x);
    const side: 'left' | 'right' | 'center' =
      endX < width / 3 ? 'left' : endX > (width * 2) / 3 ? 'right' : 'center';
    const now = Date.now();
    const last = lastTapRef.current;
    const decision = decidePlayerTap({
      gestureEnabled,
      side,
      lastAt: last.at,
      lastSide: last.side,
      now,
    });
    if (decision === 'doubleSeek') {
      lastTapRef.current = { at: 0, side: 'center' };
      onSeek(side === 'right' ? 'right' : 'left');
      return;
    }
    lastTapRef.current = { at: now, side: side ?? 'center' };
    const tapEvent = {
      nativeEvent: { locationX: start.x, locationY: start.y },
    };
    if (decision === 'tapNow') {
      onTap(tapEvent, width, height);
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapTimerRef.current = null;
      onTap(tapEvent, width, height);
    }, 260);
  };

  const handleCancel = () => {
    clearLong();
    clearTap();
    if (longActiveRef.current) {
      longActiveRef.current = false;
      onRateHoldEnd();
    }
  };

  return (
    <View
      style={[StyleSheet.absoluteFill, style]}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleEnd}
      onResponderTerminate={handleCancel}
      onResponderTerminationRequest={() => false}
    />
  );
}