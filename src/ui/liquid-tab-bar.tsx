/**
 * iOS 26+ 悬浮液态玻璃底栏。
 *
 * 交互、材质与弹性动效按以下 MIT 开源项目复刻（许可声明见仓库根目录
 * THIRD_PARTY_NOTICES.md）：
 * - OmarShayya/Liquid-Glass-Navbar-React-Native-Expo（MIT）：按压全栏/胶囊缩放、
 *   越界弹性拉伸、速度拉伸、切换拉伸-挤压-回弹、拖动擦选与跨槽位触感反馈。
 * - Kashifstar151/rn-liquid-glass-bottom-tabs（MIT）：原生 GlassContainer 内叠加
 *   玻璃底栏 + 独立液态玻璃选中指示器、图标随指示器经过的涟漪放大。
 * - davidmokos/expo-glass-tabs（MIT）：外底栏 clear 玻璃、选中药丸 regular 玻璃、
 *   手指 1:1 擦选、松手才真正切换页面。
 *
 * 与上一版的区别：选中态不再是渐变贴片，而是与底栏同在原生 GlassContainer 里的
 * 第二块真实 UIGlassEffect 胶囊（原生模糊 + 边缘反射/融合折射）。
 */
import * as Haptics from 'expo-haptics';
import { GlassContainer, GlassView } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, Mask, Path, Rect } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import {
  LIQUID_TAB_BAR,
  computeLiquidTabLayout,
  liquidGlassPillTransform,
  pillCenterForIndex,
  pillCenterFromX,
  pillOverflowFromX,
  tabIndexFromX,
  tabProgressFromPillCenter,
  tabTintAmount,
} from '../core/tabBarGlass';
import { CONTINUOUS_CORNER } from '../tokens';
import { useAppTheme } from './theme';

const AnimatedGlassView = Animated.createAnimatedComponent(GlassView);

const TAB_BAR_RADIUS = LIQUID_TAB_BAR.height / 2;
/** 指示器跟手 / 回弹的主弹簧（与 OmarShayya 参考默认弹簧同量级） */
const PILL_SPRING = {
  damping: 20,
  stiffness: 250,
  mass: 0.72,
} as const;
/** 松手吸附的弹簧：略欠阻尼，带一点「吸住再稳住」的弹性 */
const PILL_RELEASE_SPRING = {
  damping: 16,
  stiffness: 230,
  mass: 0.7,
} as const;
/** 按下时整条底栏先微缩再弹到 pressBarScale，形成全栏脉动 */
const BAR_GRAB_SPRING = {
  damping: 15,
  stiffness: 320,
  mass: 0.55,
} as const;
/** 松手时全栏回弹的欠阻尼弹簧 */
const BAR_RELEASE_SPRING = {
  damping: 11,
  stiffness: 200,
  mass: 0.65,
} as const;
/** 切换时拉伸-挤压之后回弹的弹簧 */
const SQUISH_SPRING = {
  damping: 11,
  stiffness: 190,
  mass: 0.6,
} as const;
/** 长按选中项时，内层玻璃胶囊弹出的弹簧 */
const LONG_PRESS_SPRING = {
  damping: 14,
  stiffness: 320,
  mass: 0.55,
} as const;
/** 越界拉出后回正弹簧 */
const OVERFLOW_SPRING = {
  damping: 16,
  stiffness: 260,
  mass: 0.7,
} as const;
const SQUISH_IN_TIMING = { duration: 80 } as const;
const PRESS_IN_TIMING = { duration: 90 } as const;
const PRESS_OUT_TIMING = { duration: 140 } as const;
const VELOCITY_RELEASE_TIMING = { duration: 220 } as const;
const GLASS_SHEEN_GRADIENT = {
  start: { x: 0.5, y: 0 },
  end: { x: 0.5, y: 1 },
} as const;
const ABSOLUTE_FILL = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as const;

type GlyphName = 'video' | 'podcast' | 'learning' | 'me';

