/**
 * 订阅列表的一行：左滑露出「置顶 / 删除」、管理态勾选、按住手柄拖动排序。
 *
 * 这一块原本整段写在 app/subscriptions.tsx 里（约 470 行），页面既管数据又管手势，
 * 改滑动阈值要在一千多行里翻。现在行只关心「怎么显示、怎么响应手势」，
 * 业务顺序、选中集合和删除/置顶动作都由页面通过 props 注入。
 *
 * 行高 ROW_HEIGHT 与 clamp / calculateDragTarget 也一并导出：页面计算列表偏移、
 * 自动滚动命中行时需要同一套常量与算法，不能再各自维护一份。
 */

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { tr } from '../../core/i18n';
import type { Subscription } from '../../core/types';
import { CONTINUOUS_CORNER, RADIUS } from '../../tokens';
import { AppPressable, triggerHaptic } from '../app-pressable';
import { useAppTheme } from '../theme';
import { upgradeYoutubeAvatarUrl } from '../youtube-avatar-url';

const Pressable = AppPressable;

export const ROW_HEIGHT = 74;
/** 左滑露出的两个按钮总宽度 */
const SWIPE_ACTION_WIDTH = 144;
const SWIPE_ACTION_BUTTON_WIDTH = 68;
/** 管理态勾选框占位宽度 */
const CHECKBOX_GAP = 38;

export const clamp = (v: number, min: number, max: number) => {
  'worklet';
  return Math.max(min, Math.min(max, v));
};
// 拖动换位时给一次轻点反馈，与系统整理列表的 tick 手感一致。
export const triggerReorderTick = () => {
  triggerHaptic('tiny');
};

export const calculateDragTarget = (
  pointerY: number,
  from: number,
  startPointerY: number,
  startScroll: number,
  scrollOffset: number,
  count: number
) => {
  'worklet';
  // 用拖动起点做相对计算，而不是 pointerY 的绝对屏幕坐标。
  // FlatList 在数据重排/重新挂载时可能把内容偏移悄悄归零，绝对算法会沿用
  // 旧的 scrollOffset，导致目标行算错。
  const delta = pointerY - startPointerY + (scrollOffset - startScroll);
  return clamp(from + Math.round(delta / ROW_HEIGHT), 0, count - 1);
};

export type DragSharedValues = {
  from: SharedValue<number>;
  to: SharedValue<number>;
  ghostY: SharedValue<number>;
  pointerY: SharedValue<number>;
  startPointerY: SharedValue<number>;
  startScroll: SharedValue<number>;
  count: SharedValue<number>;
  listTop: SharedValue<number>;
  listHeight: SharedValue<number>;
  listContentHeight: SharedValue<number>;
  scrollOffset: SharedValue<number>;
};

function CheckCircle({ checked }: { checked: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: RADIUS.pill,
        borderWidth: checked ? 0 : 1.5,
        borderColor: theme.colors.borderStrong,
        backgroundColor: checked ? theme.colors.primary : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <Ionicons name="checkmark" size={16} color={theme.colors.onPrimary} /> : null}
    </View>
  );
}

function subscriptionSubtitle(item: Subscription) {
  return item.handle?.trim() || tr("已订阅频道");
}

