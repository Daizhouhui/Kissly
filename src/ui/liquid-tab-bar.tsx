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
 * 与上一版的区别：底栏玻璃只保留一块静态的 UIGlassEffect 底板，选中胶囊改为
 * 普通 View 绘制的磨砂渐变 + 描边。原因：iOS 26 上把 GlassView 放进 GlassContainer
 * 再用 Reanimated 逐帧改 transform（切 Tab 的拉伸-挤压、拖动跟手）会让原生进程
 * 直接崩溃；玻璃不再参与任何逐帧变换，动效全部由上层普通 View 承担。
 */
import * as Haptics from 'expo-haptics';
import { GlassView } from 'expo-glass-effect';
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
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, Mask, Path, Rect } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import {
  LIQUID_TAB_BAR,
  LIQUID_TAB_ITEM,
  USE_NATIVE_TAB_BAR_GLASS,
  computeLiquidTabLayout,
  liquidGlassPillTransform,
  pillCenterForIndex,
  pillCenterFromX,
  pillOverflowFromX,
  tabIndexFromX,
  tabProgressFromPillCenter,
} from '../core/tabBarGlass';
import { CONTINUOUS_CORNER } from '../tokens';
import { MOTION } from './motionSystem';
import { useAppTheme } from './theme';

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
/** 按下时玻璃外壳先微缩再弹到 pressBarScale，形成外壳脉动 */
const BAR_GRAB_SPRING = {
  damping: 15,
  stiffness: 320,
  mass: 0.55,
} as const;
/** 松手时外壳回弹的欠阻尼弹簧 */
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
/** 越界拉出后回正弹簧 */
const OVERFLOW_SPRING = {
  damping: 16,
  stiffness: 260,
  mass: 0.7,
} as const;
/** 玻璃外壳的挤压只做 80ms：再长就会被看成「卡了一下」。条形专用值。 */
const SQUISH_IN_TIMING = { duration: 80 } as const;
const PRESS_IN_TIMING = { duration: MOTION.duration.instant } as const;
const PRESS_OUT_TIMING = { duration: MOTION.duration.quick } as const;
/** 甩动余速衰减属于物理收尾，不是界面过渡，保留条形专用值。 */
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
  scale = 1,
}: {
  name: GlyphName;
  active: boolean;
  color: string;
  /** 直接用原生矢量尺寸缩放（viewBox 不变），不套 transform，保持像素级清晰 */
  scale?: number;
}) {
  const videoW = 24 * scale;
  const videoH = 22.4 * scale;
  const podcastSize = 25 * scale;
  const learningW = 21 * scale;
  const learningH = 24.3 * scale;
  const meW = 20 * scale;
  const meH = 23.5 * scale;

  if (name === 'video') {
    if (active) {
      return (
        <Svg width={videoW} height={videoH} viewBox="0 0 44 40">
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
      <Svg width={videoW} height={videoH} viewBox="0 0 44 40">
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
      <Svg width={podcastSize} height={podcastSize} viewBox="0 0 56 56">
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
        <Svg width={learningW} height={learningH} viewBox="0 0 44 52">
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
      <Svg width={learningW} height={learningH} viewBox="0 0 44 52">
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
      <Svg width={meW} height={meH} viewBox="0 0 44 48">
        <Circle cx={22} cy={12} r={9.8} fill={color} />
        <Rect x={4} y={29} width={36} height={17} rx={8.5} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={meW} height={meH} viewBox="0 0 44 48">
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
  hoveredIndex,
  onAccessibilityActivate,
}: {
  index: number;
  label: string;
  glyph: GlyphName;
  active: boolean;
  dark: boolean;
  primaryColor: string;
  liveProgress: SharedValue<number>;
  hoveredIndex: SharedValue<number>;
  onAccessibilityActivate: () => void;
}) {
  // 深色态对照 Trancy 截图：选中图标与文字为白色、未选中图标为灰白；
  // 浅色态沿用当前主题色作为选中强调色，未选中图标深灰、文字黑色。
  // 关键：图标与文字不做 transform: scale（父级也不缩放），改为分别用
  // 原生矢量尺寸 / 字号渲染「休息态 0.94」与「常态 1.0」两层，再用透明度
  // 交叉过渡；这样既有默认轻微缩小、点击/长按恢复正常的灵动感，又不会让
  // 矢量图层或文字被非整数倍率拉伸后在 iOS 上发虚。
  const activeColor = dark ? '#FFFFFF' : primaryColor;
  const inactiveColor = dark ? '#A3A3AB' : '#5A5A60';
  const activeLabelColor = dark ? '#FFFFFF' : primaryColor;
  const inactiveLabelColor = dark ? '#F2F2F7' : '#101010';

  // 按压/长按中的 Tab（hoveredIndex）或当前选中 Tab 使用常态 1.0，
  // 其余保持轻微缩小的休息态；过渡走 timing，不会突然跳变。
  const emphasis = useDerivedValue(() => {
    const hovered = hoveredIndex.value;
    const target = hovered >= 0 ? (hovered === index ? 1 : 0) : active ? 1 : 0;
    return withTiming(target, {
      duration: LIQUID_TAB_ITEM.emphasisTransitionMs,
      easing: MOTION.easing.entrance,
    });
  }, [active, hoveredIndex, index]);

  // 图标在激活/未激活两套矢量造型间做硬切（仅在跨过半格时切换），
  // 尺寸切换通过两层透明度交叉完成，不随指示器距离连续缩放。
  const restInactiveGlyphStyle = useAnimatedStyle(() => {
    const isActiveGlyph = Math.round(liveProgress.value) === index ? 1 : 0;
    return { opacity: (1 - emphasis.value) * (1 - isActiveGlyph) };
  });
  const restActiveGlyphStyle = useAnimatedStyle(() => {
    const isActiveGlyph = Math.round(liveProgress.value) === index ? 1 : 0;
    return { opacity: (1 - emphasis.value) * isActiveGlyph };
  });
  const normalInactiveGlyphStyle = useAnimatedStyle(() => {
    const isActiveGlyph = Math.round(liveProgress.value) === index ? 1 : 0;
    return { opacity: emphasis.value * (1 - isActiveGlyph) };
  });
  const normalActiveGlyphStyle = useAnimatedStyle(() => {
    const isActiveGlyph = Math.round(liveProgress.value) === index ? 1 : 0;
    return { opacity: emphasis.value * isActiveGlyph };
  });

  // 文字同样双尺寸交叉过渡；颜色仍只在跨过半格时硬切纯色。
  const restLabelStyle = useAnimatedStyle(() => ({
    color:
      Math.round(liveProgress.value) === index
        ? activeLabelColor
        : inactiveLabelColor,
    opacity: 1 - emphasis.value,
  }));
  const normalLabelStyle = useAnimatedStyle(() => ({
    color:
      Math.round(liveProgress.value) === index
        ? activeLabelColor
        : inactiveLabelColor,
    opacity: emphasis.value,
  }));

  return (
    <View
      accessible
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onAccessibilityTap={onAccessibilityActivate}
      style={styles.item}
    >
      <View style={styles.iconBox}>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, restInactiveGlyphStyle]}
        >
          <LiquidTabGlyph
            name={glyph}
            active={false}
            color={inactiveColor}
            scale={LIQUID_TAB_ITEM.restScale}
          />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, restActiveGlyphStyle]}
        >
          <LiquidTabGlyph
            name={glyph}
            active
            color={activeColor}
            scale={LIQUID_TAB_ITEM.restScale}
          />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, normalInactiveGlyphStyle]}
        >
          <LiquidTabGlyph name={glyph} active={false} color={inactiveColor} />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, normalActiveGlyphStyle]}
        >
          <LiquidTabGlyph name={glyph} active color={activeColor} />
        </Animated.View>
      </View>
      <View pointerEvents="none" style={styles.labelBox}>
        <Animated.Text
          numberOfLines={1}
          style={[
            styles.label,
            styles.labelRest,
            { color: inactiveLabelColor },
            restLabelStyle,
          ]}
        >
          {label}
        </Animated.Text>
        <Animated.Text
          numberOfLines={1}
          style={[
            styles.label,
            { color: inactiveLabelColor },
            normalLabelStyle,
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
 * - 底栏本体是一块静态的原生 GlassView（系统 UIGlassEffect 提供半透明毛玻璃、
 *   背景模糊与边缘高光）；选中胶囊由普通 View 的磨砂渐变 + 描边绘制，
 *   因为对 UIGlassEffectView 做逐帧 transform 会让 iOS 26 进程崩溃；
 * - 按下任意位置：整条底栏的光泽层先微缩再弹起脉动，指示器按 Spring 跟到手指；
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
  /** 0..1：按压进度（按下 / 拖动时内层玻璃胶囊放大，松手回弹） */
  const pressed = useSharedValue(0);
  /** 手指拖出首尾槽位中心的越界距离（px） */
  const overflowX = useSharedValue(0);
  /** 手指水平速度（px/s），驱动拖动时横向拉伸 */
  const velocityX = useSharedValue(0);
  /** 0..1：切换时的拉伸-挤压进度，弹簧回弹时可略为负值 */
  const squish = useSharedValue(0);
  /** 玻璃外壳横向脉动缩放（比纵向更收敛，避免底栏横向膨胀太明显） */
  const barScaleX = useSharedValue(1);
  /** 玻璃外壳纵向脉动缩放 */
  const barScaleY = useSharedValue(1);
  /** 选中胶囊磨砂层的消退进度：按下/选中时慢慢淡去，松手/稳定后慢慢恢复 */
  const frostFade = useSharedValue(0);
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
    frostFade.value = withSequence(
      withTiming(0.85, { duration: LIQUID_TAB_ITEM.frostSelectFadeMs }),
      withTiming(0, { duration: LIQUID_TAB_ITEM.frostReleaseMs })
    );
  }, [
    activeIndexSv,
    barWidth,
    dragging,
    frostFade,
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
      frostFade.value = withSequence(
        withTiming(0.85, { duration: LIQUID_TAB_ITEM.frostSelectFadeMs }),
        withTiming(0, { duration: LIQUID_TAB_ITEM.frostReleaseMs })
      );
      selectionHaptic();
    },
    [
      barWidth,
      emitter,
      frostFade,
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
        // 按下时磨砂胶囊慢慢变通透，露出更明显的玻璃折射；松手再慢慢恢复磨砂。
        frostFade.value = withTiming(1, {
          duration: LIQUID_TAB_ITEM.frostPressFadeMs,
        });
        // 玻璃外壳脉动：先快速微缩，再弹性放大；横向幅度小于纵向。
        barScaleX.value = withSequence(
          withTiming(0.98, { duration: 70 }),
          withSpring(LIQUID_TAB_BAR.pressBarScaleX, BAR_GRAB_SPRING)
        );
        barScaleY.value = withSequence(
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
        // 进入横向拖动擦选：保持玻璃胶囊的按压缩放态，不单独回落。
        dragging.value = 1;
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
        barScaleX.value = withSpring(1, BAR_RELEASE_SPRING);
        barScaleY.value = withSpring(1, BAR_RELEASE_SPRING);
        frostFade.value = withTiming(0, {
          duration: LIQUID_TAB_ITEM.frostReleaseMs,
        });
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
    barScaleX,
    barScaleY,
    barWidth,
    dragging,
    frostFade,
    hoveredIndex,
    lastHapticIndex,
    overflowX,
    pillCenter,
    pressed,
    routeCount,
    selectTab,
    velocityX,
  ]);

  const dockPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: barScaleX.value }, { scaleY: barScaleY.value }],
  }));

  const pillStyle = useAnimatedStyle(() => {
    const halfWidth = layout.pillWidth / 2;
    const transform = liquidGlassPillTransform(
      pressed.value,
      overflowX.value,
      halfWidth,
      velocityX.value,
      squish.value
    );
    return {
      transform: [
        { translateX: pillCenter.value - halfWidth + transform.translateX },
        { scaleX: transform.scaleX },
        { scaleY: transform.scaleY },
      ],
    };
  });

  // 磨砂覆盖层与胶囊共用同一套几何/形变，只额外叠加透明度渐变，
  // 按下/切换时平滑消退，不使用会触发重栅格化的逐帧颜色插值。
  const pillFrostStyle = useAnimatedStyle(() => {
    const halfWidth = layout.pillWidth / 2;
    const transform = liquidGlassPillTransform(
      pressed.value,
      overflowX.value,
      halfWidth,
      velocityX.value,
      squish.value
    );
    return {
      opacity: 1 - LIQUID_TAB_ITEM.frostFadeMax * frostFade.value,
      transform: [
        { translateX: pillCenter.value - halfWidth + transform.translateX },
        { scaleX: transform.scaleX },
        { scaleY: transform.scaleY },
      ],
    };
  });

  if (keyboardVisible || routeCount === 0) return null;

  // 材质参数：clear 玻璃底栏 + 普通 View 绘制的磨砂选中胶囊；
  // 深色靠低透明中性色压底保证可读，浅色靠乳白提升通透度。
  const barTintColor = dark
    ? 'rgba(24,24,30,0.28)'
    : 'rgba(255,255,255,0.30)';
  // 纯 JS 磨砂底的填充色：比原生 tint 更实一点，保证没有背景模糊时文字也可读
  const barBackdropColor = dark
    ? 'rgba(26,26,32,0.74)'
    : 'rgba(255,255,255,0.82)';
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
  // 选中胶囊的磨砂质感覆盖层：顶部柔和高光 + 中段乳白雾面 + 底部回光，
  // 叠在原生 regular 玻璃之上，按下/选中时通过透明度平滑消退。
  const pillFrostColors = dark
    ? ([
        'rgba(255,255,255,0.20)',
        'rgba(255,255,255,0.08)',
        'rgba(255,255,255,0.13)',
      ] as const)
    : ([
        'rgba(255,255,255,0.56)',
        'rgba(244,244,248,0.30)',
        'rgba(255,255,255,0.44)',
      ] as const);

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom }]}>
      <View
        style={[
          styles.dock,
          {
            height: LIQUID_TAB_BAR.height,
            marginLeft: LIQUID_TAB_BAR.sideGap + insets.left,
            marginRight: LIQUID_TAB_BAR.sideGap + insets.right,
            shadowOpacity: dark ? 0.32 : 0.14,
          },
        ]}
      >
        {/*
         * 脉动缩放只作用于光泽/磨砂层，不作用于图标文字所在的 row。
         * 之前把 scale 加在整条 dock 上，虽然只有 1.035，却让 iOS 把
         * 文字和矢量图标先按 1x 栅格化再放大，拖动全程发虚，回弹约 1 秒后
         * 才变清晰。拆层后底板仍会脉动，图标与文字始终保持 1:1 清晰渲染。
         *
         * 原生玻璃底板单独放在不参与动画的静态层里：iOS 26 上对
         * UIGlassEffectView 做逐帧 transform（尤其在 GlassContainer 融合
         * 管线内）会导致进程崩溃（切 Tab 时必现），所以玻璃只渲染一次，
         * 所有位移/形变都交给普通 View 的光泽层与磨砂层完成。
         */}
        <View pointerEvents="none" style={styles.glassShell}>
          {USE_NATIVE_TAB_BAR_GLASS ? (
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
          ) : (
            // iOS 26 原生玻璃会让进程在切 Tab 时被杀，这里用半透明磨砂底
            // 替代：视觉上是同一条悬浮胶囊，但没有系统级的背景折射。
            <View
              style={[
                styles.glassBar,
                {
                  borderRadius: TAB_BAR_RADIUS,
                  backgroundColor: barBackdropColor,
                  ...CONTINUOUS_CORNER,
                },
              ]}
            />
          )}
        </View>
        <Animated.View
          pointerEvents="none"
          style={[styles.glassShell, dockPulseStyle]}
        >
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
                styles.pillFrost,
                {
                  top: layout.innerPadding,
                  width: layout.pillWidth,
                  height: layout.pillHeight,
                  borderRadius: layout.pillHeight / 2,
                  ...CONTINUOUS_CORNER,
                },
                pillFrostStyle,
              ]}
            >
              <LinearGradient
                pointerEvents="none"
                colors={pillFrostColors}
                start={GLASS_SHEEN_GRADIENT.start}
                end={GLASS_SHEEN_GRADIENT.end}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ) : null}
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
        </Animated.View>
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
                  hoveredIndex={hoveredIndex}
                  onAccessibilityActivate={() => selectTab(index)}
                />
              );
            })}
          </View>
        </GestureDetector>
      </View>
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
  glassShell: {
    ...ABSOLUTE_FILL,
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
  pillFrost: {
    position: 'absolute',
    left: 0,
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
  labelRest: {
    fontSize: 12.5 * LIQUID_TAB_ITEM.restScale,
  },
});