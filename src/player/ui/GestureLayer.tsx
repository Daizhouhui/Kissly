import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type {
  GestureStateChangeEvent,
  GestureUpdateEvent,
  LongPressGestureHandlerEventPayload,
  PanGestureHandlerEventPayload,
  TapGestureHandlerEventPayload,
} from 'react-native-gesture-handler';

import type { PlayerController } from '../state/controller';
import {
  LONG_PRESS_MS,
  MOVE_CANCEL_DP,
  RATE_HOLD,
  SEEK_STEP_SEC,
  clampSeekTarget,
  decideGestures,
  rateHoldRestore,
  sideFromX,
  type GestureSide,
} from '../state/gestures';
import { selectAnySheetOpen } from '../state/selectors';
import { usePlayerSelector } from './hooks';

export function GestureLayer(props: { controller: PlayerController; enabled: boolean }) {
  const { controller, enabled } = props;
  const adPlaying = usePlayerSelector(controller, (state) => state.adPlaying);
  const sheetOpen = usePlayerSelector(controller, selectAnySheetOpen);
  const ref = useRef({
    side: 'center' as GestureSide,
    holding: false,
    baseRate: 1,
    lastTapAt: 0,
    lastTapSide: 'center' as GestureSide,
    movedDy: 0,
  });

  const holdStart = (event: GestureStateChangeEvent<LongPressGestureHandlerEventPayload>) => {
    const state = controller.getState();
    if (!enabled || state.adPlaying || !state.playing) return;
    ref.current.side = sideFromX(event.x, state.window.width);
    ref.current.holding = true;
    ref.current.baseRate = state.rate;
    controller.act({ kind: 'rate', rate: RATE_HOLD });
  };

  const holdEnd = () => {
    if (!ref.current.holding) return;
    ref.current.holding = false;
    controller.act({ kind: 'rate', rate: rateHoldRestore(ref.current.baseRate) });
  };

  const decideTap = (event: GestureStateChangeEvent<TapGestureHandlerEventPayload>) => {
    const state = controller.getState();
    const now = Date.now();
    const side = sideFromX(event.x, state.window.width);
    const decision = decideGestures({
      gesturesEnabled: enabled,
      side,
      lastTapAt: ref.current.lastTapAt,
      lastTapSide: ref.current.lastTapSide,
      now,
      movedDy: ref.current.movedDy,
      holdMs: 0,
      playing: state.playing,
      adPlaying: state.adPlaying,
      controlsOpen: selectAnySheetOpen(state) || state.controlsVisible,
      sheetOpen: selectAnySheetOpen(state),
    });
    ref.current.movedDy = 0;
    if (decision === 'togglePlay') {
      controller.act({ kind: 'toggle' });
      return;
    }
    if (decision === 'toggleControls') {
      ref.current.lastTapAt = now;
      ref.current.lastTapSide = side;
      controller.act({ kind: 'controlsActivity' });
      return;
    }
    if (decision === 'seekBackward10' || decision === 'seekForward10') {
      const buffer = controller.getBuffer().get();
      const current = controller.getClock().get();
      const delta = decision === 'seekForward10' ? SEEK_STEP_SEC : -SEEK_STEP_SEC;
      const target = clampSeekTarget(current + delta, buffer.duration);
      ref.current.lastTapAt = 0;
      if (target != null) controller.act({ kind: 'seekCommit', target });
    }
  };

  // 回调内调 controller.act / ref / 选择触觉等 JS 函数，全部走 JS 线程，避免 Worklets 跨线程同步调用崩溃。
  const longPress = Gesture.LongPress()
    .minDuration(LONG_PRESS_MS)
    .maxDistance(MOVE_CANCEL_DP)
    .runOnJS(true)
    .onStart(holdStart)
    .onEnd(holdEnd);

  const tap = Gesture.Tap().enabled(!sheetOpen).runOnJS(true).onEnd(decideTap);

  const movePan = Gesture.Pan()
    .enabled(!sheetOpen)
    .runOnJS(true)
    .onUpdate((event: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
      ref.current.movedDy = event.translationY;
    });

  const composedGesture = Gesture.Simultaneous(movePan, Gesture.Exclusive(longPress, tap));

  if (adPlaying) return null;
  return (
    <GestureDetector gesture={composedGesture}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.layer}
        testID="gesture-layer"
      />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 5,
  },
});
