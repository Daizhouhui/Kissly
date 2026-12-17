import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  GestureResponderEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { HistoryItem } from '../core/types';
import { remainingSeconds, resumeTarget, watchedFraction } from '../core/watchProgress';
import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';

// 与 Trancy 首页「继续观看」卡片实测对齐（1dp = 2.75px @1080 宽）。
const CARD_HEIGHT = 96;
const CARD_RADIUS = 22;
const CARD_PADDING = 12;
const THUMB_WIDTH = 128;
const THUMB_RADIUS = 12;
const MAX_CARDS = 5;
// 视觉上最多叠 3 张（最前面 1 张 + 身后 2 张），其余卡片保持隐藏但常驻，
// 滑动时逐层补位，保证切卡瞬间没有任何一张卡片跳变或闪烁。
const LAYER_STEP = 7;
const LAYER_SCALE = 0.9;
// 叠在身后的卡片使用不透明卡片底色，与最前卡颜色完全一致；第 4 层起隐藏。
const DEPTH_OPACITY = [1, 1, 1, 0];
const SWIPE_DISTANCE = 56;
const SWIPE_VELOCITY = 0.35;

function depthScale(depth: number) {
  return Math.pow(LAYER_SCALE, depth);
}
function depthTranslateY(depth: number) {
  const scale = depthScale(depth);
  return (CARD_HEIGHT * (1 - scale)) / 2 + LAYER_STEP * depth;
}
function depthOpacity(depth: number) {
  return DEPTH_OPACITY[Math.min(Math.max(depth, 0), DEPTH_OPACITY.length - 1)];
}
function clampDepth(depth: number) {
  return Math.min(Math.max(depth, 0), 3);
}

/**
 * 「继续观看」叠层卡片：最近 5 条未看完的观看历史，顶部卡片可横向滑动切换。
 * 所有卡片都是完整内容卡并常驻渲染，每张卡片的透明度 / 缩放 / 位移都由同一个
 * 拖动进度连续插值；切卡时只更新当前索引和基准位移，不重置动画值，所以不会闪。
 * 支持点击继续播放与长按呼出上浮菜单。
 */
