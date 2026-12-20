import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  GestureResponderEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { HistoryItem } from '../core/types';
import { remainingSeconds, resumeTarget, watchedFraction } from '../core/watchProgress';
import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


// 与 Trancy 首页「继续观看」卡片实测对齐（1dp = 2.75px @1080 宽）。
const CARD_HEIGHT = 96;
const CARD_RADIUS = 22;
const CARD_PADDING = 12;
const THUMB_WIDTH = 128;
const THUMB_RADIUS = 12;
const MAX_CARDS = 5;
// 视觉上最多叠 3 张（最前面 1 张 + 身后 2 张），其余卡片保持隐藏但常驻。
const LAYER_STEP = 7;
const LAYER_SCALE = 0.9;
const DEPTH_OPACITY = [1, 1, 1, 0];
const SWIPE_DISTANCE = 56;
const SWIPE_VELOCITY = 0.35;

/** 成功切卡的一次极短、极轻触感反馈。 */
function triggerSwipeHaptic() {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Keyboard_Tap).catch(() => {
      Haptics.selectionAsync().catch(() => {});
    });
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function depthScale(depth: number) {
  'worklet';
  return Math.pow(LAYER_SCALE, depth);
}
function depthTranslateY(depth: number) {
  'worklet';
  const scale = depthScale(depth);
  return (CARD_HEIGHT * (1 - scale)) / 2 + LAYER_STEP * depth;
}
function depthOpacity(depth: number) {
  'worklet';
  return DEPTH_OPACITY[Math.min(Math.max(depth, 0), DEPTH_OPACITY.length - 1)];
}
function clampDepth(depth: number) {
  'worklet';
  return Math.min(Math.max(depth, 0), 3);
}
function clamp01(value: number) {
  'worklet';
  return Math.min(Math.max(value, 0), 1);
}
function lerp(from: number, to: number, t: number) {
  'worklet';
  return from + (to - from) * t;
}

type DeckCardProps = {
  item: HistoryItem;
  index: number;
  count: number;
  screenWidth: number;
  activeIndexSv: { value: number };
  progress: { value: number };
  interactive: boolean;
  theme: ReturnType<typeof useAppTheme>;
  renderCardBody: (item: HistoryItem, interactive: boolean) => React.ReactNode;
};

function DeckCard({
  item,
  index,
  count,
  screenWidth,
  activeIndexSv,
  progress,
  interactive,
  renderCardBody,
}: DeckCardProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const shift = progress.value;
    const rawSlot = (((index - activeIndexSv.value) % count) + count) % count;
    // 往右拖是下一张，往左拖是上一张；拖动方向反转时在零位移处切换预览队列，
    // 视觉叠层动画保持一致，被遮住的卡片内容随之换成上一组。
    const slot = rawSlot === 0 ? 0 : shift < 0 ? count - rawSlot : rawSlot;

    if (slot === 0) {
      // 最前面的卡片：跟随手指横向滑出并按水平位移产生轻微倾斜，左右方向对称。
      const tx = Math.max(-screenWidth, Math.min(screenWidth, shift));
      const tilt = (tx / screenWidth) * 7;
      return {
        zIndex: 100,
        opacity: 1,
        transform: [{ translateX: tx }, { rotateZ: `${tilt}deg` }],
      };
    }

    // 所有后方卡片共用同一套“向前补位”动画，左右滑本质完全一致：
    // 第 2 张放大到最前、第 3 张放大一层、隐藏的第 4 张从最底部显现补到第三层。
    const t = clamp01(Math.abs(shift) / screenWidth);
    const restDepth = clampDepth(slot);
    const nextDepth = clampDepth(slot - 1);
    return {
      zIndex: Math.max(60, 100 - slot * 10),
      opacity: lerp(depthOpacity(restDepth), depthOpacity(nextDepth), t),
      transform: [
        { translateY: lerp(depthTranslateY(restDepth), depthTranslateY(nextDepth), t) },
        { scale: lerp(depthScale(restDepth), depthScale(nextDepth), t) },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents={interactive ? 'auto' : 'none'}
      style={[styles.topWrap, animatedStyle]}
    >
      {renderCardBody(item, interactive)}
    </Animated.View>
  );
}

/**
 * 「继续观看」叠层卡片：最近 5 条未看完的观看历史，顶部卡片可横向滑动切换。
 * 卡片节点顺序固定，所有位移/缩放/层级都在 UI 线程由同一组共享值计算；
 * 切卡时在动画完成回调里原子更新索引并归零进度，避免第二张卡片闪动。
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
  const [activeIndex, setActiveIndex] = useState(0);
  const progress = useSharedValue(0);
  const activeIndexSv = useSharedValue(0);
  const longPressedRef = useRef(false);
  const draggingRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const deckRef = useRef(deck);
  deckRef.current = deck;
  const activeRef = useRef(activeIndex);
  activeRef.current = activeIndex;
  const lineCountsRef = useRef(lineCounts);
  lineCountsRef.current = lineCounts;

  useEffect(() => {
    if (activeIndex >= deck.length && deck.length > 0) {
      activeIndexSv.value = 0;
      progress.value = 0;
      setActiveIndex(0);
    }
  }, [activeIndex, activeIndexSv, deck.length, progress]);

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
          progress.value = gesture.dx;
        },
        onPanResponderRelease: (_event, gesture) => {
          draggingRef.current = false;
          const count = deckRef.current.length;
          const step =
            gesture.dx < 0 || (gesture.dx === 0 && gesture.vx < 0) ? -1 : 1;
          const shouldSwitch =
            count > 1 &&
            (Math.abs(gesture.dx) > SWIPE_DISTANCE || Math.abs(gesture.vx) > SWIPE_VELOCITY);
          if (!shouldSwitch) {
            progress.value = withTiming(0, {
              duration: 180,
              easing: Easing.out(Easing.cubic),
            });
            return;
          }
          const screenWidth = Dimensions.get('window').width;
          const target = step * screenWidth;
          progress.value = withTiming(
            target,
            { duration: 190, easing: Easing.out(Easing.cubic) },
            (finished) => {
              'worklet';
              if (!finished) return;
              // 索引、进度、基准在同一 UI 帧内切换，视觉上完全连续。
              const next = (activeIndexSv.value + step + count) % count;
              activeIndexSv.value = next;
              progress.value = 0;
              runOnJS(setActiveIndex)(next);
              runOnJS(triggerSwipeHaptic)();
            }
          );
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false;
          progress.value = withTiming(0, {
            duration: 180,
            easing: Easing.out(Easing.cubic),
          });
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [activeIndexSv, progress]
  );

  if (deck.length === 0) return null;

  const count = deck.length;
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
              fontSize: 12.5,
              fontWeight: '600',
              lineHeight: 20.5,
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
                ? tr("继续观看")
                : tr("{minutes}分钟", { minutes: Math.max(1, Math.round(remaining / 60)) })}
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
        accessibilityLabel={interactive ? tr("继续观看 {title}", { title: item.title }) : undefined}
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

  return (
    <View style={{ height: deckHeight, marginTop }} {...panResponder.panHandlers}>
      {deck.map((item, index) => {
        const slot = (index - activeIndex + count) % count;
        return (
          <DeckCard
            key={item.videoId}
            item={item}
            index={index}
            count={count}
            screenWidth={screenWidth}
            activeIndexSv={activeIndexSv}
            progress={progress}
            interactive={slot === 0}
            theme={theme}
            renderCardBody={renderCardBody}
          />
        );
      })}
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
