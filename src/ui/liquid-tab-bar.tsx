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
  useSharedValue,
  withSequence,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, Mask, Path, Rect } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import {
  LIQUID_TAB_BAR,
  computeLiquidTabLayout,
  lensDragStretch,
  tabIndexFromProgress,
  tabIndexFromX,
  tabProgressFromX,
  tabTintAmount,
} from '../core/tabBarGlass';
import { CONTINUOUS_CORNER } from '../tokens';
import { useAppTheme } from './theme';

const TAB_BAR_RADIUS = LIQUID_TAB_BAR.height / 2;
const LENS_GRAB_SCALE_X = 1.03;
const LENS_GRAB_SCALE_Y = 1.02;
const LENS_SPRING = {
  damping: 20,
  stiffness: 265,
  mass: 0.72,
} as const;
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
        <Svg width={22} height={20.5} viewBox="0 0 44 40">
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
      <Svg width={22} height={20.5} viewBox="0 0 44 40">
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
      <Svg width={23} height={23} viewBox="0 0 56 56">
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
        <Svg width={19} height={22} viewBox="0 0 44 52">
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
      <Svg width={19} height={22} viewBox="0 0 44 52">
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
      <Svg width={18} height={21} viewBox="0 0 44 48">
        <Circle cx={22} cy={12} r={9.8} fill={color} />
        <Rect x={4} y={29} width={36} height={17} rx={8.5} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={18} height={21} viewBox="0 0 44 48">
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
  progress,
  pressedIndex,
  onAccessibilityActivate,
}: {
  index: number;
  label: string;
  glyph: GlyphName;
  active: boolean;
  dark: boolean;
  primaryColor: string;
  progress: SharedValue<number>;
  pressedIndex: SharedValue<number>;
  onAccessibilityActivate: () => void;
}) {
  // 深色态对照 Trancy 截图：选中图标与文字为白色、未选中图标为半透明白；
  // 浅色态沿用当前主题色作为选中强调色，未选中图标深灰、文字黑色。
  const activeColor = dark ? '#FFFFFF' : primaryColor;
  const inactiveColor = dark
    ? 'rgba(255,255,255,0.58)'
    : 'rgba(60,60,67,0.78)';
  const activeLabelColor = dark ? '#FFFFFF' : primaryColor;
  const inactiveLabelColor = dark
    ? 'rgba(255,255,255,0.94)'
    : 'rgba(0,0,0,0.92)';

  const iconWrapStyle = useAnimatedStyle(() => {
    const tint = tabTintAmount(progress.value, index);
    const pressed = pressedIndex.value === index ? 1 : 0;
    return {
      transform: [{ scale: 1 + tint * 0.06 - pressed * 0.09 }],
    };
  });
  const activeLayerStyle = useAnimatedStyle(() => ({
    opacity: tabTintAmount(progress.value, index),
  }));
  const inactiveLayerStyle = useAnimatedStyle(() => ({
    opacity: 1 - tabTintAmount(progress.value, index),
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
      <Animated.View style={[styles.iconBox, iconWrapStyle]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, inactiveLayerStyle]}
        >
          <LiquidTabGlyph name={glyph} active={false} color={inactiveColor} />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.glyphLayer, activeLayerStyle]}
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
            inactiveLayerStyle,
          ]}
        >
          {label}
        </Animated.Text>
        <Animated.Text
          numberOfLines={1}
          style={[styles.label, { color: activeLabelColor }, activeLayerStyle]}
        >
          {label}
        </Animated.Text>
      </View>
    </View>
  );
}

