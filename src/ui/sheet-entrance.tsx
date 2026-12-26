import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, View } from 'react-native';

import { MOTION } from './motionSystem';
import { styles } from './playerStyles';
import { useAppTheme } from './theme';

/**
 * 弹层内「分批挂载 + 错峰入场」的编排。
 *
 * 为什么需要：播放页「更多设置」一次 commit 要挂 25 行、40 多个图标，首帧
 * 实测 78% 掉帧。把内容拆成三批挂载能把首帧成本摊到几帧里，但拆开之后
 * 如果只是「一坨一坨地蹦出来」，观感反而更差。所以分批的同时必须给每一批
 * 一个可读的入场节奏，让"陆续到位"读起来是有意为之，而不是渲染没跟上。
 *
 * 用的是 motion-design 方法论的编排规则（迪士尼法则的 UI 版）：
 * - 缓入缓出：入场一律走 `MOTION.easing.entrance`（快出慢收），禁止 linear；
 * - 跟随与重叠：后一批在上一批还没落稳时就开始（错峰 40ms < 单段 220ms）；
 * - 主次分明：位移只给 12px，重点是"落位感"，不做夸张回弹（Corporate 人格，0% overshoot）;
 * - 时间控制：最慢一组 4×40+220=380ms，压在"一次入场 500ms"预算内；
 * - 次要动作：未挂载的批次用骨架占位（呼吸式明暗），避免卡片出现空洞。
 *
 * 入场只做位移、不做整块透明度：卡片是不透明的，整块 alpha 从 0 拉起等于
 * 让这块区域在入场期间"没有内容"，露出的卡片底色在深色主题下接近纯黑，
 * 用户读到的就是这一块在闪黑。位移不改变任何一帧的像素亮度，天然没有这个
 * 问题。
 *
 * 与 `settings-entrance.tsx` 的区别：设置页会被空闲预热、整屏只播一次，
 * 按"第一次真正激活"触发；弹层每次打开都重新挂载，按挂载触发即可。
 */

/** 相邻两批之间的错峰；40ms 能看出先后，又不会让用户等。 */
const STAGGER_MS = 40;
/** 单段入场时长：比弹层主体位移（280ms）短，落位时不会互相拖尾巴。 */
const SECTION_MS = 220;
/** 错峰最多叠 4 档，再多就会超预算。 */
const MAX_STAGGER_STEPS = 4;
/** 位移距离：复用设置页分区入场的 12px，全 App 同一手感。 */
const RISE = MOTION.distance.sectionRise;

type SheetEntranceContextValue = {
  claim: () => number;
  /** true = 这一轮直接落位，不铺骨架也不播上浮（从子面板返回主面板时用）。 */
  instant: boolean;
};

const SheetEntranceContext = createContext<SheetEntranceContextValue | null>(null);

export function SheetEntranceProvider({
  children,
  instant = false,
}: {
  children: ReactNode;
  instant?: boolean;
}) {
  const counter = useRef(0);
  const value = useMemo<SheetEntranceContextValue>(
    () => ({
      claim: () => {
        const index = counter.current;
        counter.current += 1;
        return index;
      },
      instant,
    }),
    [instant]
  );
  return (
    <SheetEntranceContext.Provider value={value}>{children}</SheetEntranceContext.Provider>
  );
}

/**
 * 一个参与编排的分区。没有 Provider 时完全不介入渲染（原样返回）。
 */
export function SheetEntranceItem({ children }: { children: ReactNode }) {
  const context = useContext(SheetEntranceContext);
  const instant = context?.instant ?? false;
  const progress = useRef(new Animated.Value(context && !instant ? 0 : 1)).current;

  // useLayoutEffect：必须在本帧上屏前把初值压到 0，否则会先闪一下完整内容。
  useLayoutEffect(() => {
    if (!context || instant) return;
    const index = context.claim();
    const delay = Math.min(index, MAX_STAGGER_STEPS) * STAGGER_MS;
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: SECTION_MS,
      delay,
      easing: MOTION.easing.entrance,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [context, instant, progress]);

  if (!context || instant) return <>{children}</>;

  return (
    <Animated.View
      style={{
        // 只动位置，不做整块淡入：分批挂载时这一批刚上屏的那几帧，如果整块
        // opacity 从 0 起，露出的是卡片底色（深色主题接近纯黑），观感就是
        // "这一块先黑一下再亮起来"。位置入场 + 上一轮的骨架占位已经足够
        // 说明"正在装载"，不必再拿亮度当信号。
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [RISE, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * 尚未挂载那一批的占位骨架：形状和真实分区一致（圆角卡片 + N 行），
 * 所以替换时不会推动布局。
 *
 * 明暗只呼吸卡片里的图标和短条，卡片底色保持常亮：整块一起淡化的话，
 * 在浅色主题下 #EFEEF4 压到 55% 就几乎和白色卡片糊成一片（第一版就是这么
 * 翻车的——录屏里那片区域看着就是空白）。现在骨架本身有实体，只有内容
 * 在 0.35↔0.9 之间呼吸，读起来是"正在装载"而不是"这一块还没渲染"。
 */
export function SheetGroupGhost({ rows }: { rows: number }) {
  const theme = useAppTheme();
  const pulse = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 680,
          easing: MOTION.easing.ambient,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 680,
          easing: MOTION.easing.ambient,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View
      pointerEvents="none"
      style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <View
          key={index}
          style={[styles.sheetGhostRow, { borderBottomColor: theme.colors.border }]}
        >
          <Animated.View
            style={[
              styles.sheetGhostIcon,
              { backgroundColor: theme.colors.borderStrong, opacity: pulse },
            ]}
          />
          <Animated.View
            style={[
              styles.sheetGhostBar,
              { backgroundColor: theme.colors.borderStrong, opacity: pulse },
            ]}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * 一批内容：到点才真正挂载，挂上就带上场动画；没到点先显示同形状的骨架。
 *
 * 计时器放在这一批自己身上，而不是父级统一 setState：某一批到点时只会
 * 重渲染它自己，已经挂好的兄弟批次不参与协调，少一轮无谓的 render。
 */
export function SheetBatch({
  delayMs,
  rows,
  children,
}: {
  /** 相对面板挂载的延迟；0 表示和卡片同一帧出现。 */
  delayMs: number;
  /** 这一批的行数，只用于骨架高度写实。 */
  rows: number;
  children: ReactNode;
}) {
  const instant = useContext(SheetEntranceContext)?.instant ?? false;
  const [mounted, setMounted] = useState(delayMs <= 0 || instant);

  useEffect(() => {
    if (mounted) return;
    if (instant) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, mounted, instant]);

  if (!mounted) return <SheetGroupGhost rows={rows} />;
  return <SheetEntranceItem>{children}</SheetEntranceItem>;
}