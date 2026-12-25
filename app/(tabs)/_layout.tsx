import { Tabs, router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useAppStore } from '../../src/core/store';
import { RADIUS, RIPPLE } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { useAppTheme } from '../../src/ui/theme';
import { useI18n } from '../../src/ui/use-i18n';
import { usePressRippleGate } from '../../src/ui/usePressRippleGate';

/**
 * iOS 26 切 Tab 闪退的最终结论（2026-12-25，五轮真机二分）：
 * 只要用 `tabBar={...}` 整条替换掉 tabBar，点非首页 Tab 就会杀进程；
 * 玻璃逐帧动画、GlassContainer、fade 转场、原生 GlassView、RNGH 手势、
 * scheduleOnRN 跨线程导航、iOS 触感都已被单独排除。
 *
 * 外观口径（用户 2026-12-25 确认）：要 iOS 26 自带的液态玻璃底栏。
 * JS 版 Tabs（React Navigation bottom-tabs）是 JS 自绘的条，系统永远不会
 * 给它套 Liquid Glass，只能自己模拟玻璃（此前已因观感被否）。
 * 所以 iOS 改用 expo-router 的 NativeTabs：底栏是原生 UITabBar，
 * iOS 26 上由系统绘制玻璃背景（expo-router 文档明确 backgroundColor /
 * blurEffect 在 iOS 26 无效，因为系统接管），iOS 26 以下自动退化为传统原生条。
 * Android 保持原样：JS Tabs + 主题底色 + 自定义胶囊按钮与水波纹。
 */

/**
 * iOS 原生底栏图标（模板图，由 scripts/gen-ios-tab-icons.mjs 生成）。
 *
 * 为什么要自备位图：UITabBar 的图标尺寸由 UIKit 固定，expo-router 只对 Android
 * 暴露了 tabBarItemIconSize，iOS 没有任何尺寸参数。用户要"四个图标稍微缩小"，
 * 只能用 24pt（@3x=72px）的模板图替代系统符号：苹果系统图标约 25~27pt，
 * 24pt 画布扣掉留边后视觉小一档，同时 renderingMode="template" 仍由系统按
 * 选中态着色，玻璃条本身的材质不受影响。
 *
 * 造型与 Android 的 TabGlyph 同一套路径，双端观感一致。
 */
const IOS_TAB_ICONS = {
  index: {
    default: require('../../assets/images/tab-native/videos.png'),
    selected: require('../../assets/images/tab-native/videos-active.png'),
  },
  podcast: {
    default: require('../../assets/images/tab-native/podcast.png'),
    selected: require('../../assets/images/tab-native/podcast.png'),
  },
  learning: {
    default: require('../../assets/images/tab-native/learning.png'),
    selected: require('../../assets/images/tab-native/learning-active.png'),
  },
  me: {
    default: require('../../assets/images/tab-native/me.png'),
    selected: require('../../assets/images/tab-native/me-active.png'),
  },
} as const;

type TabAnimValues = {
  pressScale: SharedValue<number>;
  selectScale: SharedValue<number>;
  appear: SharedValue<number>;
};

const TabAnimContext = createContext<TabAnimValues | null>(null);