export function DragGhost({
  item,
  selected,
  ghostY,
}: {
  item: Subscription;
  selected: boolean;
  ghostY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const lift = useSharedValue(1);
  useEffect(() => {
    lift.value = withSpring(1.02, { damping: 18, stiffness: 260, mass: 0.6 });
  }, [lift]);
  const ghostStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: ghostY.value }, { scale: lift.value }],
  }));
  return (
    <Reanimated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 16,
          right: 16,
          height: ROW_HEIGHT,
          zIndex: 1000,
          elevation: 30,
        },
        ghostStyle,
      ]}
    >
      <View
        style={{
          height: ROW_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 14,
          borderRadius: RADIUS.card,
          ...CONTINUOUS_CORNER,
          backgroundColor: theme.colors.bgElevated,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          shadowColor: '#000',
          shadowOpacity: 0.26,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 8 },
          elevation: 30,
        }}
      >
        <View style={{ marginLeft: CHECKBOX_GAP }}>
          {upgradeYoutubeAvatarUrl(item.avatar) ? (
            <Image
              source={{ uri: upgradeYoutubeAvatarUrl(item.avatar) }}
              style={{ width: 54, height: 54, borderRadius: RADIUS.pill } as any}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: theme.colors.primarySoft }]}>
              <Text style={{ color: theme.colors.primary, fontSize: 20, fontWeight: '900' }}>
                {item.title.slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
        </View>
        <View pointerEvents="none" style={styles.manageCheckbox}>
          <CheckCircle checked={selected} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{ color: theme.colors.text, fontSize: 16, fontWeight: '800' }}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <Text
            style={{ color: theme.colors.textSecondary, fontSize: 11.5, marginTop: 4 }}
            numberOfLines={1}
          >
            {subscriptionSubtitle(item)}
          </Text>
        </View>
        <View
          style={{ width: 30, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="reorder-three-outline" size={24} color={theme.colors.textTertiary} />
        </View>
      </View>
    </Reanimated.View>
  );
}

