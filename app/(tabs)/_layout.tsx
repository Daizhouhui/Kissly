import { Tabs, router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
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

function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const theme = useAppTheme();
  const anim = useContext(TabAnimContext);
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
        focused && { backgroundColor: theme.colors.primarySoft },
      ]}
    >
      <Reanimated.View style={glyphStyle}>
        <TabGlyph
          name={name}
          focused={focused}
          color={focused ? theme.colors.tabIconActive : theme.colors.textSecondary}
          backdrop={theme.colors.primarySoft}
        />
      </Reanimated.View>
    </View>
  );
}

function TabBarButton(props: any) {
  const { children, style, onPress, ...rest } = props;
  const theme = useAppTheme();
  const selected = Boolean(props['aria-selected']);
  const pressScale = useSharedValue(1);
  const selectScale = useSharedValue(1);
  const appear = useSharedValue(1);
  const mounted = useRef(false);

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

  const handlePressIn = () => {
    pressScale.value = withTiming(0.86, {
      duration: 90,
      easing: Easing.out(Easing.quad),
    });
  };

  const handlePressOut = () => {
    pressScale.value = withSpring(1, {
      damping: 12,
      stiffness: 320,
      mass: 0.5,
    });
  };

  const animValue = useMemo(
    () => ({ pressScale, selectScale, appear }),
    [pressScale, selectScale, appear]
  );
  const androidRipple = (props as any).android_ripple;
  const rippleColor = theme.dark ? RIPPLE.surfaceDark : RIPPLE.surfaceLight;

  return (
    <TabAnimContext.Provider value={animValue}>
      <AppPressable
        {...rest}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        android_ripple={{
          ...(androidRipple ?? {}),
          borderless: androidRipple?.borderless ?? true,
          color: rippleColor,
        }}
        // Android 沿用原生无边界圆形水波纹，仅显式指定深浅主题颜色；
        // iOS 没有原生水波纹，回退到统一的胶囊形自绘水波纹。
        feedback={Platform.OS === 'ios' ? 'ripple' : 'none'}
        tone="surface"
        radius={RADIUS.pill}
        accessibilityRole="tab"
        style={[style, styles.tabButton]}
      >
        {children}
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

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textSecondary,
        tabBarStyle: {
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
        },
        tabBarItemStyle: {
          height: 60,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          letterSpacing: 0.1,
          marginTop: 6,
        },
        tabBarIconStyle: {
          marginTop: 0,
        },
        tabBarButton: (props) => <TabBarButton {...props} />,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab.videos'),
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="index" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="podcast"
        options={{
          title: t('tab.podcast'),
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="podcast" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="learning"
        options={{
          title: t('tab.learning'),
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="learning" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: t('tab.me'),
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="me" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabButton: {
    flex: 1,
    alignItems: 'center',
    borderRadius: RADIUS.control,
    justifyContent: 'flex-start',
    paddingTop: 7.5,
  },
  iconWrap: {
    width: 56,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