function glyphForRoute(routeName: string): GlyphName {
  if (routeName === 'index') return 'video';
  if (routeName === 'podcast') return 'podcast';
  if (routeName === 'learning') return 'learning';
  return 'me';
}

function selectionHaptic() {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    Haptics.performAndroidHapticsAsync(
      Haptics.AndroidHaptics.Clock_Tick
    ).catch(() => {
      Haptics.selectionAsync().catch(() => {});
    });
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

/** 拖动擦选跨入新槽位时的轻触反馈（类似 iOS 原生 Picker 刻度） */
function crossingHaptic() {
  if (Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/**
 * 按竞品 Trancy 底部 Dock 截图 1:1 还原的四枚图标：
 * - 视频：选中为实心圆角方块挖空播放三角，未选中为描边圆角方块 + 实心播放三角
 * - 播客：同心开口圆弧 + 中心点与竖线
 * - 学习：圆角书本轮廓 + 顶部短横线与底部页边分隔线，选中实心挖空
 * - 我的：圆环头部 + 圆角胶囊身体，选中实心
 */
function LiquidTabGlyph({
  name,
  active,
  color,
}: {
  name: GlyphName;
  active: boolean;
  color: string;
}) {
  if (name === 'video') {
    if (active) {
      return (
        <Svg width={24} height={22.4} viewBox="0 0 44 40">
          <Defs>
            <Mask
              id="kissly-liquid-video-play-cutout"
              maskUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={44}
              height={40}
            >
              <Rect x={0} y={0} width={44} height={40} fill="#FFFFFF" />
              <Path d="M17 10.2 L31 20 L17 29.8 Z" fill="#000000" />
            </Mask>
          </Defs>
          <Rect
            x={1}
            y={1}
            width={42}
            height={38}
            rx={10}
            fill={color}
            mask="url(#kissly-liquid-video-play-cutout)"
          />
        </Svg>
      );
    }
    return (
      <Svg width={24} height={22.4} viewBox="0 0 44 40">
        <Rect
          x={2.1}
          y={2.1}
          width={39.8}
          height={35.8}
          rx={9.4}
          fill="none"
          stroke={color}
          strokeWidth={4.2}
        />
        <Path
          d="M18 12.1 L29.6 20 L18 27.9 Z"
          fill={color}
          stroke={color}
          strokeWidth={1.2}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  if (name === 'podcast') {
    return (
      <Svg width={25} height={25} viewBox="0 0 56 56">
        <Path
          d="M10.32 45.68 A25 25 0 1 1 45.68 45.68"
          fill="none"
          stroke={color}
          strokeWidth={active ? 6.4 : 5.8}
          strokeLinecap="round"
        />
        <Path
          d="M18.81 37.19 A13 13 0 1 1 37.19 37.19"
          fill="none"
          stroke={color}
          strokeWidth={active ? 6.4 : 5.8}
          strokeLinecap="round"
        />
        <Circle cx={28} cy={27} r={active ? 6.4 : 6} fill={color} />
        <Path
          d="M28 27 L28 51"
          fill="none"
          stroke={color}
          strokeWidth={active ? 6.4 : 5.8}
          strokeLinecap="round"
        />
      </Svg>
    );
  }

  if (name === 'learning') {
    if (active) {
      return (
        <Svg width={21} height={24.3} viewBox="0 0 44 52">
          <Defs>
            <Mask
              id="kissly-liquid-learning-cutout"
              maskUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={44}
              height={52}
            >
              <Rect x={0} y={0} width={44} height={52} fill="#FFFFFF" />
              <Line
                x1={15.5}
                y1={13.5}
                x2={28.5}
                y2={13.5}
                stroke="#000000"
                strokeWidth={4.4}
                strokeLinecap="round"
              />
              <Line
                x1={2}
                y1={36.5}
                x2={42}
                y2={36.5}
                stroke="#000000"
                strokeWidth={4.4}
              />
            </Mask>
          </Defs>
          <Rect
            x={4}
            y={2}
            width={36}
            height={48}
            rx={9.5}
            fill={color}
            mask="url(#kissly-liquid-learning-cutout)"
          />
        </Svg>
      );
    }
    return (
      <Svg width={21} height={24.3} viewBox="0 0 44 52">
        <Rect
          x={6.1}
          y={4.1}
          width={31.8}
          height={43.8}
          rx={8.2}
          fill="none"
          stroke={color}
          strokeWidth={4.2}
        />
        <Line
          x1={15.5}
          y1={13.5}
          x2={28.5}
          y2={13.5}
          stroke={color}
          strokeWidth={4.2}
          strokeLinecap="round"
        />
        <Line
          x1={7.2}
          y1={36.5}
          x2={36.8}
          y2={36.5}
          stroke={color}
          strokeWidth={4.2}
          strokeLinecap="round"
        />
      </Svg>
    );
  }

  if (active) {
    return (
      <Svg width={20} height={23.5} viewBox="0 0 44 48">
        <Circle cx={22} cy={12} r={9.8} fill={color} />
        <Rect x={4} y={29} width={36} height={17} rx={8.5} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={20} height={23.5} viewBox="0 0 44 48">
      <Circle
        cx={22}
        cy={12}
        r={8.7}
        fill="none"
        stroke={color}
        strokeWidth={4.2}
      />
      <Rect
        x={5.2}
        y={30.1}
        width={33.6}
        height={15.8}
        rx={7.9}
        fill="none"
        stroke={color}
        strokeWidth={4.2}
      />
    </Svg>
  );
}

function LiquidTabItem({
  index,
  label,
  glyph,
  active,
  dark,
  primaryColor,
  liveProgress,
  onAccessibilityActivate,
}: {
  index: number;
  label: string;
  glyph: GlyphName;
  active: boolean;
  dark: boolean;
  primaryColor: string;
  liveProgress: SharedValue<number>;
  onAccessibilityActivate: () => void;
}) {
  // 深色态对照 Trancy 截图：选中图标与文字为白色、未选中图标为半透明白；
  // 浅色态沿用当前主题色作为选中强调色，未选中图标深灰、文字黑色。
  // 这里的颜色全部使用不透明色：拖拽时只切换/混合不透明颜色，不再用双层
  // 半透明叠字，避免 iOS 在弹簧回弹结束前出现发虚、重影和低对比模糊。
  const activeColor = dark ? '#FFFFFF' : primaryColor;
  const inactiveColor = dark ? '#A3A3AB' : '#5A5A60';
  const activeLabelColor = dark ? '#FFFFFF' : primaryColor;
  const inactiveLabelColor = dark ? '#F2F2F7' : '#101010';

  // 指示器靠近/经过该 Tab 时图标同步被「涟漪」托起：选中 1.09，
  // 擦选经过两槽位之间时两边各自平滑鼓起，离开后回落。
  const iconWrapStyle = useAnimatedStyle(() => {
    const proximity = tabTintAmount(liveProgress.value, index);
    return {
      transform: [{ scale: 1 + proximity * 0.09 }],
    };
  });
  // 图标在激活/未激活两套矢量造型间做硬切（仅在跨过半格时切换），
  // 不做透明度交叉淡入淡出，因此任何拖动瞬间都只有一层完全不透明的图标。
  const activeGlyphStyle = useAnimatedStyle(() => ({
    opacity: Math.round(liveProgress.value) === index ? 1 : 0,
  }));
  const inactiveGlyphStyle = useAnimatedStyle(() => ({
    opacity: Math.round(liveProgress.value) === index ? 0 : 1,
  }));
  // 文字保持单层完全不透明，仅对颜色做连续插值；拖动时文字不会发虚。
  const labelColorStyle = useAnimatedStyle(() => {
    const proximity = tabTintAmount(liveProgress.value, index);
    return {
      color: interpolateColor(
        proximity,
        [0, 1],
        [inactiveLabelColor, activeLabelColor]
      ),
    };
  });

  return (
    <View
      accessible
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onAccessibilityTap={onAccessibilityActivate}
      style={styles.item}
    >
      <Animated.View style={[styles.iconBox, iconWrapStyle]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, inactiveGlyphStyle]}
        >
          <LiquidTabGlyph name={glyph} active={false} color={inactiveColor} />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, activeGlyphStyle]}
        >
          <LiquidTabGlyph name={glyph} active color={activeColor} />
        </Animated.View>
      </Animated.View>
      <View pointerEvents="none" style={styles.labelBox}>
        <Animated.Text
          numberOfLines={1}
          style={[
            styles.label,
            { color: inactiveLabelColor },
            labelColorStyle,
          ]}
        >
          {label}
        </Animated.Text>
      </View>
    </View>
  );
}

/**
 * iOS 26+ 悬浮液态玻璃胶囊底栏：
 * - 底栏本体与选中胶囊指示器都在原生 GlassContainer 中，由系统 UIGlassEffect 提供
 *   半透明毛玻璃、背景模糊、边缘高光与相邻玻璃的融合/折射；
 * - 按下任意位置：整条底栏先微缩再弹起脉动，指示器按 Spring 跟到手指；
 * - 横向拖动：指示器 1:1 跟手擦选，速度越快拉得越长，拖出首尾槽位时按阻尼曲线
 *   越界拉长/压扁，经过每个槽位触发轻触反馈；松手前不切换页面；
 * - 松手：指示器以欠阻尼 Spring 吸附到最近槽位并做一次拉伸-挤压-回弹，整栏回弹。
 */
export function LiquidGlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const theme = useAppTheme();
  const { dark } = theme;
  const { width: windowWidth } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const routeCount = state.routes.length;
  const barWidth = Math.max(
    0,
    windowWidth -
      (LIQUID_TAB_BAR.sideGap * 2 + insets.left + insets.right)
  );
  const layout = useMemo(
    () => computeLiquidTabLayout(barWidth, routeCount),
    [barWidth, routeCount]
  );
  const bottom = Math.max(
    insets.bottom - LIQUID_TAB_BAR.bottomSafeOffset,
    LIQUID_TAB_BAR.minBottom
  );

  // 几何与物理共享值。pillCenter 为指示器中心相对底栏左边缘的 px 坐标。
  const pillCenter = useSharedValue(
    pillCenterForIndex(state.index, barWidth, routeCount)
  );
  /** 0..1：按压进度（指示器自身微微放大） */
  const pressed = useSharedValue(0);
  /** 0..1：长按进度（长按选中项时内层玻璃胶囊明显放大） */
  const longPress = useSharedValue(0);
  /** 手指拖出首尾槽位中心的越界距离（px） */
  const overflowX = useSharedValue(0);
  /** 手指水平速度（px/s），驱动拖动时横向拉伸 */
  const velocityX = useSharedValue(0);
  /** 0..1：切换时的拉伸-挤压进度，弹簧回弹时可略为负值 */
  const squish = useSharedValue(0);
  /** 整条底栏脉动缩放 */
  const barScale = useSharedValue(1);
  /** 当前手势所在槽位（-1 表示未在拖动） */
  const hoveredIndex = useSharedValue(-1);
  const dragging = useSharedValue(0);
  const lastHapticIndex = useSharedValue(state.index);
  const activeIndexSv = useSharedValue(state.index);
  const pendingTargetRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  /** 指示器实时中心 → 连续槽位进度，供四枚图标做连续染色与涟漪放大 */
  const liveProgress = useDerivedValue(() =>
    tabProgressFromPillCenter(pillCenter.value, barWidth, routeCount)
  );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () =>
      setKeyboardVisible(true)
    );
    const hide = Keyboard.addListener('keyboardWillHide', () =>
      setKeyboardVisible(false)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    activeIndexSv.value = state.index;
    // 首次挂载：直接对齐当前 Tab，不做入场挤压。
    if (!mountedRef.current) {
      mountedRef.current = true;
      pillCenter.value = pillCenterForIndex(state.index, barWidth, routeCount);
      return;
    }
    if (dragging.value === 1) return;
    if (pendingTargetRef.current === state.index) {
      // 手势 / 点击已自行发起吸附弹簧，避免外部路由同步重复打断。
      pendingTargetRef.current = null;
      return;
    }
    pendingTargetRef.current = null;
    pillCenter.value = withSpring(
      pillCenterForIndex(state.index, barWidth, routeCount),
      PILL_RELEASE_SPRING
    );
    squish.value = withSequence(
      withTiming(1, SQUISH_IN_TIMING),
      withSpring(0, SQUISH_SPRING)
    );
  }, [
    activeIndexSv,
    barWidth,
    dragging,
    pillCenter,
    routeCount,
    squish,
    state.index,
  ]);

  const selectTab = useCallback(
    (index: number) => {
      const safeIndex = Math.min(
        Math.max(Math.round(index), 0),
        Math.max(0, state.routes.length - 1)
      );
      const route = state.routes[safeIndex];
      if (!route) return;
      const focused = safeIndex === state.index;

      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) {
        pendingTargetRef.current = safeIndex;
        navigateToTab(route.key);
      }

      // 选中指示器：Spring 吸附到目标槽位中心，并做一次拉伸-挤压-回弹。
      pillCenter.value = withSpring(
        pillCenterForIndex(safeIndex, barWidth, routeCount),
        focused ? PILL_SPRING : PILL_RELEASE_SPRING
      );
      squish.value = withSequence(
        withTiming(1, SQUISH_IN_TIMING),
        withSpring(0, SQUISH_SPRING)
      );
      selectionHaptic();
    },
    [
      barWidth,
      emitter,
      navigateToTab,
      pillCenter,
      routeCount,
      squish,
      state.index,
      state.routes,
    ]
  );

  const gesture = useMemo(() => {
    // 拖动擦选：横向移动超过阈值才激活，避免像 minDistance(0) 那样直接吃掉点击。
    const pan = Gesture.Pan()
      .activeOffsetX([
        -LIQUID_TAB_BAR.panActivateDistance,
        LIQUID_TAB_BAR.panActivateDistance,
      ])
      .failOffsetY([
        -LIQUID_TAB_BAR.panFailYDistance,
        LIQUID_TAB_BAR.panFailYDistance,
      ])
      .maxPointers(1)
      .shouldCancelWhenOutside(false)
      .onBegin((event) => {
        const hovered = tabIndexFromX(event.x, barWidth, routeCount);
        hoveredIndex.value = hovered;
        lastHapticIndex.value = hovered;
        overflowX.value = pillOverflowFromX(event.x, barWidth, routeCount);
        velocityX.value = 0;
        pressed.value = withTiming(1, PRESS_IN_TIMING);
        // 长按选中项：稍作延迟后，内层玻璃胶囊弹性放大（对照 Trancy 长按态）。
        longPress.value = withDelay(
          LIQUID_TAB_BAR.longPressDelayMs,
          withSpring(1, LONG_PRESS_SPRING)
        );
        // 全栏脉动：先快速微缩，再弹性放大到按住比例。
        barScale.value = withSequence(
          withTiming(0.972, { duration: 70 }),
          withSpring(LIQUID_TAB_BAR.pressBarScale, BAR_GRAB_SPRING)
        );
        // 指示器以 Spring 跟到手指（钳制在首尾槽位中心之间）。
        pillCenter.value = withSpring(
          pillCenterFromX(event.x, barWidth, routeCount),
          PILL_SPRING
        );
      })
      .onStart(() => {
        // 进入横向拖动擦选：取消长按放大，回到跟手拖动状态。
        dragging.value = 1;
        longPress.value = withTiming(0, PRESS_OUT_TIMING);
      })
      .onUpdate((event) => {
        // 拖动擦选：指示器 1:1 跟手，不经过弹簧（必须像黏在手指上）。
        pillCenter.value = pillCenterFromX(event.x, barWidth, routeCount);
        overflowX.value = pillOverflowFromX(event.x, barWidth, routeCount);
        velocityX.value = event.velocityX;
        const hovered = tabIndexFromX(event.x, barWidth, routeCount);
        if (hovered !== hoveredIndex.value) {
          hoveredIndex.value = hovered;
          if (hovered !== lastHapticIndex.value) {
            lastHapticIndex.value = hovered;
            scheduleOnRN(crossingHaptic);
          }
        }
      })
      .onFinalize((_event, success) => {
        const wasDragging = dragging.value === 1;
        dragging.value = 0;
        pressed.value = withTiming(0, PRESS_OUT_TIMING);
        longPress.value = withTiming(0, PRESS_OUT_TIMING);
        barScale.value = withSpring(1, BAR_RELEASE_SPRING);
        overflowX.value = withSpring(0, OVERFLOW_SPRING);
        velocityX.value = withTiming(0, VELOCITY_RELEASE_TIMING);
        if (!wasDragging) {
          // 点击由 Tap 手势处理；这里只收尾按压视觉。
          hoveredIndex.value = -1;
          return;
        }
        const target = hoveredIndex.value;
        hoveredIndex.value = -1;
        if (!success) {
          // 手势被系统中断（来电、返回手势等）：退回当前选中的 Tab。
          pillCenter.value = withSpring(
            pillCenterForIndex(activeIndexSv.value, barWidth, routeCount),
            PILL_SPRING
          );
          return;
        }
        const safeTarget = target >= 0 ? target : activeIndexSv.value;
        scheduleOnRN(selectTab, safeTarget);
      });

    // 点击切换：与 Pan 竞速，轻触/长按松开都能选中对应 Tab；
    // 一旦横向拖动超过阈值则由 Pan 接管擦选。
    const tap = Gesture.Tap()
      .maxDistance(LIQUID_TAB_BAR.tapMaxDistance)
      .maxDuration(LIQUID_TAB_BAR.tapMaxDurationMs)
      .onEnd((event, success) => {
        if (!success) return;
        const target = tabIndexFromX(event.x, barWidth, routeCount);
        scheduleOnRN(selectTab, target);
      });

    return Gesture.Race(pan, tap);
  }, [
    activeIndexSv,
    barScale,
    barWidth,
    dragging,
    hoveredIndex,
    lastHapticIndex,
    longPress,
    overflowX,
    pillCenter,
    pressed,
    routeCount,
    selectTab,
    velocityX,
  ]);

  const dockPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: barScale.value }],
  }));

  const pillStyle = useAnimatedStyle(() => {
    const halfWidth = layout.pillWidth / 2;
    const transform = liquidGlassPillTransform(
      pressed.value,
      overflowX.value,
      halfWidth,
      velocityX.value,
      squish.value,
      longPress.value
    );
    return {
      transform: [
        { translateX: pillCenter.value - halfWidth + transform.translateX },
        { scaleX: transform.scaleX },
        { scaleY: transform.scaleY },
      ],
    };
  });

  if (keyboardVisible || routeCount === 0) return null;

  // 材质参数：clear 玻璃底栏 + regular 玻璃选中指示器；
  // 深色靠低透明中性色压底保证可读，浅色靠乳白提升通透度。
  const barTintColor = dark
    ? 'rgba(24,24,30,0.28)'
    : 'rgba(255,255,255,0.30)';
  const pillTintColor = dark
    ? 'rgba(255,255,255,0.06)'
    : 'rgba(255,255,255,0.10)';
  const pillBorderColor = dark
    ? 'rgba(255,255,255,0.26)'
    : 'rgba(255,255,255,0.82)';
  const outerBorderColor = dark
    ? 'rgba(255,255,255,0.16)'
    : 'rgba(255,255,255,0.66)';
  const outerSheenColors = dark
    ? ([
        'rgba(255,255,255,0.08)',
        'rgba(255,255,255,0.0)',
        'rgba(255,255,255,0.03)',
      ] as const)
    : ([
        'rgba(255,255,255,0.30)',
        'rgba(255,255,255,0.04)',
        'rgba(255,255,255,0.14)',
      ] as const);

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom }]}>
      <Animated.View
        style={[
          styles.dock,
          {
            height: LIQUID_TAB_BAR.height,
            marginLeft: LIQUID_TAB_BAR.sideGap + insets.left,
            marginRight: LIQUID_TAB_BAR.sideGap + insets.right,
            shadowOpacity: dark ? 0.32 : 0.14,
          },
          dockPulseStyle,
        ]}
      >
        <GlassContainer
          spacing={LIQUID_TAB_BAR.glassContainerSpacing}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        >
          <GlassView
            glassEffectStyle="clear"
            colorScheme={dark ? 'dark' : 'light'}
            tintColor={barTintColor}
            style={[
              styles.glassBar,
              {
                borderRadius: TAB_BAR_RADIUS,
                ...CONTINUOUS_CORNER,
              },
            ]}
          />
          {layout.pillWidth > 0 ? (
            <AnimatedGlassView
              glassEffectStyle="regular"
              colorScheme={dark ? 'dark' : 'light'}
              tintColor={pillTintColor}
              pointerEvents="none"
              style={[
                styles.pill,
                {
                  top: layout.innerPadding,
                  width: layout.pillWidth,
                  height: layout.pillHeight,
                  borderRadius: layout.pillHeight / 2,
                  ...CONTINUOUS_CORNER,
                },
                pillStyle,
              ]}
            />
          ) : null}
        </GlassContainer>
        <LinearGradient
          pointerEvents="none"
          colors={outerSheenColors}
          start={GLASS_SHEEN_GRADIENT.start}
          end={GLASS_SHEEN_GRADIENT.end}
          style={[styles.sheen, { borderRadius: TAB_BAR_RADIUS }]}
        />
        {layout.pillWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pillRim,
              {
                top: layout.innerPadding,
                width: layout.pillWidth,
                height: layout.pillHeight,
                borderRadius: layout.pillHeight / 2,
                borderColor: pillBorderColor,
                ...CONTINUOUS_CORNER,
              },
              pillStyle,
            ]}
          />
        ) : null}
        <View
          pointerEvents="none"
          style={[
            styles.outerBorder,
            { borderRadius: TAB_BAR_RADIUS, borderColor: outerBorderColor },
          ]}
        />
        <GestureDetector gesture={gesture}>
          <View style={styles.row}>
            {state.routes.map((route, index) => {
              const options = descriptors[route.key]?.options ?? {};
              const label =
                typeof options.title === 'string' && options.title.length > 0
                  ? options.title
                  : route.name;
              return (
                <LiquidTabItem
                  key={route.key}
                  index={index}
                  label={label}
                  glyph={glyphForRoute(route.name)}
                  active={state.index === index}
                  dark={dark}
                  primaryColor={theme.colors.primary}
                  liveProgress={liveProgress}
                  onAccessibilityActivate={() => selectTab(index)}
                />
              );
            })}
          </View>
        </GestureDetector>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
  },
  dock: {
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 18,
  },
  glassBar: {
    ...ABSOLUTE_FILL,
  },
  pill: {
    position: 'absolute',
    left: 0,
  },
  pillRim: {
    position: 'absolute',
    left: 0,
    borderWidth: 1,
  },
  sheen: {
    ...ABSOLUTE_FILL,
    overflow: 'hidden',
  },
  outerBorder: {
    ...ABSOLUTE_FILL,
    borderWidth: 1,
  },
  row: {
    ...ABSOLUTE_FILL,
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: LIQUID_TAB_BAR.innerPadding,
  },
  item: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 27,
    height: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphLayer: {
    ...ABSOLUTE_FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelBox: {
    width: '100%',
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...ABSOLUTE_FILL,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
    textAlign: 'center',
    includeFontPadding: false,
  },
});