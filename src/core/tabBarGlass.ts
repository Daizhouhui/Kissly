/**
 * iOS 26+ 悬浮胶囊底栏的外观策略、几何与配色。
 *
 * 历史（勿回退）：v1.4.4 之前这里是「整条替换 tabBar」的自定义液态玻璃底栏
 * （自定义 BottomTabBar + 原生 UIGlassEffect + 拖动擦选）。iOS 26 上点非首页 Tab
 * 必闪退，五轮真机二分分别排除了玻璃逐帧动画、GlassContainer 融合、Tabs 的 fade
 * 转场、原生 GlassView、RNGH 手势、scheduleOnRN 跨线程导航与 iOS 触感，最后收敛到
 * 「替换整条 tabBar 这件事本身」。历史实现见 commit e250745。
 *
 * 现行方案（方案 B）：不再替换 tabBar，改用 @react-navigation/bottom-tabs 原生底栏，
 * 只通过 tabBarStyle + tabBarBackground + tabBarButton 做外观定制：
 * - tabBarStyle：悬浮圆角、左右留白、离底抬升与阴影；
 * - tabBarBackground：半透明底色 + 纵向渐变高光，替代原生玻璃；
 * - 选中态为静态高亮胶囊，不再有指示器滑动跟随。
 */

export const FLOATING_TAB_BAR = {
  /** 悬浮胶囊高度（与改造前一致，保持视觉尺寸不变） */
  height: 62,
  /** 胶囊两侧离屏幕边缘的距离 */
  sideGap: 20,
  /** 胶囊相对底部安全区向上抬起的距离 */
  bottomSafeOffset: 12,
  /** 无底部安全区时的最小离底距离 */
  minBottom: 10,
  /** 胶囊圆角：取半高，形成完整胶囊轮廓 */
  radius: 31,
} as const;

export type FloatingTabBarInsets = {
  left: number;
  right: number;
  bottom: number;
};

export type FloatingTabBarFrame = {
  height: number;
  borderRadius: number;
  left: number;
  right: number;
  bottom: number;
};

/**
 * 悬浮胶囊在屏幕中的位置与尺寸。
 * 原生 tabBar 用 position: 'absolute' + 这组边距实现悬浮，页面内容不会被底栏挤压，
 * 与非悬浮态使用同一套内容布局（改造前后一致）。
 */
export function floatingTabBarFrame(
  insets: FloatingTabBarInsets
): FloatingTabBarFrame {
  const left = Number.isFinite(insets.left) ? Math.max(0, insets.left) : 0;
  const right = Number.isFinite(insets.right) ? Math.max(0, insets.right) : 0;
  const bottomInset = Number.isFinite(insets.bottom) ? Math.max(0, insets.bottom) : 0;
  return {
    height: FLOATING_TAB_BAR.height,
    borderRadius: FLOATING_TAB_BAR.radius,
    left: FLOATING_TAB_BAR.sideGap + left,
    right: FLOATING_TAB_BAR.sideGap + right,
    bottom: Math.max(
      bottomInset - FLOATING_TAB_BAR.bottomSafeOffset,
      FLOATING_TAB_BAR.minBottom
    ),
  };
}

type SheenColors = readonly [string, string, string];

export type FloatingTabBarPalette = {
  /** 半透明底色：没有系统级背景模糊，靠提高不透明度保证图标文字可读 */
  backdrop: string;
  /** 外轮廓描边：浅色偏乳白、深色偏冷白，模拟玻璃边缘高光 */
  border: string;
  /** 自上而下的纵向光泽渐变 */
  sheen: SheenColors;
  /** 投影不透明度：深色背景需要更重的投影才能与内容分层 */
  shadowOpacity: number;
};

export function floatingTabBarPalette(dark: boolean): FloatingTabBarPalette {
  if (dark) {
    return {
      backdrop: 'rgba(26,26,32,0.74)',
      border: 'rgba(255,255,255,0.16)',
      sheen: [
        'rgba(255,255,255,0.08)',
        'rgba(255,255,255,0.0)',
        'rgba(255,255,255,0.03)',
      ],
      shadowOpacity: 0.32,
    };
  }
  return {
    backdrop: 'rgba(255,255,255,0.82)',
    border: 'rgba(255,255,255,0.66)',
    sheen: [
      'rgba(255,255,255,0.30)',
      'rgba(255,255,255,0.04)',
      'rgba(255,255,255,0.14)',
    ],
    shadowOpacity: 0.14,
  };
}

/**
 * 悬浮底栏的系统可用性。
 * 目前仍只在 iOS 26+（系统液态玻璃可用）生效：Android 与旧版 iOS 继续用普通底栏，
 * 避免改动未要求平台的既有视觉。
 */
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