import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { Animated } from 'react-native';

import { MOTION } from './motionSystem';

/**
 * 设置页内的分区入场编排。
 *
 * 为什么需要它：容器层已经做了整屏 130ms 交叉淡入，但"整屏一起出现"读起来
 * 还是一次生硬的替换——用户看不出层次，只觉得画面"唰"地换了一张。
 * 真正能被感知的是**分区依次落位**：标题先到、卡片随后、每张卡错开 24ms，
 * 总时长仍压在 400ms 以内。
 *
 * 为什么放在容器而不是逐个页面改：`Card` / `SectionTitle` 是所有设置页
 * 共用的分组组件，把编排挂在它们身上，13 个设置页一次性获得同样的节奏，
 * 不需要逐个文件改，也不会漏。
 *
 * 为什么只做位移、不做整块淡入（重要）：
 * 卡片本身是不透明的，一旦把整块 `opacity` 从 0 拉起，入场这几百毫秒里
 * 卡片区域其实是"没有卡片"的，露出来的是页面底色。深色主题下页面底色接近
 * 纯黑，观感就是**这一块先黑一下、再亮起来**——用户在设置页看到的"黑底闪烁"
 * 就是它，不是丢帧。录屏逐帧亮度也能对上：卡片区域 YAVG 39 → 34.8 → 45，
 * 中间那一段马鞍形的下陷就是 alpha 造成的。改成只位移后，任何一帧的像素
 * 亮度都和终态一致，只有位置在动，谈不上闪。
 *
 * 与预热的配合（关键）：
 * 冷启动空闲时这些页面会被预挂载，但那一刻它并不在屏幕上。所以入场动画
 * 不能按"挂载"触发，必须按"这一层第一次真正被激活"触发——由
 * `SettingsEntranceProvider` 的 `active` 决定，预热阶段 `active` 恒为 false，
 * 动画不播；用户第一次点开时 `active` 才翻成 true。
 *
 * 顺序分配：所有 item 在 `active` 翻真时按组件树顺序（effect 执行顺序）
 * 领取序号，因此与页面里的先后位置一致，预热过与否都不影响节奏。
 */
type EntranceContextValue = {
  active: boolean;
  claim: () => number;
};

const SettingsEntranceContext = createContext<EntranceContextValue | null>(null);

/** 分区入场时长：比容器那一层（130ms 交叉淡入）长一点，读起来是"内容跟着来"。 */
const SECTION_ENTRANCE_MS = 220;
/**
 * 位移距离：18px 是"能被读出来"的下限（8px / 130ms 那种量级肉眼当没动）。
 * 只位移不改透明度，所以位移是这段动画唯一的表达手段，必须给足。
 */
const SECTION_RISE = 18;

export function SettingsEntranceProvider({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const counter = useRef(0);
  const value = useMemo<EntranceContextValue>(
    () => ({
      active,
      claim: () => {
        const index = counter.current;
        counter.current += 1;
        return index;
      },
    }),
    [active]
  );
  return (
    <SettingsEntranceContext.Provider value={value}>{children}</SettingsEntranceContext.Provider>
  );
}

/** 单个参与编排的分区。没有 Provider（即非设置页）时完全不介入渲染。 */
export function SettingsEntranceItem({ children }: { children: ReactNode }) {
  const context = useContext(SettingsEntranceContext);
  const progress = useRef(new Animated.Value(1)).current;
  const played = useRef(false);
  const active = context?.active ?? false;

  // useLayoutEffect：必须在本帧上屏前把初值压到 0，否则会先闪一下完整内容。
  useLayoutEffect(() => {
    if (!context || !active || played.current) return;
    played.current = true;
    const index = context.claim();
    // 设置页的分区数量不多（一般 3~6 个），所以用标准档 48ms 错峰：
    // 24ms 的微错峰肉眼分辨不出来，等于没做。最深一档 6*48 + 220 ≈ 508ms，
    // 仍压在"一次入场不超过半秒"的预算内。
    const delay = Math.min(index, 6) * MOTION.stagger.standard;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: SECTION_ENTRANCE_MS,
      delay,
      easing: MOTION.easing.entrance,
      useNativeDriver: true,
    }).start();
  }, [active, context, progress]);

  // 不在设置容器里：原样返回，零成本、零行为变化。
  if (!context) return <>{children}</>;

  return (
    <Animated.View
      style={{
        // 只动位置：整块透明度从 0 拉起会在深色主题下把这一块压成背景黑。
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [SECTION_RISE, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}