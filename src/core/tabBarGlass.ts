/**
 * iOS 26+ 悬浮液态玻璃底栏的纯策略、几何与弹性物理计算。
 *
 * 交互与形变模型参考以下 MIT 开源项目并按其思路复刻（声明见仓库根目录
 * THIRD_PARTY_NOTICES.md）：
 * - OmarShayya/Liquid-Glass-Navbar-React-Native-Expo（MIT）
 * - Kashifstar151/rn-liquid-glass-bottom-tabs（MIT）
 * - davidmokos/expo-glass-tabs（MIT）
 *
 * 原生 UIGlassEffect / UIGlassContainerEffect 与系统版本/构建 SDK 相关，
 * 这里只负责收口调用条件、槽位几何、拖动进度和弹性形变。
 */

/**
 * 是否使用系统原生 UIGlassEffect 作为底栏材质。
 *
 * 结论（2026-12-25，三轮修复均无效）：iOS 26 上只要这条自定义底栏里挂了
 * 原生 GlassView，点其它 Tab 就会杀进程；已排除的因素包括——
 * 逐帧 transform（c6fb46f 改成静态渲染）、GlassContainer 融合（已移除）、
 * Tabs 的 fade 转场（c7f9d95 已对玻璃关闭）；而总开关关掉（底栏完全不渲染）
 * 就恢复正常，说明问题出在 GlassView 参与 scene 切换本身。
 *
 * 因此改为「纯 JS 绘制的磨砂底」：半透明底 + 渐变高光 + 描边 + 阴影，
 * 零原生玻璃依赖。苹果修好这块或找到稳定用法后，把这里改回 true 即可。
 */
export const USE_NATIVE_TAB_BAR_GLASS = false;

export const LIQUID_TAB_BAR = {
  /** 悬浮胶囊高度（对照 Trancy 底部 Dock 实测约 61pt） */
  height: 62,
  /** 胶囊两侧离屏幕边缘的距离 */
  sideGap: 20,
  /** 胶囊距离底部安全区向上抬起的距离 */
  bottomSafeOffset: 12,
  /** 无底部安全区时的最小离底距离 */
  minBottom: 10,
  /** 胶囊内部四边留白 */
  innerPadding: 3.5,
  /** 胶囊形选中指示器左右两侧相对槽位的内缩，保证指示器始终落在外胶囊轮廓内 */
  pillInsetX: 2,
  /** GlassContainer 的玻璃融合距离（与原生参考组件默认值一致） */
  glassContainerSpacing: 20,
  /** 按下时玻璃外壳（含胶囊与描边、不含图标文字）纵向脉动放大的比例 */
  pressBarScale: 1.02,
  /** 按下时玻璃外壳的横向放大比例：比纵向收敛，避免整条底栏横向膨胀过明显 */
  pressBarScaleX: 1.012,
  /** 按下 / 拖动时选中指示器自身放大的比例（对准 Trancy 按下态玻璃胶囊） */
  pressPillScale: 1.18,
  /** 横向移动超过该距离才进入拖动擦选，避免抢走点击 */
  panActivateDistance: 6,
  /** 纵向偏移超过该距离则判定为误触并放弃擦选 */
  panFailYDistance: 14,
  /** 点击允许的最大位移与最长按住时间 */
  tapMaxDistance: 16,
  tapMaxDurationMs: 30000,
  /** 拖到首尾槽位外侧时，最大弹性拉出距离（px） */
  maxOverflowPull: 56,
  /** 越界拉到极限时的最大横向拉伸比例 */
  maxOverflowStretch: 0.18,
  /** 越界拉到极限时的最大纵向挤压比例 */
  maxOverflowCompress: 0.16,
  /** 快速拖动时由手指速度带来的最大横向拉伸比例 */
  maxVelocityStretch: 0.28,
  /** 达到最大速度拉伸对应的手指速度（px/s） */
  velocityForMaxStretch: 3200,
  /** 切换 Tab 时「拉伸-挤压」阶段的最大横向拉伸比例 */
  maxSwitchStretch: 0.18,
  /** 切换 Tab 时「拉伸-挤压」阶段的最大纵向挤压比例 */
  maxSwitchSquash: 0.16,
} as const;

/**
 * 图标 / 文字与选中胶囊磨砂层的视觉参数（iOS 26+ 液态玻璃底栏）。
 * 图标文字不使用 transform: scale，而是分别按原生矢量尺寸与字号渲染
 * 「休息态」和「正常态」两层做透明度交叉过渡，避免图层被非整数倍率
 * 拉伸后发虚；选中或按压时恢复到正常大小。
 */