export function SortableRow({
  item,
  index,
  domIndex,
  count,
  manageMode,
  manageProgress,
  selected,
  openSwipe,
  canDrag,
  hidden,
  dragShared,
  onToggle,
  onSwipeOpen,
  onSwipeClose,
  onPin,
  onDelete,
  onOpen,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  item: Subscription;
  /** 当前视觉槽位（业务排序中的位置） */
  index: number;
  /** FlatList 中固定的 DOM 位置；换位靠 translateY 表现，不再让原生视图重排 */
  domIndex: number;
  count: number;
  manageMode: boolean;
  manageProgress: SharedValue<number>;
  selected: boolean;
  openSwipe: boolean;
  canDrag: boolean;
  hidden: boolean;
  dragShared: DragSharedValues;
  onToggle: () => void;
  onSwipeOpen: () => void;
  onSwipeClose: () => void;
  onPin: () => void;
  onDelete: () => void;
  onOpen: () => void;
  onDragStart: (index: number) => void;
  onDragEnd: (from: number, target: number) => void;
  onDragCancel: () => void;
}) {
  const theme = useAppTheme();
  const avatarShiftStyle = useAnimatedStyle(() => ({
    marginLeft: manageProgress.value * CHECKBOX_GAP,
  }));
  const checkboxAnimStyle = useAnimatedStyle(() => ({
    opacity: manageProgress.value,
    transform: [{ scale: 0.72 + 0.28 * manageProgress.value }],
  }));
  const markAnimStyle = useAnimatedStyle(() => ({
    opacity: 1 - manageProgress.value,
    transform: [{ scale: 1 - 0.15 * manageProgress.value }],
  }));
  const handleAnimStyle = useAnimatedStyle(() => ({
    opacity: manageProgress.value,
    transform: [{ scale: 0.8 + 0.2 * manageProgress.value }],
  }));
  const openSwipeRef = useRef(openSwipe);
  openSwipeRef.current = openSwipe;
  const manageModeRef = useRef(manageMode);
  manageModeRef.current = manageMode;
  const swipeCallbacksRef = useRef({ onSwipeOpen, onSwipeClose });
  swipeCallbacksRef.current = { onSwipeOpen, onSwipeClose };

  const swipeReveal = useRef(new Animated.Value(0)).current;
  const swipeProgressRef = useRef(0);
  const swipeDraggingRef = useRef(false);

  useEffect(() => {
    if (swipeDraggingRef.current) return;
    const target = openSwipe ? 1 : 0;
    swipeProgressRef.current = target;
    Animated.spring(swipeReveal, {
      toValue: target,
      useNativeDriver: true,
      speed: 24,
      bounciness: 0,
    }).start();
  }, [openSwipe, swipeReveal]);

  const swipePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          !manageModeRef.current &&
          Math.abs(gesture.dx) > 6 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 0.8,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          !manageModeRef.current &&
          Math.abs(gesture.dx) > 8 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 0.8,
        onPanResponderGrant: () => {
          swipeDraggingRef.current = true;
          swipeReveal.stopAnimation();
          swipeProgressRef.current = openSwipeRef.current ? 1 : 0;
        },
        onPanResponderMove: (_, gesture) => {
          const base = openSwipeRef.current ? 1 : 0;
          const next = Math.max(
            0,
            Math.min(1, base + -gesture.dx / SWIPE_ACTION_WIDTH)
          );
          swipeProgressRef.current = next;
          swipeReveal.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const progress = swipeProgressRef.current;
          const shouldOpen = progress > 0.35 || gesture.vx < -0.4;
          swipeDraggingRef.current = false;
          const target = shouldOpen ? 1 : 0;
          swipeProgressRef.current = target;
          Animated.spring(swipeReveal, {
            toValue: target,
            useNativeDriver: true,
            speed: 24,
            bounciness: 0,
          }).start();
          if (shouldOpen) swipeCallbacksRef.current.onSwipeOpen();
          else swipeCallbacksRef.current.onSwipeClose();
        },
        onPanResponderTerminate: () => {
          swipeDraggingRef.current = false;
          const target = openSwipeRef.current ? 1 : 0;
          Animated.spring(swipeReveal, {
            toValue: target,
            useNativeDriver: true,
            speed: 24,
            bounciness: 0,
          }).start();
        },
      }),
    [swipeReveal]
  );

  // 位置偏移常驻在共享值上：DOM 顺序固定，换位只改变 translateY。
  // 松手提交新顺序后该值已经正好等于新槽位基准，无需归零，避免闪一帧。
  const baseOffset = (index - domIndex) * ROW_HEIGHT;
  const offsetY = useSharedValue(baseOffset);
  useEffect(() => {
    offsetY.value = baseOffset;
  }, [baseOffset, offsetY]);

  useAnimatedReaction(
    () => [dragShared.from.value, dragShared.to.value] as const,
    (current) => {
      const from = current[0];
      const to = current[1];
      if (from < 0) return;
      if (from === to) {
        const target = (index - domIndex) * ROW_HEIGHT;
        if (offsetY.value !== target) {
          offsetY.value = withSpring(target, {
            damping: 22,
            stiffness: 280,
            mass: 0.7,
          });
        }
        return;
      }
      if (index === from) {
        // 被拖行由 DragGhost 显示，这里先把原行停到目标槽位，
        // 松手显示时位置已经对齐。
        const target = (to - domIndex) * ROW_HEIGHT;
        if (offsetY.value !== target) offsetY.value = target;
        return;
      }
      let slotNow = index;
      if (from < to && index > from && index <= to) {
        slotNow = index - 1;
      } else if (from > to && index >= to && index < from) {
        slotNow = index + 1;
      }
      const target = (slotNow - domIndex) * ROW_HEIGHT;
      if (offsetY.value === target) return;
      offsetY.value = withSpring(target, {
        damping: 22,
        stiffness: 280,
        mass: 0.7,
      });
    }
  );

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offsetY.value }],
  }));

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canDrag)
        .minDistance(0)
        .maxPointers(1)
        // 拖拽期间禁止被父级 ScrollView 抢走手势，逻辑等价于旧实现的
        // onPanResponderTerminationRequest: false。
        .shouldCancelWhenOutside(false)
        // 按下手柄的瞬间（onBegin，而非移动后的 onStart）就进入浮起态，
        // 同时给出一次轻触反馈，不需要等手指先移动一小段。
        .onBegin((event) => {
          const y = event.absoluteY;
          const top = dragShared.listTop.value;
          const height = dragShared.listHeight.value;
          dragShared.from.value = index;
          dragShared.to.value = index;
          dragShared.startPointerY.value = y;
          dragShared.startScroll.value = dragShared.scrollOffset.value;
          dragShared.pointerY.value = y;
          dragShared.count.value = count;
          dragShared.ghostY.value = clamp(
            y - ROW_HEIGHT / 2,
            top,
            top + Math.max(0, height - ROW_HEIGHT)
          );
          scheduleOnRN(triggerReorderTick);
          scheduleOnRN(onDragStart, index);
        })
        .onUpdate((event) => {
          const y = event.absoluteY;
          const top = dragShared.listTop.value;
          const height = dragShared.listHeight.value;
          dragShared.pointerY.value = y;
          dragShared.ghostY.value = clamp(
            y - ROW_HEIGHT / 2,
            top,
            top + Math.max(0, height - ROW_HEIGHT)
          );
          const target = calculateDragTarget(
            y,
            dragShared.from.value,
            dragShared.startPointerY.value,
            dragShared.startScroll.value,
            dragShared.scrollOffset.value,
            dragShared.count.value
          );
          if (target !== dragShared.to.value) {
            dragShared.to.value = target;
            scheduleOnRN(triggerReorderTick);
          }
        })
        .onFinalize((event, success) => {
          const from = dragShared.from.value;
          if (from < 0) return;
          if (!success) {
            dragShared.to.value = from;
            scheduleOnRN(onDragCancel);
            return;
          }
          const y = event.absoluteY;
          if (y > 0) {
            const top = dragShared.listTop.value;
            const height = dragShared.listHeight.value;
            dragShared.pointerY.value = y;
            dragShared.ghostY.value = clamp(
              y - ROW_HEIGHT / 2,
              top,
              top + Math.max(0, height - ROW_HEIGHT)
            );
            const target = calculateDragTarget(
              y,
              from,
              dragShared.startPointerY.value,
              dragShared.startScroll.value,
              dragShared.scrollOffset.value,
              dragShared.count.value
            );
            dragShared.to.value = target;
          }
          scheduleOnRN(onDragEnd, from, dragShared.to.value);
        }),
    [canDrag, count, dragShared, index, onDragCancel, onDragEnd, onDragStart]
  );

  return (
    <Reanimated.View
      style={[
        styles.sortableRow,
        rowStyle,
        hidden ? { opacity: 0 } : null,
      ]}
    >
      <Animated.View
        key="swipe-actions"
        pointerEvents={manageMode || !openSwipe ? 'none' : 'auto'}
        style={[
          styles.swipeActions,
          {
            opacity: manageMode ? 0 : swipeReveal,
            transform: [
              {
                translateX: swipeReveal.interpolate({
                  inputRange: [0, 1],
                  outputRange: [24, 0],
                }),
              },
            ],
          },
        ]}
      >
          <Pressable
            onPress={() => {
              onSwipeClose();
              onPin();
            }}
            disabled={index === 0}
            accessibilityLabel={tr("置顶频道")}
            style={[
              styles.swipeAction,
              {
                backgroundColor: theme.colors.primarySoft,
                opacity: index === 0 ? 0.38 : 1,
              },
            ]}
          >
            <Ionicons name="arrow-up" size={19} color={theme.colors.primary} />
            <Text style={[styles.swipeActionLabel, { color: theme.colors.primary }]}>
              {tr("置顶")}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onSwipeClose();
              onDelete();
            }}
            accessibilityLabel={tr("取消订阅")}
            tone="onColor"
            style={[
              styles.swipeAction,
              {
                backgroundColor: theme.colors.danger,
              },
            ]}
          >
            <Ionicons name="trash-outline" size={19} color={theme.colors.onPrimary} />
            <Text style={[styles.swipeActionLabel, { color: theme.colors.onPrimary }]}>{tr("删除")}</Text>
          </Pressable>
        </Animated.View>

      <Animated.View
        key="subscription-row"
        {...swipePan.panHandlers}
        style={{
          height: ROW_HEIGHT,
          zIndex: 2,
        }}
      >
        <Pressable
          feedback="ripple"
          onPress={() => {
            if (openSwipe) {
              onSwipeClose();
              return;
            }
            if (manageMode) onToggle();
            else onOpen();
          }}
          accessibilityLabel={
            manageMode
              ? tr("{title}，{state}", {
      title: item.title,
      state: selected ? tr("已选择") : tr("未选择"),
    })
              : item.title
          }
          style={{
            height: ROW_HEIGHT,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: theme.colors.card,
            paddingHorizontal: 14,
            borderTopLeftRadius: index === 0 ? RADIUS.card : 0,
            borderTopRightRadius: index === 0 ? RADIUS.card : 0,
            borderBottomLeftRadius: index === count - 1 ? RADIUS.card : 0,
            borderBottomRightRadius: index === count - 1 ? RADIUS.card : 0,
            ...CONTINUOUS_CORNER,
            borderBottomWidth: index === count - 1 ? 0 : StyleSheet.hairlineWidth,
            borderBottomColor: theme.colors.border,
          }}
        >
          {/* 头像始终是第一个子节点，只移动外层容器；如果直接把勾选框插到
              头像前面，React 会重建 Image，进入管理态时头像会闪一下。 */}
          <Reanimated.View style={avatarShiftStyle}>
            {upgradeYoutubeAvatarUrl(item.avatar) ? (
              <Image
                source={{ uri: upgradeYoutubeAvatarUrl(item.avatar) }}
                style={{ width: 54, height: 54, borderRadius: RADIUS.pill } as any}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: theme.colors.primarySoft }]}>
                <Text style={{ color: theme.colors.primary, fontSize: 20, fontWeight: '900' }}>
                  {item.title.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
          </Reanimated.View>
          <Reanimated.View
            pointerEvents="none"
            style={[styles.manageCheckbox, checkboxAnimStyle]}
          >
            <CheckCircle checked={selected} />
          </Reanimated.View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={{ color: theme.colors.text, fontSize: 16, fontWeight: '800' }}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <Text
              style={{ color: theme.colors.textSecondary, fontSize: 11.5, marginTop: 4 }}
              numberOfLines={1}
            >
              {subscriptionSubtitle(item)}
            </Text>
          </View>

          <View style={{ width: 48, height: 60, marginHorizontal: -9, marginVertical: -6 }}>
            <Reanimated.View
              pointerEvents="none"
              style={[
                styles.subscribedMark,
                {
                  position: 'absolute',
                  left: 11,
                  top: 17,
                  backgroundColor: theme.colors.primarySoft,
                },
                markAnimStyle,
              ]}
            >
              <Ionicons name="checkmark" size={16} color={theme.colors.primary} />
            </Reanimated.View>
            <GestureDetector gesture={dragGesture}>
              <Reanimated.View
                collapsable={false}
                accessibilityLabel={tr("拖动排序手柄")}
                pointerEvents={manageMode ? 'auto' : 'none'}
                style={[
                  {
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: 48,
                    height: 60,
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  handleAnimStyle,
                ]}
              >
                <Ionicons
                  name="reorder-three-outline"
                  size={24}
                  color={canDrag ? theme.colors.textTertiary : theme.colors.borderStrong}
                />
              </Reanimated.View>
            </GestureDetector>
          </View>
        </Pressable>
      </Animated.View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  sortableRow: {
    height: ROW_HEIGHT,
    position: 'relative',
  },
  swipeActions: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    width: 144,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 3,
  },
  swipeAction: {
    width: SWIPE_ACTION_BUTTON_WIDTH,
    height: 56,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  swipeActionLabel: { fontSize: 11.5, fontWeight: '800' },
  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: RADIUS.pill,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageCheckbox: {
    position: 'absolute',
    left: 14,
    top: 24,
    zIndex: 3,
  },
  subscribedMark: {
    width: 26,
    height: 26,
    borderRadius: RADIUS.pill,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
