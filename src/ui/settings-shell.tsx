import {
  memo,
  type ComponentType,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  BackHandler,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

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
 * 动效取舍（重要，别改回叠化 / 别给页面调透明度）：
 * - 每一层都是**一整张不透明页面**，进出和子页之间只用横向位移：
 *   新页从右侧推上来（250ms），被压在下面的那页向左让出 22% 做视差，返回时反向。
 * - 为什么不能动 alpha：页面底色（深色主题 #0C0B11）比卡片（#141318）更暗，
 *   任何一帧只要不是 100% 不透明，这一块就会被中性化成"底色 + 半透明内容"，
 *   平均亮度整体下沉；真机逐帧录屏里能直接看到两张页面的文字互相透出来的重影，
 *   读起来就是"一层黑色阴影扫过去"。纯位移时屏幕每一帧都被完整不透明页面铺满。
 * - 非当前栈里的页面（冷启动预热挂载过、但用户没打开过的）必须停在屏幕右侧外，
 *   不能留在 x=0：它们是不透明的整页，一旦留在原位就会在切换的那 250ms 里
 *   从新页边缘漏出来（真机录到过"点播放设置先闪一下更多设置"）。
 * - 层与层的前后关系用 zIndex 显式指定（跟着栈顺序走），不依赖挂载先后：
 *   预热挂载的顺序和栈顺序无关，靠挂载顺序叠出来会把旧页盖在新页上面。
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

/** 子页之间切换的动效参数（全部是位移，没有透明度）。 */
const LAYER_MOTION = {
  inMs: 250,
  outMs: 200,
  /** 下一层向左让出的比例，给新页一点纵深，不做压暗。 */
  parallax: 0.22,
} as const;

/** 一层在某一帧里的位置语义。 */
type LayerMode =
  /** 当前栈顶，正显示的那一页。 */
  | 'active'
  /** 直接压在 active 下面：向左让出视差，被完整盖住。 */
  | 'below'
  /** 正在退出（被 pop 掉）：整页推出右侧。 */
  | 'exit'
  /** 挂载过但不在当前栈里：停在屏幕右侧外，不参与任何动画。 */
  | 'parked';

function ShellLayer({
  mode,
  background,
  width,
  zIndex,
  interactive,
  children,
}: {
  mode: LayerMode;
  background: string;
  width: number;
  zIndex: number;
  interactive: boolean;
  children: ReactNode;
}) {
  const target = (m: LayerMode) => {
    if (m === 'active') return 0;
    if (m === 'below') return -width * LAYER_MOTION.parallax;
    return width;
  };

  const x = useRef(
    // 首次挂载就是 active（第一次打开这一屏、且没被预热过）时从右侧推入，
    // 其余情况直接坐在自己的目标位置上，避免挂载瞬间从 0 滑一下。
    new Animated.Value(mode === 'active' ? width : target(mode))
  ).current;

  useLayoutEffect(() => {
    if (mode === 'parked') {
      x.stopAnimation();
      x.setValue(width);
      return;
    }
    const anim = Animated.timing(x, {
      toValue: target(mode),
      duration: mode === 'exit' ? LAYER_MOTION.outMs : LAYER_MOTION.inMs,
      easing: mode === 'exit' ? MOTION.easing.exit : MOTION.easing.entrance,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
    // target() 只依赖 mode 与 width，下面一并列出。
  }, [mode, width, x]);

  return (
    <Animated.View
      style={[
        styles.layer,
        { backgroundColor: background, zIndex, transform: [{ translateX: x }] },
      ]}
      pointerEvents={interactive ? 'auto' : 'none'}
    >
      <SettingsEntranceProvider active={interactive}>{children}</SettingsEntranceProvider>
    </Animated.View>
  );
}

/**
 * 冷启动空闲时预热设置区：
 * 1. 把最常用的三屏错峰预挂载——第一次点进去时页面已经在树里，只剩一层推入；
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
  const { width } = useWindowDimensions();
  const bgStyle = useAppStore((state) => state.settings.bgStyle);
  const stack = useSettingsShellStore((state) => state.stack);
  const mounted = useSettingsShellStore((state) => state.mounted);
  const visible = stack.length > 0;
  const [shown, setShown] = useState(false);

  /**
   * 刚被 pop 掉的页要留在屏幕上推出去，所以单独记一份"正在退出"的名单：
   * `stack` 是立刻变的（导航语义），视觉上的退出要再走 200ms。
   *
   * 这里必须在**渲染期**就把它记下来：如果等 useEffect 再记，pop 那一帧
   * 这一页就已经被判成 parked 直接跳到屏幕外，退出动画等于没有，观感是硬切。
   */
  const [exiting, setExiting] = useState<SettingsScreenKey[]>([]);
  const prevStackRef = useRef<SettingsScreenKey[]>(stack);
  if (prevStackRef.current !== stack) {
    const gone = prevStackRef.current.filter((key) => !stack.includes(key));
    prevStackRef.current = stack;
    if (gone.length > 0) setExiting((prev) => [...prev, ...gone]);
  }
  useEffect(() => {
    if (exiting.length === 0) return;
    const timer = setTimeout(() => setExiting([]), LAYER_MOTION.outMs + 80);
    return () => clearTimeout(timer);
  }, [exiting]);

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
   * 容器自己不做淡入淡出，只切显隐。
   *
   * 之前容器 190ms 淡入、里面的页面同时 190ms 淡入，两段 alpha 相乘：
   * 中点那一刻页面只贡献了约 0.4×0.4 的像素，其余全是背后的标签页/窗口底色，
   * 整屏被拉暗一截再亮回来——录屏逐帧能看到 65 → 49 → 57 这种马鞍形。
   * 现在容器只负责"在不在屏幕上"，alpha 完全不参与页面切换。
   */
  useEffect(() => {
    if (visible) {
      setShown(true);
      return;
    }
    // 关闭时先等最上层页面推出去，再把容器撤掉。
    const timer = setTimeout(() => setShown(false), LAYER_MOTION.outMs + 80);
    return () => clearTimeout(timer);
  }, [visible]);

  const base = useMemo(
    () => getAmbientGradient(theme.mode, theme.accent, bgStyle).base,
    [theme.mode, theme.accent, bgStyle]
  );

  // 一屏都没挂过时（冷启动、还没进过设置）什么都不渲染。
  if (mounted.length === 0) return null;

  return (
    <View
      style={[styles.host, { opacity: shown ? 1 : 0 }]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      {mounted.map((key) => {
        const Screen = SCREENS[key];
        const depth = stack.indexOf(key);
        let mode: LayerMode;
        if (depth >= 0 && depth === stack.length - 1) mode = 'active';
        else if (exiting.includes(key)) mode = 'exit';
        else if (depth >= 0) mode = 'below';
        else mode = 'parked';

        // 显式层级：栈内按深度叠，退出的那页在最上面，没打开的压在底下。
        const zIndex = mode === 'exit' ? 900 : depth >= 0 ? 800 + depth : 700;

        return (
          <ShellLayer
            key={key}
            mode={mode}
            background={base}
            width={width}
            zIndex={zIndex}
            interactive={mode === 'active'}
          >
            <Screen />
          </ShellLayer>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // overflow: hidden——横向推拉时把移出屏幕的页面裁掉，不让它画到屏幕外。
  host: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 900,
    overflow: 'hidden',
  },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
});