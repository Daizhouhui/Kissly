import {
  memo,
  type ComponentType,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, BackHandler, StyleSheet, View } from 'react-native';

import AboutScreen from '../../app/settings/about';
import AppearanceScreen from '../../app/settings/appearance';
import CacheScreen from '../../app/settings/cache';
import ExportScreen from '../../app/settings/export';
import LanguageScreen from '../../app/settings/language';
import MoreScreen from '../../app/settings/more';
import PlaybackScreen from '../../app/settings/playback';
import SelfCheckScreen from '../../app/settings/self-check';
import StudyPlanScreen from '../../app/settings/study-plan';
import SubtitleScreen from '../../app/settings/subtitle';
import TranslationScreen from '../../app/settings/translation';
import { warmTranslationSecrets } from '../core/translate/settingsSecrets';
import VoiceScreen from '../../app/settings/voice';
import WebdavScreen from '../../app/settings/webdav';
import { useAppStore } from '../core/store';
import { getAmbientGradient } from '../themePalette';
import { MOTION } from './motionSystem';
import { SettingsEntranceProvider } from './settings-entrance';
import {
  SettingsScreenKey,
  settingsBack,
  useSettingsShellStore,
  warmSettingsShellMany,
} from './settings-shell-nav';
import { useAppTheme } from './theme';

/**
 * 设置区常驻容器。
 *
 * 挂在 `app/_layout.tsx` 的 Stack 之上，整个 App 只有这一份。子页首次打开时
 * 挂载，之后只切显隐，所以"设置 → 播放 → 返回 → 字幕"这种来回不再重建任何页面。
 *
 * 动效取舍：
 * - 不做路由过渡（那是几百毫秒 + 一次挂载），但也不是"硬切"——切换时
 *   新页 190ms 淡入 + 20px 上浮，旧页保持不透明当背景板；
 * - 130ms/190ms 低于"能被感知为等待"的门槛，只会被读成"顺"，不会被读成"慢"；
 * - 整个设置区进出不再额外叠一层淡入：容器淡入 + 页面淡入会让 alpha 相乘，
 *   切换中途整屏被拉暗（真机录屏 65 → 49 → 57），黑一下就是这么来的。
 */
const SCREENS: Record<SettingsScreenKey, ComponentType<any>> = {
  language: memo(LanguageScreen) as ComponentType<any>,
  translation: memo(TranslationScreen) as ComponentType<any>,
  voice: memo(VoiceScreen) as ComponentType<any>,
  appearance: memo(AppearanceScreen) as ComponentType<any>,
  subtitle: memo(SubtitleScreen) as ComponentType<any>,
  playback: memo(PlaybackScreen) as ComponentType<any>,
  webdav: memo(WebdavScreen) as ComponentType<any>,
  more: memo(MoreScreen) as ComponentType<any>,
  cache: memo(CacheScreen) as ComponentType<any>,
  export: memo(ExportScreen) as ComponentType<any>,
  about: memo(AboutScreen) as ComponentType<any>,
  'self-check': memo(SelfCheckScreen) as ComponentType<any>,
  'study-plan': memo(StudyPlanScreen) as ComponentType<any>,
};

/** 子页之间切换的动效参数。 */
const LAYER_MOTION = {
  inMs: 190,
  outMs: 130,
  /** 上浮距离（px）。8px 太快太轻，肉眼读成"瞬间出现"；20px 才有"面板推上来"的实体感。 */
  rise: 20,
} as const;

/**
 * 一个已挂载的设置子页。
 * 组件本身始终保留在树里（这正是不再重建的关键），`role` 决定这一层这一帧干什么。
 *
 * `background` 必须给：每一层自己是不透明的一页。之前只有最外层容器铺底色、
 * 容器本身还要从 0 淡入——那几帧里容器底色（深色主题下接近纯黑）盖住了旧
 * 页面，而新页面的内容还没起来，整屏就往下沉成黑色。
 *
 * `role` 为什么需要方向：
 * - 前进（push）：新页在最上面，从 0 淡入，底下那页保持完全不透明当背景板。
 *   两页同时淡（新旧都动 alpha）时中间会漏出容器/标签页，占比 1/3 那一下
 *   就是"切换时黑一下"；
 * - 返回（pop）：要退出的那页在上面，它淡出，目标页一上来就整页不透明。
 * 两种情况都保证"任何一帧，屏幕上都至少有一张完整不透明的页面"。
 */
type LayerRole = 'enter' | 'snap' | 'exit' | 'hold';

