import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated as RNAnimated,
  Easing as LayoutEasing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Reanimated, {
  Easing as ReanimatedEasing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useAppStore } from '../core/store';
import type { BackgroundStyle, ThemeAccent } from '../core/types';
import { getAmbientGradient, ThemeMode } from '../themePalette';
import { useAppTheme } from './theme';

/**
 * 根背景系统：整个 App 共用一层背景，所有页面内容透明叠在上面。
 * - 浅色基底 #F7F6FB、深色基底 #0C0B11（Trancy 实测同款）；
 * - 页面可注册顶部氛围光；首页根据列表滚动在 UI 线程直接衰减到纯底色；
 * - 切换浅色/深色/主题色时旧背景与新背景交叉淡入，页面内容不需要各自重绘背景。
 */

export type AmbientConfig = {
  /** 首页列表滚动值；未提供时氛围光保持静止 */
  scrollY?: SharedValue<number>;
  /** 滚动到该距离时氛围光完全退回基础底色 */
  fadeDistance?: SharedValue<number>;
};

type RegisterFn = (id: symbol, config: AmbientConfig | null) => void;

const RootBackgroundContext = createContext<RegisterFn | null>(null);

type ThemeSnapshot = {
  mode: ThemeMode;
  accent: ThemeAccent;
  bgStyle: BackgroundStyle;
};

type LayersProps = ThemeSnapshot & {
  ambient: AmbientConfig | null;
  active: boolean;
};

function BackgroundLayers({
  mode,
  accent,
  bgStyle,
  ambient,
  active,
}: LayersProps) {
  const { height } = useWindowDimensions();
  const colors = useMemo(
    () => getAmbientGradient(mode, accent, bgStyle),
    [mode, accent, bgStyle]
  );
  const activeSv = useSharedValue(active ? 1 : 0);
  const scrollY = ambient?.scrollY;
  const fadeDistance = ambient?.fadeDistance;

  useEffect(() => {
    activeSv.value = withTiming(active ? 1 : 0, {
      duration: 240,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    });
  }, [active, activeSv]);

  const ambientStyle = useAnimatedStyle(() => {
    let progress = 1;
    if (scrollY && fadeDistance) {
      progress =
        1 - Math.min(1, Math.max(0, scrollY.value / Math.max(1, fadeDistance.value)));
    }
    return { opacity: activeSv.value * progress };
  }, [activeSv, scrollY, fadeDistance]);

  const hasGradient = ambient !== null || active;
  const ambientHeight = Math.max(360, height * colors.heightRatio);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.base }]}>
      {hasGradient ? (
        <Reanimated.View
          pointerEvents="none"
          style={[styles.ambient, { height: ambientHeight }, ambientStyle]}
        >
          <LinearGradient
            colors={[colors.top, colors.mid, colors.base]}
            locations={[0, 0.58, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Reanimated.View>
      ) : null}
    </View>
  );
}

export function RootBackgroundProvider({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  const bgStyle = useAppStore((state) => state.settings.bgStyle);
  const current: ThemeSnapshot = useMemo(
    () => ({ mode: theme.mode, accent: theme.accent, bgStyle }),
    [theme.mode, theme.accent, bgStyle]
  );
  const currentKey = `${current.mode}:${current.accent}:${current.bgStyle}`;
  const currentRef = useRef(current);
  const [previous, setPrevious] = useState<ThemeSnapshot | null>(null);
  const [hasEntered, setHasEntered] = useState(false);
  const transition = useRef(new RNAnimated.Value(1)).current;

  useEffect(() => {
    if (currentRef.current === current || !hasEntered) {
      currentRef.current = current;
      if (!hasEntered) setHasEntered(true);
      return;
    }
    const prev = currentRef.current;
    currentRef.current = current;
    setPrevious(prev);
    transition.setValue(0);
    RNAnimated.timing(transition, {
      toValue: 1,
      duration: 320,
      easing: LayoutEasing.out(LayoutEasing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setPrevious(null);
    });
  }, [current, currentKey, hasEntered, transition]);

  const [ambient, setAmbient] = useState<AmbientConfig | null>(null);
  const [ambientActive, setAmbientActive] = useState(false);
  const ownerRef = useRef<symbol | null>(null);

  const register = useCallback<RegisterFn>((id, config) => {
    if (!config) {
      if (ownerRef.current === id) {
        ownerRef.current = null;
        setAmbientActive(false);
      }
      return;
    }
    ownerRef.current = id;
    setAmbient(config);
    setAmbientActive(true);
  }, []);

  return (
    <RootBackgroundContext.Provider value={register}>
      <View style={styles.root}>
        {previous ? (
          <BackgroundLayers
            {...previous}
            ambient={ambient}
            active={ambientActive}
          />
        ) : null}
        <RNAnimated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { opacity: previous ? transition : 1 },
          ]}
        >
          <BackgroundLayers
            {...current}
            ambient={ambient}
            active={ambientActive}
          />
        </RNAnimated.View>
        <View style={styles.content}>{children}</View>
      </View>
    </RootBackgroundContext.Provider>
  );
}

/**
 * 页面注册顶部氛围光：聚焦时生效，离开时淡出回到纯基底。
 * 不调用该 Hook 的页面默认就是统一底色（学习、我的、设置等）。
 */
export function usePageAmbient(config: AmbientConfig | null, enabled = true) {
  const register = useContext(RootBackgroundContext);
  const idRef = useRef<symbol>(Symbol('page-ambient'));
  const configRef = useRef(config);
  configRef.current = config;

  useFocusEffect(
    useCallback(() => {
      if (!register) return;
      register(idRef.current, enabled ? configRef.current : null);
      return () => register(idRef.current, null);
    }, [enabled, register])
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  ambient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});