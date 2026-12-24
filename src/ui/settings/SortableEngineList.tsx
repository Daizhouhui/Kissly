import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { tr } from '../../core/i18n';
import type { ProviderId } from '../../core/types';
import {
  computeEngineDomSlots,
  shiftedDragSlot,
} from '../../core/translate/dragLayout';
import { triggerHaptic } from '../app-pressable';
import { useAppTheme } from '../theme';

export const ENGINE_ROW_HEIGHT = 56;
export const ENGINE_ROW_HEIGHT_EXPLAINER = 64;
export const ENGINE_HANDLE_WIDTH = 38;
const ENGINE_REST_DURATION = 170;

const DRAG_IDLE_OWNER = -1;
const ENGINE_DRAG_SPRING = {
  damping: 28,
  stiffness: 420,
  mass: 0.65,
};

const clampValue = (value: number, min: number, max: number) => {
  'worklet';
  return Math.max(min, Math.min(max, value));
};

const triggerReorderTick = () => {
  triggerHaptic('tiny');
};

type EngineListLayout = {
  owner: number;
  from: number;
  to: number;
  slots: number[];
  height: number;
};

type EngineDragShared = {
  layout: SharedValue<EngineListLayout>;
  deltaY: SharedValue<number>;
};

type DraggableListItem = { id: ProviderId };

/**
 * 拖动排序容器：固定 DOM 顺序，业务顺序/拖动状态统一放在一个 shared value 快照里。
 * 拖动与提交只发布新快照，避免 JS effect 与 UI 线程各自写行偏移导致残留错位。
 */