export function ContinueWatchingDeck({
  items,
  onOpen,
  onLongPress,
  marginTop = 28,
}: {
  items: HistoryItem[];
  onOpen: (item: HistoryItem) => void;
  onLongPress: (item: HistoryItem, event: GestureResponderEvent) => void;
  marginTop?: number;
}) {
  const theme = useAppTheme();
  const deck = useMemo(() => items.slice(0, MAX_CARDS), [items]);
  const [lineCounts, setLineCounts] = useState<Record<string, number>>({});
  const [deckState, setDeckState] = useState({ active: 0, base: 0 });
  const translateX = useRef(new Animated.Value(0)).current;
  const longPressedRef = useRef(false);
  const draggingRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const deckRef = useRef(deck);
  deckRef.current = deck;
  const stateRef = useRef(deckState);
  stateRef.current = deckState;
  const lineCountsRef = useRef(lineCounts);
  lineCountsRef.current = lineCounts;

  useEffect(() => {
    if (deckState.active >= deck.length && deck.length > 0) {
      translateX.setValue(0);
      setDeckState({ active: 0, base: 0 });
    }
  }, [deck.length, deckState.active, translateX]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_event, gesture) => {
          const shouldCapture =
            deckRef.current.length > 1 &&
            Math.abs(gesture.dx) > 4 &&
            Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2;
          if (shouldCapture) {
            draggingRef.current = true;
            if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
            longPressedRef.current = false;
          }
          return shouldCapture;
        },
        onPanResponderMove: (_event, gesture) => {
          const base = stateRef.current.base;
          translateX.setValue(base + gesture.dx);
        },
        onPanResponderRelease: (_event, gesture) => {
          draggingRef.current = false;
          const count = deckRef.current.length;
          const current = stateRef.current;
          const base = current.base;
          const direction = gesture.dx < 0 ? 1 : -1;
          const shouldSwitch =
            count > 1 &&
            (Math.abs(gesture.dx) > SWIPE_DISTANCE || Math.abs(gesture.vx) > SWIPE_VELOCITY);
          if (!shouldSwitch) {
            Animated.spring(translateX, {
              toValue: base,
              useNativeDriver: true,
              speed: 20,
              bounciness: 6,
            }).start();
            return;
          }
          const screenWidth = Dimensions.get('window').width;
          const target = base - direction * screenWidth;
          Animated.timing(translateX, {
            toValue: target,
            duration: 190,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
            setDeckState((prev) => ({
              active: (prev.active + direction + count) % count,
              base: target,
            }));
          });
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false;
          const base = stateRef.current.base;
          Animated.spring(translateX, {
            toValue: base,
            useNativeDriver: true,
            speed: 20,
            bounciness: 6,
          }).start();
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [translateX]
  );

  if (deck.length === 0) return null;

  const count = deck.length;
  const activeIndex = Math.min(deckState.active, count - 1);
  const base = deckState.base;
  const screenWidth = Dimensions.get('window').width;
  const layerCount = Math.min(2, count - 1);
  const deckHeight = CARD_HEIGHT + LAYER_STEP * layerCount;

  const handleTitleLayout = (videoId: string) => (event: any) => {
    const lines = event.nativeEvent.lines.length;
    if (lineCountsRef.current[videoId] === lines) return;
    setLineCounts((prev) => (prev[videoId] === lines ? prev : { ...prev, [videoId]: lines }));
  };

  const renderCardBody = (item: HistoryItem, interactive: boolean) => {
    const fraction = watchedFraction(item);
    const remaining = remainingSeconds(item);
    const thumbnail =
      item.thumbnail || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`;
    // Trancy 仅在标题只有一行时显示博主名；标题占满两行时让出空间。
    const titleLines = lineCounts[item.videoId] ?? 1;

    const content = (
      <>
        <Image
          source={{ uri: thumbnail }}
          style={styles.thumb as any}
          contentFit="cover"
          transition={0}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{
              color: theme.colors.text,
              fontSize: 14,
              fontWeight: '600',
              lineHeight: 19.5,
              letterSpacing: -0.1,
            }}
            numberOfLines={2}
            onTextLayout={handleTitleLayout(item.videoId)}
          >
            {item.title}
          </Text>
          {item.author && titleLines <= 1 ? (
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 12.5,
                lineHeight: 16,
                marginTop: 3,
              }}
              numberOfLines={1}
            >
              {item.author}
            </Text>
          ) : null}
          <View
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: theme.colors.surfaceAlt,
              borderRadius: RADIUS.pill,
              ...CONTINUOUS_CORNER,
              height: 26,
              paddingHorizontal: 10,
              marginTop: 5,
            }}
          >
            <Ionicons name="play" size={11} color={theme.colors.text} />
            <View
              style={{
                width: 28,
                height: 4,
                borderRadius: RADIUS.pill,
                backgroundColor: theme.colors.borderStrong,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: `${Math.max(8, Math.round(fraction * 100))}%` as any,
                  height: 4,
                  borderRadius: RADIUS.pill,
                  backgroundColor: theme.colors.text,
                }}
              />
            </View>
            <Text
              style={{
                color: theme.colors.text,
                fontSize: 12.5,
                fontWeight: '600',
              }}
            >
              {remaining == null
                ? '继续观看'
                : `${Math.max(1, Math.round(remaining / 60))}分钟`}
            </Text>
          </View>
        </View>
      </>
    );

    const handleLongPress = (event: GestureResponderEvent) => {
      if (draggingRef.current) return;
      longPressedRef.current = true;
      onLongPress(item, event);
    };
    const handlePress = () => {
      if (longPressedRef.current) return;
      onOpen(item);
    };
    const handlePressOut = () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (!longPressedRef.current) return;
      resetTimerRef.current = setTimeout(() => {
        longPressedRef.current = false;
        resetTimerRef.current = null;
      }, 350);
    };

    return (
      <AppPressable
        disabled={!interactive}
        onPress={interactive ? handlePress : undefined}
        onLongPress={interactive ? handleLongPress : undefined}
        onPressOut={interactive ? handlePressOut : undefined}
        delayLongPress={180}
        feedback="none"
        radius={CARD_RADIUS}
        accessibilityLabel={interactive ? `继续观看 ${item.title}` : undefined}
        style={[
          styles.card,
          styles.topCard,
          {
            backgroundColor: theme.colors.card,
            borderWidth: 1,
            borderColor: theme.colors.border,
          },
        ]}
      >
        {content}
      </AppPressable>
    );
  };

  const inputRange = [base - screenWidth, base, base + screenWidth];

  const renderSlot = (slot: number) => {
    const item = deck[(activeIndex + slot) % count];
    if (slot === 0) {
      // 最前面的卡片：左右滑动都保持不透明，跟随手指平滑滑出屏幕，方向对称。
      const x = translateX.interpolate({
        inputRange,
        outputRange: [-screenWidth, 0, screenWidth],
        extrapolate: 'clamp',
      });
      return (
        <Animated.View
          key={item.videoId}
          style={[
            styles.topWrap,
            {
              transform: [{ translateX: x }],
            },
          ]}
        >
          {renderCardBody(item, true)}
        </Animated.View>
      );
    }

    // 上一张卡片（循环到最后一位）：右滑时从最前卡身后快速显露、放大到最前。
    const isPrevSlot = count >= 4 && slot === count - 1;
    if (isPrevSlot) {
      const leftDepth = clampDepth(slot - 1);
      const opacity = translateX.interpolate({
        inputRange: [base - screenWidth, base, base + 6, base + screenWidth],
        outputRange: [depthOpacity(leftDepth), 0, 1, 1],
        extrapolate: 'clamp',
      });
      const scale = translateX.interpolate({
        inputRange: [base - screenWidth, base, base + screenWidth],
        outputRange: [depthScale(leftDepth), depthScale(1), 1],
        extrapolate: 'clamp',
      });
      const translateY = translateX.interpolate({
        inputRange: [base - screenWidth, base, base + screenWidth],
        outputRange: [depthTranslateY(leftDepth), depthTranslateY(1), 0],
        extrapolate: 'clamp',
      });
      return (
        <Animated.View
          key={item.videoId}
          pointerEvents="none"
          style={[
            styles.topWrap,
            {
              opacity,
              transform: [{ translateY }, { scale }],
            },
          ]}
        >
          {renderCardBody(item, false)}
        </Animated.View>
      );
    }

    // 身后的卡片：随着滑动逐层前移（左滑）或继续后压（右滑）。
    const restDepth = clampDepth(slot);
    const leftDepth = clampDepth(slot - 1);
    const rightDepth = clampDepth(slot + 1);
    const opacity = translateX.interpolate({
      inputRange,
      outputRange: [
        depthOpacity(leftDepth),
        depthOpacity(restDepth),
        depthOpacity(rightDepth),
      ],
      extrapolate: 'clamp',
    });
    const scale = translateX.interpolate({
      inputRange,
      outputRange: [
        depthScale(leftDepth),
        depthScale(restDepth),
        depthScale(rightDepth),
      ],
      extrapolate: 'clamp',
    });
    const translateY = translateX.interpolate({
      inputRange,
      outputRange: [
        depthTranslateY(leftDepth),
        depthTranslateY(restDepth),
        depthTranslateY(rightDepth),
      ],
      extrapolate: 'clamp',
    });
    return (
      <Animated.View
        key={item.videoId}
        pointerEvents="none"
        style={[
          styles.topWrap,
          {
            opacity,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        {renderCardBody(item, false)}
      </Animated.View>
    );
  };

  // 渲染顺序决定层级：中间层从深到浅、最前卡在最上层，上一张（slot N-1）放最后，
  // 这样右滑时它能浮到最上层，静止时它是透明的不会遮挡。整个过程不随手势改顺序，避免手势被中断。
  const slots: number[] = [];
  if (count >= 4) {
    for (let slot = count - 2; slot >= 1; slot -= 1) slots.push(slot);
    slots.push(count - 1);
    slots.push(0);
  } else {
    for (let slot = count - 1; slot >= 0; slot -= 1) slots.push(slot);
  }

  return (
    <View style={{ height: deckHeight, marginTop }} {...panResponder.panHandlers}>
      {slots.map((slot) => renderSlot(slot))}
    </View>
  );
}

/** 给首页用：继续观看项跳转播放页时携带续播位置。 */
export function continueWatchingHref(item: HistoryItem) {
  const startAt = resumeTarget(item);
  return {
    pathname: '/player',
    params: {
      videoId: item.videoId,
      title: item.title,
      author: item.author,
      ...(startAt > 0 ? { startAt: String(startAt) } : {}),
    },
  } as any;
}

const styles = StyleSheet.create({
  card: {
    height: CARD_HEIGHT,
    borderRadius: CARD_RADIUS,
    ...CONTINUOUS_CORNER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: CARD_PADDING,
  },
  topWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: CARD_HEIGHT,
  },
  topCard: {
    height: CARD_HEIGHT,
    overflow: 'hidden',
  },
  thumb: {
    width: THUMB_WIDTH,
    height: 72,
    borderRadius: THUMB_RADIUS,
    ...CONTINUOUS_CORNER,
    backgroundColor: '#1B1B19',
  },
});