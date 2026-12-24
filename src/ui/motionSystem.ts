import { Easing } from 'react-native';

/**
 * Kissly 动效身份（Motion Identity）
 *
 * 依据 motion-design 方法论落地的三件套：
 * 1. 签名曲线：80% 的动效都用同一条曲线，保证"同一只手做出来的"。
 * 2. 时长档位：只有三档 + 一个退场档，禁止每处自定义数字。
 * 3. 入场方式：统一"轻微上浮 + 淡入"，不做花式缩放和回弹。
 *
 * 人格选择：Corporate（干净、专业），在它的区间上往下取快的一侧。
 * 理由：这是一个高频操作用的工具型 App，用户抱怨的是"慢"，
 * 所以时长必须比 Material 建议值更短，宁可"快到像没动"也不要"优雅地等"。
 *
 * 反向约束（来自方法论的 CRITICAL 规则）：
 * - 空间位移禁止 linear，必须走曲线；
 * - 重要的状态变化禁止只改 opacity，必须叠加位移或缩放；
 * - 位移不超过屏幕 1/3，超过就要拆关键帧。
 */
export const MOTION = {
  personality: 'corporate',
  /** 三档正片时长 + 一档退场。退场一律比入场短 30% 左右。 */
  duration: {
    /** 纯反馈：按下、勾选、开关。低于 100ms 才算"即时"。 */
    instant: 90,
    /** 行内状态变化：选中高亮、图标切换。 */
    quick: 140,
    /** 主体入场：弹层内容、页面内容、列表项出现。 */
    standard: 200,
    /** 大面积位移：整屏弹层、底部面板。 */
    slow: 280,
    /** 退场：只求干净，不求被看见。 */
    exit: 160,
  },
  /** 签名曲线族。entrance / exit / inOut 三分法，禁止把 entrance 用在下落。 */
  easing: {
    entrance: Easing.bezier(0.2, 0, 0.1, 1),
    exit: Easing.bezier(0.3, 0, 1, 1),
    inOut: Easing.bezier(0.2, 0, 0, 1),
    /** 环境类（呼吸、脉冲）专用，两端都软。 */
    ambient: Easing.bezier(0.4, 0, 0.2, 1),
  },
  /** 位移距离。方法论的 1/3 规则在这里落成具体像素。 */
  distance: {
    /** 页面/卡片入场上浮距离。 */
    rise: 8,
    /** 设置页分区入场的上浮距离：要"看得见在动"，8px 偏小。 */
    sectionRise: 12,
    /** 锚定气泡的位移。 */
    popoverShift: 4,
  },
  /** 多元素错峰预算，总量必须 < 500ms。 */
  stagger: {
    micro: 24,
    standard: 48,
  },
} as const;

/** 一次"标准入场"的完整参数，供各处直接用，避免每次自己拼。 */
export const ENTRANCE = {
  duration: MOTION.duration.standard,
  easing: MOTION.easing.entrance,
  rise: MOTION.distance.rise,
} as const;

/** 一次"标准退场"的完整参数。 */
export const EXIT = {
  duration: MOTION.duration.exit,
  easing: MOTION.easing.exit,
} as const;

/**
 * 按下反馈：必须 < 150ms 且在下一帧就可见。
 * 只有 opacity 不够（方法论禁止 opacity-only），所以走 scale。
 */
export const PRESS_FEEDBACK = {
  scale: 0.97,
  duration: MOTION.duration.instant,
  easing: MOTION.easing.inOut,
} as const;