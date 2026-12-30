import { useMemo, useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';

import type { PlayerController } from '../state/controller';
import {
  LONG_PRESS_MS,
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
  const stateRef = useRef({
    startAt: 0,
    startX: 0,
    startY: 0,
    side: 'center' as GestureSide,
    movedDy: 0,
    holding: false,
    baseRate: 1,
    lastTapAt: 0,
    lastTapSide: 'center' as GestureSide,
    timer: null as ReturnType<typeof setTimeout> | null,
  });

  const responder = useMemo(() => {
    const clearHoldTimer = () => {
      const ref = stateRef.current;
      if (ref.timer) {
        clearTimeout(ref.timer);
        ref.timer = null;
      }
    };
    const endHold = () => {
      const ref = stateRef.current;
      if (!ref.holding) return;
      ref.holding = false;
      controller.act({ kind: 'rate', rate: rateHoldRestore(ref.baseRate) });
    };
    return {
      onStartShouldSetResponder: () => !sheetOpen,
      onMoveShouldSetResponder: () => !sheetOpen,
      onResponderTerminationRequest: () => false,
      onResponderGrant: (event: GestureResponderEvent) => {
        if (sheetOpen) return;
        const ref = stateRef.current;
        const state = controller.getState();
        ref.startAt = Date.now();
        ref.startX = event.nativeEvent.pageX;
        ref.startY = event.nativeEvent.pageY;
        ref.movedDy = 0;
        ref.holding = false;
        ref.side = sideFromX(event.nativeEvent.locationX, state.window.width);
        clearHoldTimer();
        if (!enabled || state.adPlaying || !state.playing) return;
        ref.timer = setTimeout(() => {
          ref.timer = null;
          const current = controller.getState();
          if (current.adPlaying || !current.playing) return;
          ref.holding = true;
          ref.baseRate = current.rate;
          controller.act({ kind: 'rate', rate: RATE_HOLD });
        }, LONG_PRESS_MS);
      },
      onResponderMove: (event: GestureResponderEvent) => {
        const ref = stateRef.current;
        ref.movedDy = event.nativeEvent.pageY - ref.startY;
        if (Math.abs(ref.movedDy) > 12) clearHoldTimer();
      },
      onResponderRelease: (event: GestureResponderEvent) => {
        const ref = stateRef.current;
        clearHoldTimer();
        if (sheetOpen) return;
        if (ref.holding) {
          endHold();
          return;
        }
        const state = controller.getState();
        const now = Date.now();
        const decision = decideGestures({
          gesturesEnabled: enabled,
          side: ref.side,
          lastTapAt: ref.lastTapAt,
          lastTapSide: ref.lastTapSide,
          now,
          movedDy: ref.movedDy,
          holdMs: now - ref.startAt,
          playing: state.playing,
          adPlaying: state.adPlaying,
          controlsOpen: selectAnySheetOpen(state) || state.controlsVisible,
          sheetOpen: selectAnySheetOpen(state),
        });
        if (decision === 'togglePlay') {
          controller.act({ kind: 'toggle' });
          return;
        }
        if (decision === 'toggleControls') {
          ref.lastTapAt = now;
          ref.lastTapSide = ref.side;
          controller.act({ kind: 'controlsActivity' });
          return;
        }
        if (decision === 'seekBackward10' || decision === 'seekForward10') {
          const buffer = controller.getBuffer().get();
          const current = controller.getClock().get();
          const delta = decision === 'seekForward10' ? SEEK_STEP_SEC : -SEEK_STEP_SEC;
          const target = clampSeekTarget(current + delta, buffer.duration);
          ref.lastTapAt = 0;
          if (target != null) controller.act({ kind: 'seekCommit', target });
          return;
        }
        if (decision === 'rateHoldEnd') endHold();
        void event;
      },
      onResponderTerminate: () => {
        clearHoldTimer();
        endHold();
      },
    };
  }, [controller, enabled, sheetOpen]);

  if (adPlaying) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.layer}
      {...responder}
      testID="gesture-layer"
    />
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