function TabGlyph({
  name,
  focused,
  color,
  backdrop,
}: {
  name: string;
  focused: boolean;
  color: string;
  backdrop: string;
}) {
  // 按 Trancy 竞品底部 Tab 截图实测比例（2.75x 密度）复刻图标造型。
  if (name === 'index') {
    return (
      <Svg width={20.4} height={16} viewBox="0 0 56 44">
        {focused ? (
          <>
            <Rect x={0} y={0} width={56} height={44} rx={6} fill={color} />
            <Path
              d="M22 11.5 L37.5 22 L22 32.5 Z"
              fill={backdrop}
              stroke={backdrop}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <Rect
              x={3}
              y={3}
              width={50}
              height={38}
              rx={4.5}
              fill="none"
              stroke={color}
              strokeWidth={6}
            />
            <Path
              d="M22 11.5 L37.5 22 L22 32.5 Z"
              fill={color}
              stroke={color}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
          </>
        )}
      </Svg>
    );
  }
  if (name === 'podcast') {
    return (
      <Svg width={20.4} height={20.4} viewBox="0 0 56 56">
        <Path
          d="M10.32 45.68 A25 25 0 1 1 45.68 45.68"
          fill="none"
          stroke={color}
          strokeWidth={6}
          strokeLinecap="round"
        />
        <Path
          d="M18.81 37.19 A13 13 0 1 1 37.19 37.19"
          fill="none"
          stroke={color}
          strokeWidth={6}
          strokeLinecap="round"
        />
        <Circle cx={28} cy={28} r={6} fill={color} />
        <Path
          d="M28 28 L28 52"
          fill="none"
          stroke={color}
          strokeWidth={6}
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (name === 'learning') {
    return (
      <Svg width={21.45} height={17.45} viewBox="0 0 59 48">
        {focused ? (
          <>
            <Path
              d="M11 25 L27.5 34 L44 25 L46.5 26.5 Q47 27 47 30 L47 35 Q47 37 45.5 38.5 L29.5 46.7 Q27.5 47.8 25.5 46.7 L9.5 38.5 Q8 37 8 35 L8 30 Q8 27 9.5 26 Z"
              fill={color}
            />
            <Path
              d="M27.5 3 L52 15 L27.5 28 L3 15 Z"
              fill={color}
              stroke={color}
              strokeWidth={6}
              strokeLinejoin="round"
            />
            <Path
              d="M52 15 L55 18 L55 34"
              fill="none"
              stroke={color}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <Path
              d="M27.5 3 L52 15 L27.5 28 L3 15 Z"
              fill="none"
              stroke={color}
              strokeWidth={6}
              strokeLinejoin="round"
            />
            <Path
              d="M11 22 L11 35 L27.5 44.5 L44 35 L44 22"
              fill="none"
              stroke={color}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M52 15 L55 18 L55 34"
              fill="none"
              stroke={color}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
      </Svg>
    );
  }
  return (
    <Svg width={16} height={16} viewBox="0 0 44 44">
      {focused ? (
        <>
          <Circle cx={22} cy={11} r={11} fill={color} />
          <Path
            d="M2 43 Q0 43 0 41 L0 35.5 C0 28.5 9.5 24 22 24 C34.5 24 44 28.5 44 35.5 L44 41 Q44 43 42 43 Z"
            fill={color}
          />
        </>
      ) : (
        <>
          <Circle cx={22} cy={11} r={8} fill="none" stroke={color} strokeWidth={6} />
          <Path
            d="M3 40 L3 36 C3 29.5 9.5 27 22 27 C34.5 27 41 29.5 41 36 L41 40 Z"
            fill="none"
            stroke={color}
            strokeWidth={6}
            strokeLinejoin="round"
          />
        </>
      )}
    </Svg>
  );
}

/**
 * 底栏图标（仅 Android 走这里）：选中态在图标背后加主题胶囊。
 */
function TabIcon({
  name,
  focused,
}: {
  name: string;
  focused: boolean;
}) {
  const theme = useAppTheme();
  const anim = useContext(TabAnimContext);
  const focusedBackdrop = theme.colors.primarySoft;
  const glyphStyle = useAnimatedStyle(() => {
    if (!anim) return {};
    return {
      transform: [{ scale: anim.pressScale.value * anim.selectScale.value }],
      opacity: focused ? anim.appear.value : 1,
    };
  });

  return (
    <View
      style={[
        styles.iconWrap,
        focused && { backgroundColor: focusedBackdrop },
      ]}
    >
      <Reanimated.View style={glyphStyle}>
        <TabGlyph
          name={name}
          focused={focused}
          color={focused ? theme.colors.tabIconActive : theme.colors.textSecondary}
          backdrop={focusedBackdrop}
        />
      </Reanimated.View>
    </View>
  );
}

function TabBarButton(props: any) {
  const {
    children,
    style,
    onPress,
    android_ripple: _androidRipple,
    ...rest
  } = props;
  const theme = useAppTheme();
  const selected = Boolean(props['aria-selected']);
  const pressScale = useSharedValue(1);
  const selectScale = useSharedValue(1);
  const appear = useSharedValue(1);
  const mounted = useRef(false);
  const pressHeldRef = useRef(false);
  const rippleVisibleRef = useRef(false);
  const rippleX = useSharedValue((TAB_CAPSULE_WIDTH - TAB_RIPPLE_SIZE) / 2);
  const rippleY = useSharedValue((TAB_CAPSULE_HEIGHT - TAB_RIPPLE_SIZE) / 2);
  const rippleScale = useSharedValue(0);
  const rippleOpacity = useSharedValue(0);
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: rippleOpacity.value,
    transform: [
      { translateX: rippleX.value },
      { translateY: rippleY.value },
      { scale: rippleScale.value },
    ],
  }));

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (selected) {
      // 切换选中：图标轻微回弹 + 淡入，胶囊底保持不动，避免整条 Tab 晃动。
      selectScale.value = 0.84;
      appear.value = 0.35;
      selectScale.value = withSpring(1, {
        damping: 10,
        stiffness: 300,
        mass: 0.55,
      });
      appear.value = withTiming(1, {
        duration: 160,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      selectScale.value = withTiming(1, { duration: 100 });
      appear.value = 1;
    }
  }, [selected, selectScale, appear]);

  const fadeRipple = () => {
    if (!rippleVisibleRef.current) return;
    rippleVisibleRef.current = false;
    rippleOpacity.value = withTiming(0, {
      duration: RIPPLE.fadeDuration,
      easing: Easing.out(Easing.quad),
    });
  };

  const rippleGate = usePressRippleGate({
    delay: RIPPLE.pressDelay,
    slop: RIPPLE.moveSlop,
    onTrigger: () => {
      rippleVisibleRef.current = true;
      rippleOpacity.value = 0;
      rippleScale.value = 0;
      // 整块 Tab 都是点击热区，但视觉水波纹固定在图标胶囊中心扩散，
      // 避免点在热区边缘时波纹从胶囊外侧起跳、只露出被裁掉的一小段圆弧。
      rippleX.value = (TAB_CAPSULE_WIDTH - TAB_RIPPLE_SIZE) / 2;
      rippleY.value = (TAB_CAPSULE_HEIGHT - TAB_RIPPLE_SIZE) / 2;
      rippleScale.value = 0.2;
      rippleOpacity.value = 1;
      rippleScale.value = withTiming(1, {
        duration: Math.min(RIPPLE.duration, 96),
        easing: Easing.out(Easing.cubic),
      });
    },
    onMoveCancel: fadeRipple,
  });

  useEffect(() => {
    return () => {
      rippleVisibleRef.current = false;
    };
  }, []);

  const releasePress = () => {
    if (!pressHeldRef.current) return;
    pressHeldRef.current = false;
    pressScale.value = withSpring(1, {
      damping: 12,
      stiffness: 320,
      mass: 0.5,
    });
    rippleGate.handlePressOut();
    fadeRipple();
  };

  const handlePressIn = (event: Parameters<typeof rippleGate.handlePressIn>[0]) => {
    pressHeldRef.current = true;
    pressScale.value = withTiming(0.86, {
      duration: 90,
      easing: Easing.out(Easing.quad),
    });
    rippleGate.handlePressIn(event);
  };

  const handlePressOut = () => {
    releasePress();
  };

  const animValue = useMemo(
    () => ({ pressScale, selectScale, appear }),
    [pressScale, selectScale, appear]
  );
  const rippleColor = theme.dark ? RIPPLE.surfaceDark : RIPPLE.surfaceLight;

  return (
    <TabAnimContext.Provider value={animValue}>
      <AppPressable
        {...rest}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressMove={rippleGate.handlePressMove}
        onPressOut={handlePressOut}
        // 原生触摸事件先于 Pressable 延后的 onPressOut 到达：
        // 抬手/系统取消时立即收起波纹与按压缩放，移动时立即参与滑动取消判定。
        onTouchMove={rippleGate.handlePressMove}
        onTouchEnd={releasePress}
        onTouchCancel={releasePress}
        // 关闭组件级水波纹，改由内部胶囊独立绘制；整块 Tab 热区仍负责点击。
        feedback="none"
        accessibilityRole="tab"
        style={[style, styles.tabButton]}
      >
        {children}
        <View pointerEvents="none" style={styles.tabRippleLayer}>
          <View style={styles.tabRippleClip}>
            <Reanimated.View
              style={[
                styles.tabRipple,
                { backgroundColor: rippleColor },
                rippleStyle,
              ]}
            />
          </View>
        </View>
      </AppPressable>
    </TabAnimContext.Provider>
  );
}

export default function TabLayout() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const hydrated = useAppStore((state) => state.hydrated);
  const defaultTab = useAppStore((state) => state.settings.defaultTab);
  const routedRef = useRef(false);

  useEffect(() => {
    if (!hydrated || routedRef.current) return;
    routedRef.current = true;
    if (defaultTab === 'video') return;
    const timer = setTimeout(() => {
      router.replace(`/(tabs)/${defaultTab}` as any);
    }, 30);
    return () => clearTimeout(timer);
  }, [defaultTab, hydrated]);

  const regularTabBarStyle: ViewStyle = {
    position: 'absolute',
    left: 0,
    right: 0,
    // 向下多伸 2dp，避免高度取整导致底栏与屏幕最底部之间露出 1px 缝隙；
    // 高度与 paddingBottom 同步 +2，内容位置保持不变。
    bottom: -2,
    height: 64 + insets.bottom + 2,
    borderRadius: 0,
    backgroundColor: theme.colors.tabBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    paddingBottom: insets.bottom + 2,
    paddingTop: 0,
    elevation: 0,
    shadowOpacity: 0,
  };

  /**
   * iOS：走原生 UITabBar（NativeTabs）。iOS 26 上系统给这条 bar 套 Liquid Glass，
   * 悬浮、分组、按压高亮都由系统画；iOS 26 以下自动是传统原生条。
   * 这里只提供四个路由、图标与文案，不碰背景/材质/高度。
   * 图标用 24pt 模板图（见 IOS_TAB_ICONS），比系统默认符号小一档。
   */
  if (Platform.OS === 'ios') {
    return (
      <NativeTabs
        tintColor={theme.colors.primary}
        iconColor={{
          default: theme.colors.textSecondary,
          selected: theme.colors.primary,
        }}
        /**
         * 原生 Tab 容器默认刷 UIKit 的 systemBackground（深色=纯黑、浅色=纯白），
         * 这块不透明底会把 App 的根背景整个盖住：首页注册的顶部氛围光（靛蓝渐变）
         * 在首屏看不见，只剩一片死黑/死白；往上滑时是首页自己用 ambient.top 画的
         * 吸顶遮罩，于是才会「滑到搜索栏固定才出现蓝色」。
         * 置透明与 Android 侧 sceneStyle: transparent 对齐，氛围光重新透出来。
         */
        unstable_nativeProps={{
          nativeContainerStyle: { backgroundColor: 'transparent' },
        }}
      >
        {/*
          首页的标题/搜索栏/列表头竖向位置全部由 JS 算好（listTopPadding 里已含 insets.top），
          但 native tabs 会强制把第一个滚动视图的 contentInsetAdjustmentBehavior 改成 automatic
          （react-native-screens/ios/helpers/scroll-view/RNSScrollViewHelper.mm），
          iOS 于是在列表顶部又叠了一层安全区内边距，搜索栏和头像之间凭空多出一段空白。
          关掉自动内边距，竖向口径交回 JS，和 Android 保持一致。
        */}
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon src={IOS_TAB_ICONS.index} renderingMode="template" />
          <NativeTabs.Trigger.Label>{t('tab.videos')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="podcast">
          <NativeTabs.Trigger.Icon src={IOS_TAB_ICONS.podcast} renderingMode="template" />
          <NativeTabs.Trigger.Label>{t('tab.podcast')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="learning">
          <NativeTabs.Trigger.Icon src={IOS_TAB_ICONS.learning} renderingMode="template" />
          <NativeTabs.Trigger.Label>{t('tab.learning')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="me">
          <NativeTabs.Trigger.Icon src={IOS_TAB_ICONS.me} renderingMode="template" />
          <NativeTabs.Trigger.Label>{t('tab.me')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
        animation: 'fade',
        tabBarShowLabel: true,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textSecondary,
        tabBarStyle: regularTabBarStyle,
        tabBarItemStyle: { height: 60 },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          letterSpacing: 0.1,
          marginTop: 6,
        },
        tabBarIconStyle: { marginTop: 0 },
        tabBarButton: (props) => <TabBarButton {...props} />,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab.videos'),
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="index" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="podcast"
        options={{
          title: t('tab.podcast'),
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="podcast" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="learning"
        options={{
          title: t('tab.learning'),
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="learning" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: t('tab.me'),
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="me" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}

const TAB_CAPSULE_WIDTH = 56;
const TAB_CAPSULE_HEIGHT = 32;
const TAB_CAPSULE_TOP = 7.5;
const TAB_RIPPLE_SIZE = 72;

const styles = StyleSheet.create({
  tabButton: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    alignSelf: 'stretch',
    alignItems: 'center',
    borderRadius: RADIUS.control,
    justifyContent: 'flex-start',
    paddingTop: TAB_CAPSULE_TOP,
  },
  iconWrap: {
    width: TAB_CAPSULE_WIDTH,
    height: TAB_CAPSULE_HEIGHT,
    borderRadius: TAB_CAPSULE_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRippleLayer: {
    position: 'absolute',
    top: TAB_CAPSULE_TOP,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  tabRippleClip: {
    width: TAB_CAPSULE_WIDTH,
    height: TAB_CAPSULE_HEIGHT,
    borderRadius: TAB_CAPSULE_HEIGHT / 2,
    overflow: 'hidden',
  },
  tabRipple: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: TAB_RIPPLE_SIZE,
    height: TAB_RIPPLE_SIZE,
    borderRadius: TAB_RIPPLE_SIZE / 2,
  },
});