/**
 * iOS 26+ 液态玻璃悬浮底栏。
 * 外层使用系统 GlassView，内层是跟手拖动并把图标/文字染色连续托管的选中透镜：
 * 横向划过整条 Dock 时透镜贴着手指移动、按速度轻微拉伸，经过槽位中点给一次轻触反馈，
 * 松手按最近槽位弹簧吸附并切换 Tab；点击任意热区也会以同样的弹簧过渡到目标 Tab。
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

  const lensProgress = useSharedValue(state.index);
  const lensScaleX = useSharedValue(1);
  const lensScaleY = useSharedValue(1);
  const pressedIndex = useSharedValue(-1);
  const dragging = useSharedValue(0);
  const lastHapticIndex = useSharedValue(state.index);
  const activeIndexSv = useSharedValue(state.index);
  const pendingTargetRef = useRef<number | null>(null);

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
    if (dragging.value === 1) return;
    if (pendingTargetRef.current === state.index) {
      pendingTargetRef.current = null;
      return;
    }
    lensProgress.value = withSpring(state.index, LENS_SPRING);
  }, [activeIndexSv, dragging, lensProgress, state.index]);

  const selectTab = useCallback(
    (index: number) => {
      const safeIndex = Math.min(
        Math.max(Math.round(index), 0),
        Math.max(0, state.routes.length - 1)
      );
      const route = state.routes[safeIndex];
      if (!route) return;
      const focused = safeIndex === state.index;

      if (focused) {
        // 重复点击当前 Tab：透镜轻弹一下作为反馈，同时仍派发 tabPress。
        lensScaleX.value = withSequence(
          withSpring(1.055, { damping: 18, stiffness: 320, mass: 0.5 }),
          withSpring(1, LENS_SPRING)
        );
        lensScaleY.value = withSequence(
          withSpring(1.035, { damping: 18, stiffness: 320, mass: 0.5 }),
          withSpring(1, LENS_SPRING)
        );
      } else {
        pendingTargetRef.current = safeIndex;
        lensProgress.value = withSpring(safeIndex, LENS_SPRING);
        lensScaleX.value = withSpring(1, LENS_SPRING);
        lensScaleY.value = withSpring(1, LENS_SPRING);
      }

      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) {
        navigateToTab(route.key);
      }
      selectionHaptic();
    },
    [
      emitter,
      lensProgress,
      lensScaleX,
      lensScaleY,
      navigateToTab,
      state.index,
      state.routes,
    ]
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(6)
      .maxPointers(1)
      .shouldCancelWhenOutside(false)
      .onBegin((event) => {
        pressedIndex.value = tabIndexFromX(
          event.x,
          barWidth,
          routeCount
        );
      })
      .onStart((event) => {
        dragging.value = 1;
        const progress = tabProgressFromX(event.x, barWidth, routeCount);
        lensProgress.value = progress;
        lastHapticIndex.value = tabIndexFromProgress(progress, routeCount);
        lensScaleX.value = withSpring(LENS_GRAB_SCALE_X, {
          damping: 18,
          stiffness: 280,
          mass: 0.55,
        });
        lensScaleY.value = withSpring(LENS_GRAB_SCALE_Y, {
          damping: 18,
          stiffness: 280,
          mass: 0.55,
        });
      })
      .onUpdate((event) => {
        const progress = tabProgressFromX(event.x, barWidth, routeCount);
        lensProgress.value = progress;
        // 透镜滑到两槽位正中时横向微拉、纵向微收，停住时形态也稳定，
        // 松手吸附到最近槽位后回弹，做出液态透镜被拖拽的形态。
        const stretch = lensDragStretch(progress);
        lensScaleX.value =
          LENS_GRAB_SCALE_X + stretch * LIQUID_TAB_BAR.maxDragStretch;
        lensScaleY.value =
          LENS_GRAB_SCALE_Y - stretch * LIQUID_TAB_BAR.maxDragSquash;
        pressedIndex.value = tabIndexFromX(
          event.x,
          barWidth,
          routeCount
        );
        const nearest = tabIndexFromProgress(progress, routeCount);
        if (nearest !== lastHapticIndex.value) {
          lastHapticIndex.value = nearest;
          scheduleOnRN(selectionHaptic);
        }
      })
      .onEnd((_event, success) => {
        if (!success) return;
        const target = tabIndexFromProgress(
          lensProgress.value,
          routeCount
        );
        lensProgress.value = withSpring(target, LENS_SPRING);
        lensScaleX.value = withSpring(1, LENS_SPRING);
        lensScaleY.value = withSpring(1, LENS_SPRING);
        scheduleOnRN(selectTab, target);
      })
      .onFinalize((_event, success) => {
        if (!success && dragging.value === 1) {
          // 手势被系统中断（来电、返回手势等）：退回当前选中的 Tab。
          lensProgress.value = withSpring(
            activeIndexSv.value,
            LENS_SPRING
          );
          lensScaleX.value = withSpring(1, LENS_SPRING);
          lensScaleY.value = withSpring(1, LENS_SPRING);
        }
        dragging.value = 0;
        pressedIndex.value = -1;
      });

    const tap = Gesture.Tap()
      .maxDuration(320)
      .maxDistance(10)
      .onBegin((event) => {
        pressedIndex.value = tabIndexFromX(
          event.x,
          barWidth,
          routeCount
        );
      })
      .onEnd((event, success) => {
        if (!success) return;
        const target = tabIndexFromX(event.x, barWidth, routeCount);
        scheduleOnRN(selectTab, target);
      })
      .onFinalize(() => {
        pressedIndex.value = -1;
      });

    // 纵向位移不抢手势：横向拖过阈值由 Pan 接管，轻点由 Tap 接管。
    return Gesture.Exclusive(pan, tap);
  }, [
    activeIndexSv,
    barWidth,
    dragging,
    lastHapticIndex,
    lensProgress,
    lensScaleX,
    lensScaleY,
    pressedIndex,
    routeCount,
    selectTab,
  ]);

  const lensStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: lensProgress.value * layout.cellWidth },
      { scaleX: lensScaleX.value },
      { scaleY: lensScaleY.value },
    ],
  }));

  if (keyboardVisible || routeCount === 0) return null;

  const lensColors = dark
    ? (['rgba(255,255,255,0.20)', 'rgba(255,255,255,0.06)'] as const)
    : (['rgba(255,255,255,0.62)', 'rgba(255,255,255,0.32)'] as const);
  const lensBorderColor = dark
    ? 'rgba(255,255,255,0.28)'
    : 'rgba(255,255,255,0.92)';
  const outerSheenColors = dark
    ? ([
        'rgba(255,255,255,0.16)',
        'rgba(255,255,255,0.02)',
        'rgba(255,255,255,0.07)',
      ] as const)
    : ([
        'rgba(255,255,255,0.58)',
        'rgba(255,255,255,0.10)',
        'rgba(255,255,255,0.42)',
      ] as const);
  const outerBorderColor = dark
    ? 'rgba(255,255,255,0.15)'
    : 'rgba(255,255,255,0.72)';

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom }]}>
      <GestureDetector gesture={gesture}>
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
          <GlassView
            glassEffectStyle="regular"
            colorScheme={dark ? 'dark' : 'light'}
            pointerEvents="none"
            style={[
              styles.glass,
              {
                borderRadius: TAB_BAR_RADIUS,
                ...CONTINUOUS_CORNER,
              },
            ]}
          />
          <View
            pointerEvents="box-none"
            style={[
              styles.clip,
              {
                borderRadius: TAB_BAR_RADIUS,
                ...CONTINUOUS_CORNER,
              },
            ]}
          >
            <LinearGradient
              pointerEvents="none"
              colors={outerSheenColors}
              start={GLASS_SHEEN_GRADIENT.start}
              end={GLASS_SHEEN_GRADIENT.end}
              style={[
                styles.sheen,
                { borderRadius: TAB_BAR_RADIUS },
              ]}
            />
            {layout.lensWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.lens,
                  {
                    left: layout.lensLeft,
                    top: layout.innerPadding,
                    width: layout.lensWidth,
                    height: layout.lensHeight,
                    borderRadius: layout.lensHeight / 2,
                  },
                  lensStyle,
                ]}
              >
                <LinearGradient
                  colors={lensColors}
                  start={{ x: 0.15, y: 0 }}
                  end={{ x: 0.85, y: 1 }}
                  style={[
                    styles.lensFill,
                    { borderRadius: layout.lensHeight / 2 },
                  ]}
                />
                <View
                  style={[
                    styles.lensBorder,
                    {
                      borderRadius: layout.lensHeight / 2,
                      borderColor: lensBorderColor,
                    },
                  ]}
                />
              </Animated.View>
            ) : null}
            <View
              pointerEvents="none"
              style={[
                styles.outerBorder,
                {
                  borderRadius: TAB_BAR_RADIUS,
                  borderColor: outerBorderColor,
                },
              ]}
            />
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
                    progress={lensProgress}
                    pressedIndex={pressedIndex}
                    onAccessibilityActivate={() => selectTab(index)}
                  />
                );
              })}
            </View>
          </View>
        </View>
      </GestureDetector>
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
  glass: {
    ...ABSOLUTE_FILL,
  },
  clip: {
    ...ABSOLUTE_FILL,
    overflow: 'hidden',
  },
  lens: {
    position: 'absolute',
  },
  lensFill: {
    ...ABSOLUTE_FILL,
  },
  lensBorder: {
    ...ABSOLUTE_FILL,
    borderWidth: 1,
  },
  sheen: {
    ...ABSOLUTE_FILL,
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
    paddingTop: 3,
  },
  item: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 24,
    height: 24,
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
    height: 15,
    marginTop: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...ABSOLUTE_FILL,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.1,
    textAlign: 'center',
    includeFontPadding: false,
  },
});