export const LIQUID_TAB_ITEM = {
  /** 未选中且未按压时的轻微缩放感（0.94 即缩小 6%） */
  restScale: 0.94,
  /** 选中 / 按压恢复到正常大小的交叉过渡时长（ms） */
  emphasisTransitionMs: 160,
  /** 按压 / 选中时选中胶囊磨砂层最多消退的比例（0~1） */
  frostFadeMax: 0.72,
  /** 按下时磨砂层消退时长（ms） */
  frostPressFadeMs: 180,
  /** 松手 / 切换稳定后磨砂层恢复时长（ms） */
  frostReleaseMs: 280,
  /** 点击选中时磨砂层短暂消退时长（ms） */
  frostSelectFadeMs: 110,
} as const;

export type LiquidTabLayout = {
  barWidth: number;
  innerPadding: number;
  innerWidth: number;
  cellWidth: number;
  /** 单个槽位中心相对底栏左边缘的 x 坐标 */
  firstSlotCenter: number;
  lastSlotCenter: number;
  /** 选中胶囊指示器相对底栏左边缘的静态 left */
  pillLeft: number;
  pillWidth: number;
  pillHeight: number;
};

export function canUseLiquidGlassTabBar(
  platform: string,
  liquidGlassAvailable: boolean,
  glassEffectApiAvailable: boolean
): boolean {
  return (
    platform === 'ios' &&
    liquidGlassAvailable === true &&
    glassEffectApiAvailable === true
  );
}

export function isLiquidGlassTabBarEnabled(
  available: boolean,
  preference: boolean | undefined
): boolean {
  return available === true && preference !== false;
}

function clampNumber(value: number, min: number, max: number): number {
  'worklet';
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), max);
}

export function computeLiquidTabLayout(
  barWidth: number,
  count = 4
): LiquidTabLayout {
  'worklet';
  const width = Math.max(0, barWidth);
  const tabCount = Math.max(1, Math.round(count));
  const padding = LIQUID_TAB_BAR.innerPadding;
  const innerWidth = Math.max(0, width - padding * 2);
  const cellWidth = innerWidth / tabCount;
  const pillWidth = Math.max(0, cellWidth - LIQUID_TAB_BAR.pillInsetX * 2);
  const pillHeight = Math.max(0, LIQUID_TAB_BAR.height - padding * 2);
  const firstSlotCenter = padding + cellWidth / 2;
  const lastSlotCenter = padding + cellWidth * (tabCount - 0.5);
  const pillLeft = padding + (cellWidth - pillWidth) / 2;
  return {
    barWidth: width,
    innerPadding: padding,
    innerWidth,
    cellWidth,
    firstSlotCenter,
    lastSlotCenter,
    pillLeft,
    pillWidth,
    pillHeight,
  };
}

/**
 * 手指横坐标 → 连续槽位进度（0 为第一个 Tab 中心，count-1 为最后一个 Tab 中心）。
 * 拖过相邻 Tab 中点前停在对应槽位中心，跟手且不会越界。
 */
export function tabProgressFromX(
  x: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  const layout = computeLiquidTabLayout(barWidth, count);
  if (layout.cellWidth <= 0) return 0;
  const raw = (x - layout.innerPadding) / layout.cellWidth - 0.5;
  return clampNumber(raw, 0, Math.max(0, Math.round(count) - 1));
}

/** 选中指示器中心 x → 连续槽位进度（0..count-1）。 */
export function tabProgressFromPillCenter(
  centerX: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  const layout = computeLiquidTabLayout(barWidth, count);
  if (layout.cellWidth <= 0) return 0;
  return clampNumber(
    (centerX - layout.firstSlotCenter) / layout.cellWidth,
    0,
    Math.max(0, Math.round(count) - 1)
  );
}

export function tabIndexFromProgress(progress: number, count = 4): number {
  'worklet';
  const max = Math.max(0, Math.round(count) - 1);
  return Math.round(clampNumber(progress, 0, max));
}

export function tabIndexFromX(
  x: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  return tabIndexFromProgress(tabProgressFromX(x, barWidth, count), count);
}

/** 第 index 个槽位中心相对底栏左边缘的 x 坐标。 */
export function pillCenterForIndex(
  index: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  const layout = computeLiquidTabLayout(barWidth, count);
  const max = Math.max(0, Math.round(count) - 1);
  const safeIndex = Math.min(Math.max(index, 0), max);
  return layout.firstSlotCenter + layout.cellWidth * safeIndex;
}