function ShellLayer({
  role,
  background,
  children,
}: {
  role: LayerRole;
  background: string;
  children: ReactNode;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    const active = role === 'enter' || role === 'snap';
    if (active) setShown(true);

    if (role === 'enter') {
      // 首次也走一次淡入：按 active 初始化成 1 会让第一次点设置项变成硬切。
      progress.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: LAYER_MOTION.inMs,
        easing: MOTION.easing.entrance,
        useNativeDriver: true,
      }).start();
      return;
    }
    if (role === 'snap') {
      // 返回时目标页在下面：它必须一开始就是不透明的，否则叠化中途会漏底。
      progress.setValue(1);
      return;
    }
    if (role === 'exit') {
      Animated.timing(progress, {
        toValue: 0,
        duration: LAYER_MOTION.outMs,
        easing: MOTION.easing.exit,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setShown(false);
      });
      return;
    }
    // hold：这一页被压在下面当背景板，等新页淡入完成后再撤掉，中间不参与 alpha。
    hideTimer.current = setTimeout(() => {
      progress.setValue(0);
      setShown(false);
    }, LAYER_MOTION.inMs + 60);
  }, [role, progress]);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    []
  );

  return (
    <Animated.View
      style={[
        styles.layer,
        {
          backgroundColor: background,
          // 用 alpha 而不是 display 收起来：display 从 none 翻回 flex 的那一帧，
          // 整棵子树的绘制结果还没上屏，iOS/安卓都可能先画一层黑的出来。
          // 层本来就常驻在内存里，留着 alpha=0 不额外重建任何东西。
          opacity: shown ? progress : 0,
        },
        shown
          ? {
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [LAYER_MOTION.rise, 0],
                  }),
                },
              ],
            }
          : { transform: [{ translateY: LAYER_MOTION.rise }] },
      ]}
      pointerEvents={role === 'enter' || role === 'snap' ? 'auto' : 'none'}
    >
      <SettingsEntranceProvider active={role === 'enter' || role === 'snap'}>
        {children}
      </SettingsEntranceProvider>
    </Animated.View>
  );
}

/**
 * 冷启动空闲时预热设置区：
 * 1. 把最常用的三屏错峰预挂载——第一次点进去时页面已经在树里，只剩一层淡入；
 * 2. 把翻译引擎所需的密钥读进进程内快照，避免那次"先灰后亮"的跳变。
 *
 * 只预热三屏、间隔 600ms、并且等首批交互结束后才开始：
 * 之前一次挂 8 屏，等于在用户刚打开 App 时连续排了 8 次整页渲染，
 * 观感就是"越优化越卡"。预热是为了省后续的开销，不能自己变成卡顿源。
 */
const WARM_KEYS: SettingsScreenKey[] = ['translation', 'appearance', 'more'];

export function warmSettingsArea() {
  warmTranslationSecrets();
  // 再等一拍才开始挂页面：调用点本身已经在冷启动之后，这里只保证不与
  // 首屏渲染 / 首次滚动抢同一段 JS 时间。
  setTimeout(() => warmSettingsShellMany(WARM_KEYS, 600), 1200);
}

export function SettingsShellHost() {
  const theme = useAppTheme();
  const bgStyle = useAppStore((state) => state.settings.bgStyle);
  const stack = useSettingsShellStore((state) => state.stack);
  const mounted = useSettingsShellStore((state) => state.mounted);
  const visible = stack.length > 0;
  const active = stack[stack.length - 1];
  const [shown, setShown] = useState(false);

  // 设置区是一层覆盖视图，没有路由历史，实体返回键在这里自己处理。
  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      settingsBack();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  /**
   * 容器自己不做淡入淡出。
   *
   * 之前容器 190ms 淡入、里面的页面同时 190ms 淡入，两段 alpha 是相乘的：
   * 中点那一刻页面只贡献了约 0.4×0.4 的像素，其余全是背后的标签页/窗口底色，
   * 整屏被拉暗一截再亮回来——录屏逐帧能看到 65 → 49 → 57 这种马鞍形。
   * 现在容器只切显隐，alpha 只由页面层自己走一次，任何时刻屏幕上都是
   * 一张完整不透明的页面在叠化。
   */
  useEffect(() => {
    if (visible) {
      setShown(true);
      return;
    }
    // 关闭时先等最上层页面淡完，再把容器撤掉。
    const timer = setTimeout(() => setShown(false), LAYER_MOTION.outMs + 60);
    return () => clearTimeout(timer);
  }, [visible]);

  const base = useMemo(
    () => getAmbientGradient(theme.mode, theme.accent, bgStyle).base,
    [theme.mode, theme.accent, bgStyle]
  );

  const activeIndex = mounted.indexOf(active);
  // 方向只在"当前页真的换了"那一刻重算：每次重渲染都算会把 pop 之后的
  // 静止画面重新判成 push，导致这一页又播一遍入场。
  const prevActiveRef = useRef<SettingsScreenKey | null>(null);
  const push = useMemo(() => {
    const prevKey = prevActiveRef.current;
    const prevIndex = prevKey ? mounted.indexOf(prevKey) : -1;
    prevActiveRef.current = active ?? null;
    return activeIndex >= prevIndex;
  }, [active, activeIndex, mounted]);

  // 一屏都没挂过时（冷启动、还没进过设置）什么都不渲染。
  if (mounted.length === 0) return null;

  return (
    <View style={[styles.host, { opacity: shown ? 1 : 0 }]} pointerEvents={visible ? 'auto' : 'none'}>
      {mounted.map((key, index) => {
        const Screen = SCREENS[key];
        let role: LayerRole;
        if (index === activeIndex) role = push ? 'enter' : 'snap';
        else if (index > activeIndex) role = 'exit';
        else role = 'hold';
        return (
          <ShellLayer key={key} role={role} background={base}>
            <Screen />
          </ShellLayer>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 900 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
});