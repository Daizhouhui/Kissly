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
 *   新页 130ms 淡入 + 4px 上浮，旧页 100ms 淡出，两层叠着交叉完成；
 * - 130ms 低于"能被感知为等待"的门槛，只会被读成"顺"，不会被读成"慢"；
 * - 整个设置区进出时额外加一层 140ms 淡入，避免从"我的"直接跳到设置。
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

/** 整个设置区出场的动效参数。 */
const SHELL_MOTION = { inMs: 190, outMs: 130 } as const;

/**
 * 一个已挂载的设置子页。
 * `active` 只影响显隐与透明度，组件本身始终保留在树里（这正是不再重建的关键）。
 */
function ShellLayer({ active, children }: { active: boolean; children: ReactNode }) {
  // 初值一律从 0 起：哪怕这一层是"首次挂载即当前页"，也要走一次淡入。
  // 之前按 active 初始化成 1，导致第一次点任何设置项都是硬切——那正是
  // "还是很生硬"的来源。
  const progress = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (active) {
      setShown(true);
      Animated.timing(progress, {
        toValue: 1,
        duration: LAYER_MOTION.inMs,
        easing: MOTION.easing.entrance,
        useNativeDriver: true,
      }).start();
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: LAYER_MOTION.outMs,
      easing: MOTION.easing.exit,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setShown(false);
    });
  }, [active, progress]);

  return (
    <Animated.View
      style={[
        styles.layer,
        { display: shown ? 'flex' : 'none', opacity: progress },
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
          : null,
      ]}
      pointerEvents={active ? 'auto' : 'none'}
    >
      <SettingsEntranceProvider active={active}>{children}</SettingsEntranceProvider>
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
  const shell = useRef(new Animated.Value(0)).current;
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

  useEffect(() => {
    if (visible) {
      setShown(true);
      Animated.timing(shell, {
        toValue: 1,
        duration: SHELL_MOTION.inMs,
        easing: MOTION.easing.entrance,
        useNativeDriver: true,
      }).start();
      return;
    }
    Animated.timing(shell, {
      toValue: 0,
      duration: SHELL_MOTION.outMs,
      easing: MOTION.easing.exit,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setShown(false);
    });
  }, [visible, shell]);

  const base = useMemo(
    () => getAmbientGradient(theme.mode, theme.accent, bgStyle).base,
    [theme.mode, theme.accent, bgStyle]
  );

  // 一屏都没挂过时（冷启动、还没进过设置）什么都不渲染。
  if (mounted.length === 0) return null;

  return (
    <Animated.View
      style={[
        styles.host,
        { backgroundColor: base, display: shown ? 'flex' : 'none', opacity: shell },
      ]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      {mounted.map((key) => {
        const Screen = SCREENS[key];
        return (
          <ShellLayer key={key} active={key === active}>
            <Screen />
          </ShellLayer>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 900 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
});