export function SortableEngineList<T extends DraggableListItem>({
  engines,
  rowHeight,
  onReorder,
  onDragActiveChange,
  renderItem,
}: {
  engines: T[];
  rowHeight: number;
  onReorder: (from: number, to: number) => void;
  onDragActiveChange: (dragging: boolean) => void;
  renderItem: (
    engine: T,
    options: { index: number; handle: ReactNode }
  ) => ReactNode;
}) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const restTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const onDragActiveChangeRef = useRef(onDragActiveChange);
  onDragActiveChangeRef.current = onDragActiveChange;

  // 行组件挂载后固定 DOM 顺序，拖动换位只用 translateY 表现，
  // 松手时不再让 React 重排子视图，避免整组引擎行同时闪一帧。
  const domOrderRef = useRef(engines);
  const signatureRef = useRef(engines.map((engine) => engine.id).sort().join('|'));
  const signature = engines.map((engine) => engine.id).sort().join('|');
  if (signature !== signatureRef.current) {
    signatureRef.current = signature;
    domOrderRef.current = engines;
  }
  const domEngines = domOrderRef.current;
  const slotById = useMemo(() => {
    const map = new Map<ProviderId, number>();
    engines.forEach((engine, index) => map.set(engine.id, index));
    return map;
  }, [engines]);
  const committedSlots = useMemo(
    () =>
      computeEngineDomSlots(
        domEngines.map((engine) => engine.id),
        engines.map((engine) => engine.id)
      ),
    [domEngines, engines]
  );
  const slotsSignature = committedSlots.join(',');

  const layout = useSharedValue<EngineListLayout>({
    owner: DRAG_IDLE_OWNER,
    from: -1,
    to: -1,
    slots: committedSlots,
    height: rowHeight,
  });
  const deltaY = useSharedValue(0);
  const drag = useMemo<EngineDragShared>(
    () => ({ layout, deltaY }),
    [layout, deltaY]
  );

  const clearRestTimer = useCallback(() => {
    if (restTimerRef.current) {
      clearTimeout(restTimerRef.current);
      restTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearRestTimer, [clearRestTimer]);

  // 提交新顺序（或取消拖动）后，用一个原子快照同时归位拖动态并发布新槽位，
  // UI 线程据此把每一行的偏移直接对齐到新槽位，不会再留下旧偏移。
  useLayoutEffect(() => {
    if (draggingIndex !== null) return;
    layout.value = {
      owner: DRAG_IDLE_OWNER,
      from: -1,
      to: -1,
      slots: committedSlots,
      height: rowHeight,
    };
    deltaY.value = 0;
  }, [draggingIndex, slotsSignature, rowHeight, layout, deltaY]);

  const startDrag = useCallback((index: number) => {
    clearRestTimer();
    setDraggingIndex(index);
    onDragActiveChangeRef.current(true);
  }, [clearRestTimer]);

  const finishDrag = useCallback((startIndex: number, targetIndex: number) => {
    setDraggingIndex(null);
    onDragActiveChangeRef.current(false);
    if (
      startIndex < 0 ||
      targetIndex < 0 ||
      startIndex === targetIndex
    ) {
      return;
    }
    onReorderRef.current(startIndex, targetIndex);
  }, []);

  // 松手后先把被拖行用 withTiming 落回目标槽位，等它停稳再提交新顺序，
  // 避免「松手瞬间归位 + 数据重排」叠加成闪一下的跳帧。
  const settleDrag = useCallback((startIndex: number, targetIndex: number) => {
    clearRestTimer();
    restTimerRef.current = setTimeout(() => {
      restTimerRef.current = null;
      finishDrag(startIndex, targetIndex);
    }, ENGINE_REST_DURATION);
  }, [clearRestTimer, finishDrag]);

  return (
    <View>
      {domEngines.map((engine, domIndex) => (
        <SortableEngineRow
          key={engine.id}
          domIndex={domIndex}
          slot={slotById.get(engine.id) ?? domIndex}
          rowHeight={rowHeight}
          drag={drag}
          onDragStart={startDrag}
          onDragEnd={settleDrag}
        >
          {(handle) =>
            renderItem(engine, {
              index: slotById.get(engine.id) ?? domIndex,
              handle,
            })
          }
        </SortableEngineRow>
      ))}
    </View>
  );
}

function SortableEngineRow({
  domIndex,
  slot,
  rowHeight,
  drag,
  onDragStart,
  onDragEnd,
  children,
}: {
  domIndex: number;
  slot: number;
  rowHeight: number;
  drag: EngineDragShared;
  onDragStart: (index: number) => void;
  onDragEnd: (from: number, to: number) => void;
  children: (handle: ReactNode) => ReactNode;
}) {
  const theme = useAppTheme();
  const { layout, deltaY } = drag;
  // slot / rowHeight 只作为首次挂载时的初始偏移；之后位置由 layout 快照驱动。
  const offsetY = useSharedValue((slot - domIndex) * rowHeight);
  const startY = useSharedValue(0);

  // 被拖行每帧直接由 deltaY 驱动；其余行只监听 layout 快照变化，
  // 目标槽位改变时启动一次弹簧，不会因手指每帧移动而反复重启动画。
  useAnimatedReaction(
    () => {
      const state = layout.value;
      return state.owner === domIndex && state.from >= 0
        ? deltaY.value
        : null;
    },
    (delta) => {
      if (delta === null) return;
      const state = layout.value;
      if (state.owner !== domIndex || state.from < 0) return;
      offsetY.value = (state.from - domIndex) * state.height + delta;
    }
  );

  useAnimatedReaction(
    () => layout.value,
    (state) => {
      const height = state.height;
      const slot = state.slots[domIndex] ?? domIndex;
      if (state.owner === DRAG_IDLE_OWNER || state.from < 0) {
        const target = (slot - domIndex) * height;
        if (offsetY.value !== target) offsetY.value = target;
        return;
      }
      if (state.owner === domIndex) return;
      const slotNow = shiftedDragSlot(slot, state.from, state.to);
      const target = (slotNow - domIndex) * height;
      if (offsetY.value === target) return;
      offsetY.value = withSpring(target, ENGINE_DRAG_SPRING);
    }
  );

  const rowStyle = useAnimatedStyle(() => {
    const state = layout.value;
    const dragging = state.owner === domIndex && state.from >= 0;
    if (dragging) {
      return {
        transform: [{ translateY: offsetY.value }, { scale: 1.015 }],
        zIndex: 20,
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 5 },
      };
    }
    return {
      transform: [{ translateY: offsetY.value }],
      zIndex: 0,
      elevation: 0,
    };
  });

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .maxPointers(1)
        .shouldCancelWhenOutside(false)
        .onBegin((event) => {
          const state = layout.value;
          if (state.owner !== DRAG_IDLE_OWNER || state.from >= 0) return;
          const slot = state.slots[domIndex];
          if (slot === undefined || slot < 0) return;
          startY.value = event.absoluteY;
          deltaY.value = 0;
          layout.value = {
            ...state,
            owner: domIndex,
            from: slot,
            to: slot,
          };
          scheduleOnRN(triggerReorderTick);
          scheduleOnRN(onDragStart, slot);
        })
        .onUpdate((event) => {
          const state = layout.value;
          if (state.owner !== domIndex || state.from < 0) return;
          const from = state.from;
          const count = state.slots.length;
          const height = state.height;
          const min = -from * height;
          const max = (count - 1 - from) * height;
          const delta = clampValue(
            event.absoluteY - startY.value,
            min,
            max
          );
          deltaY.value = delta;
          const target = clampValue(
            from + Math.round(delta / height),
            0,
            count - 1
          );
          if (target !== state.to) {
            layout.value = { ...state, to: target };
            scheduleOnRN(triggerReorderTick);
          }
        })
        .onFinalize((_event, success) => {
          const state = layout.value;
          if (state.owner !== domIndex || state.from < 0) return;
          const from = state.from;
          const height = state.height;
          if (!success) {
            layout.value = { ...state, to: from };
            deltaY.value = withTiming(0, {
              duration: 140,
              easing: Easing.out(Easing.cubic),
            });
            scheduleOnRN(onDragEnd, from, from);
            return;
          }
          const target = state.to;
          deltaY.value = withTiming((target - from) * height, {
            duration: 160,
            easing: Easing.out(Easing.cubic),
          });
          scheduleOnRN(onDragEnd, from, target);
        }),
    [deltaY, domIndex, layout, onDragEnd, onDragStart, startY]
  );

  return (
    <Animated.View style={[{ height: rowHeight }, rowStyle]}>
      {children(
        <GestureDetector gesture={gesture}>
          <View
            collapsable={false}
            accessible
            accessibilityLabel={tr('拖动排序手柄')}
            style={{
              width: ENGINE_HANDLE_WIDTH,
              height: rowHeight,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name="reorder-three-outline"
              size={22}
              color={theme.colors.textTertiary}
            />
          </View>
        </GestureDetector>
      )}
    </Animated.View>
  );
}