/**
 * 手指横坐标 → 选中指示器中心 x（钳制在首尾槽位中心之间）。
 * 与 OmarShayya 液玻璃 Navbar 的 pillCenter 拖动模型一致：指示器 1:1 跟手但不越界。
 */
export function pillCenterFromX(
  x: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  const layout = computeLiquidTabLayout(barWidth, count);
  return clampNumber(
    x,
    layout.firstSlotCenter,
    layout.lastSlotCenter
  );
}

/**
 * 手指拖出首尾槽位中心之外的越界距离（px，负值表示向左拉、正值表示向右拉）。
 * 用于把越界拉扯转为液态拉伸/挤压，而不是让指示器硬生生停在边缘。
 */
export function pillOverflowFromX(
  x: number,
  barWidth: number,
  count = 4
): number {
  'worklet';
  const layout = computeLiquidTabLayout(barWidth, count);
  if (x < layout.firstSlotCenter) return x - layout.firstSlotCenter;
  if (x > layout.lastSlotCenter) return x - layout.lastSlotCenter;
  return 0;
}

/**
 * 透镜经过某个 Tab 时的强调程度（0~1）。
 * 正好位于该 Tab 中心时为 1，离开一个槽位后衰减到 0。
 */
export function tabTintAmount(progress: number, index: number): number {
  'worklet';
  return clampNumber(1 - Math.abs(progress - index), 0, 1);
}

export type LiquidPillTransform = {
  translateX: number;
  scaleX: number;
  scaleY: number;
};

/**
 * 选中胶囊指示器的弹性形变：
 * - pressed：按下 / 拖动时的玻璃胶囊放大进度（按下即生效，松手回弹）
 * - overflowX：拖出首尾槽位外的越界距离，按递减曲线拉长并压扁，越拉越「黏」
 * - velocityX：拖动速度越快，横向拉得越长、纵向同步收窄
 * - squish：切换 Tab 时的拉伸-挤压-回弹进度（弹簧回弹过冲时可略为负值，产生反向微颤）
 * 返回可直接放进 transform 的 translateX / scaleX / scaleY。
 */
export function liquidGlassPillTransform(
  pressed: number,
  overflowX: number,
  halfWidth: number,
  velocityX: number,
  squish: number
): LiquidPillTransform {
  'worklet';
  const press =
    1 + clampNumber(pressed, 0, 1) * (LIQUID_TAB_BAR.pressPillScale - 1);

  // 越界拉力：阻尼递减曲线，越往外拉增量越小。
  const overflow = Number.isFinite(overflowX) ? overflowX : 0;
  const overflowSign = overflow < 0 ? -1 : overflow > 0 ? 1 : 0;
  const overflowAbs = Math.abs(overflow);
  const pull = LIQUID_TAB_BAR.maxOverflowPull;
  const damped =
    overflowSign * pull * (1 - 1 / (overflowAbs / pull + 1));
  const overflowRatio = clampNumber(Math.abs(damped) / pull, 0, 1);
  const overflowStretch = overflowRatio * LIQUID_TAB_BAR.maxOverflowStretch;
  const overflowCompress = overflowRatio * LIQUID_TAB_BAR.maxOverflowCompress;

  // 速度拉伸：快速划过时横向拉长、纵向收窄。
  const safeVelocity = Number.isFinite(velocityX) ? velocityX : 0;
  const velocityRatio = clampNumber(
    Math.abs(safeVelocity) / LIQUID_TAB_BAR.velocityForMaxStretch,
    0,
    1
  );
  const velocityStretch = velocityRatio * LIQUID_TAB_BAR.maxVelocityStretch;

  // 切换 Tab 的拉伸-挤压：squish 1 为最大形变，回到 0 时由弹簧过冲产生回弹。
  const safeSquish = clampNumber(squish, -0.35, 1);
  const switchStretch = safeSquish * LIQUID_TAB_BAR.maxSwitchStretch;
  const switchSquash = safeSquish * LIQUID_TAB_BAR.maxSwitchSquash;

  return {
    translateX: overflowSign * halfWidth * overflowStretch,
    scaleX: press * (1 + overflowStretch + velocityStretch + switchStretch),
    scaleY: press * (1 - overflowCompress - velocityStretch * 0.58 - switchSquash),
  };
}