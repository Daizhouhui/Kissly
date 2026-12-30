> 说明：设计深参考（样式系统机制盘点，2026-12-27）。仅在视觉 / 样式 / 动效对齐任务读取，读取路由见 [`../index.md`](../index.md)。
> 当前实现与 token 以源码为准（共享组件字阶/字重 token 已收敛）。

# Kissly 样式系统机制说明（Trancy 风格重构前置）

> 数据基线：2026-12-27 重构盘点；只读分析，未改任何业务代码。
> 机读清单同目录：`inventory.json`（路由 30 条 / 共享组件 62 个 / 硬编码热点 80 文件 / 色值频率）、`screen-impact.json`（每屏两跳依赖图）。
> Trancy 实测目标值见 [`trancy-design-spec.md`](trancy-design-spec.md)；本文只描述历史现状机制，目标以设计规格与当前源码为准。

## 1. 主题 token 体系（全部已存在，且自带 Trancy 基线）

| 层 | 文件 | 内容 |
|---|---|---|
| 色板（唯一 token 源） | `src/themePalette.ts`（433 行） | `ThemeColors` 37 个语义键；`THEME_ACCENTS` 8 个主题色（含旧 id 归一映射 `normalizeThemeAccent`）；`LIGHT_NEUTRAL` / `DARK_NEUTRAL` 中性面；`STATUS_SOFT`（danger/success/warning 软底 + glass 三色）；OKLCH 派生（`primaryDeep/Pressed/Soft/Disabled/onPrimary` 自动对比度，含 `contrastRatio` 导出）；`getThemeColors()`；`getAmbientGradient()` 首页氛围光 |
| Theme 聚合 | `src/theme.ts`（73 行） | `getTheme(mode, accent, bgStyle)` → `{ mode, dark, accent, colors, radius: RADIUS, space(n)=n*4, shadow.card/floating }`。**没有字号 token** |
| 形状/动效 | `src/tokens.ts`（62 行） | `RADIUS { modal:28, card:18, control:13, badge:8, pill:999 }`；`CONTINUOUS_CORNER`（iOS borderCurve:continuous）；`RIPPLE` 水波纹常量；`innerRadius/radiusValue` |
| 运行时取用 | `src/ui/theme.ts` | `useAppTheme()`：store 的 `settings.theme`（light/dark/system）× `useColorScheme()` × `settings.themeAccent` × `settings.bgStyle` → memoized Theme。全 App 唯一取主题入口 |

关键结论：**颜色/圆角/间距/阴影已完全 token 化**，重构不动语义键名即可全局换色。缺的是**字号/字重/字距 token**——目前全部为内联字面量（全库 `fontSize:<数字>` 数百处），这是 Trancy 对齐最大的替换面。

## 2. 明暗模式机制（实现线程必须保持）

1. App 主题是 **JS 侧独立状态**，不跟随系统：`useAppTheme()` 读 store；`preference==='system'` 时才用 `useColorScheme()`。
2. iOS 原生界面（NativeTabs 的 UITabBar / Liquid Glass、系统弹层）只认 UIKit 风格，`app/_layout.tsx:69` 用 `Appearance.setColorScheme(themePreference==='system'?'auto':themePreference)` 把原生侧锁到 App 主题——**删掉这一步会复现"浅色玻璃压深色内容"的回归**。
3. 背景不是每页自己画：`src/ui/root-background.tsx` 全 App 单层共享背景（浅 `#F7F6FB` / 深 `#0C0B11`），页面内容全透明叠加；首页氛围光通过 context 注册（`AmbientConfig{scrollY,fadeDistance}`），滚动在 UI 线程衰减，切主题交叉淡入 240ms。
4. `bgStyle`（subtle/soft/tinted）**不再给整页混色**，只乘氛围光强度（0.55/1/1.5），`getThemeColors` 的第三参已是 `_bgStyle` 不参与表面色。
5. 手写 `theme.dark ?` 分支现存 21 处、分布 10 个文件（`app-toast`、`app-alert`、`Skeleton`、`components.tsx` Chip、`app-pressable`、`(tabs)/_layout` 水波纹色等）——重构时应收敛为 token，不要逐屏保留暗色三元。
6. 播放器是例外：`src/ui/playerStyles.ts` 的 root 固定 `#0B0812`，播放页深色优先、不随主题翻转（仅 chrome 内部个别处看 `theme.dark`）。

## 3. 字号缩放与无障碍（红线能力，重构不得破坏）

- **正文全部走 RN 默认 `allowFontScaling=true`**：系统字体缩放会作用于所有 UI 文本。全库只有 3 处显式 `allowFontScaling={false}`（`VideoStage.tsx:247/295` 全屏遮罩时间/画质角标、`PlayerQualitySheet.tsx:95`），均为定位钉死的 overlay，为防缩放溢出。**没有用 `maxFontSizeMultiplier`**。实现线程换字号时保持默认缩放，不得大面积加 `allowFontScaling={false}`。
- **字幕字号是独立体系**：`src/core/subtitleTypography.ts` 的 `subtitleTextMetrics(...)` 是唯一公式来源（原始句 lineHeight=size×1.4，译文行 1.48 且比原文小 3–5px；横屏无显式行高）；数值区间、权重刻度与字体族矩阵由 `src/core/settings/subtitleAppearance.ts` 契约提供（`SUBTITLE_APPEARANCE_RANGES` / `SUBTITLE_WEIGHT_TO_FONT_WEIGHT` / `SUBTITLE_FONT_MATRIX`），设置页 Stepper 与预览都引用同一契约，不另写死区间。用户值 `settings.subtitle.fontSize`（默认 20，钳制 14–36 整数，竖屏）、`landscapeFontSize`（12–40）、精听字号（16–28）；快捷档见 `SUBTITLE_FONT_SIZE_QUICK_PRESETS`，`repeatCount` 1–20（快捷 3/5/10），`edgeStyle` 仅 `none`/`shadow`；视频上字幕最多 2 行（`SUBTITLE_OVERLAY_MAX_LINES`）。`scale` 参数仅设置页预览用，真实面恒传 1——字幕**刻意不随系统缩放**（overlay 布局依赖绝对 px）。`test/unit/subtitle-typography.test.ts` 与 `test/unit/subtitle-appearance.test.ts` 锁定公式与契约；自定义字体打包仍挂起，详见 `docs/architecture/settings.md` 字幕外观契约小节。
- **字阶 T1–T4（Wave8 落地）**：Tab 主屏标题 34/800（Feed/Podcast/Me/Learning），子页 `NavHeader` 标题 30/800、副标题 13；统计大数字统一 `TYPE_SCALE.statNumber`（32/800/LH38）与 `statNumberSmall`（24/800/LH28，tabular-nums）；`ChoiceSheet` 标题 22/700/LH28。业务屏不得再写自由字号/行高。
- 无障碍属性现存约 118 处（role/label/state/hint），集中在 `src/ui/components.tsx`（8 role+2 state）、`feed/FeedHeader.tsx`、`player/PlayerBottomActions.tsx`（8 label）、排序行、错误态组件。换组件样式时不得丢。
- 主题与字幕排版相关 Jest 测试（必须保持绿）：`test/unit/subtitle-typography.test.ts`、`src/ui/theme/contrast.test.ts`、`src/ui/theme/useTheme.test.ts` 等；其他历史脚本名已迁移，以 `npm test` 实际结果为准。

## 4. 共享组件盘点（复用范围见 inventory.json 的 `importedBy`）

**布局/通用**（`src/ui/components.tsx`，798 行）：`Screen / Header / NavHeader / IconButton / Card / Row / PrimaryButton / GhostButton / Chip / SectionTitle / EmptyState / Sheet / Divider / SettingSwitch / SelectionCircle / ManageBar`。设置区 12 屏和多数列表屏全部由它拼装——**改这一族等于改全 App 的面**。
**按压反馈**：`app-pressable.tsx` + `ripple-pressable.tsx` + `rippleGeometry.ts`（消费 `RIPPLE` tokens）。
**设置壳**：`settings-shell.tsx`（常驻 `SettingsShellHost` 挂在根 Stack 之上，进出设置不走路由 push/pop）+ `settings-shell-nav.ts` + `settings-entrance.tsx`（卡片入场动效）。设置屏重构只动壳内内容，壳本身的转场在 `settings-shell*`。
**弹层动效**：`sheet-entrance.tsx`、`useSheetPanelTransition`、`use-popover-transition`、`motion.ts`、`motionSystem.ts`。
**Tab 栏**：`app/(tabs)/_layout.tsx`（625 行）双实现——iOS 走 `expo-router/native-tabs`（原生 UITabBar，iOS 26 Liquid Glass）；Android 走自定义 `Tabs`（绝对定位 64dp+insets、`colors.tabBar`、自定义 `TabIcon`、水波纹 `TabBarButton`）。改底栏必须两端各自对齐 Trancy 设计规格的 Tab 规格。
**信息流/列表**：`VideoCard`、`VideoListCard`、`FeedRowView`、`ContinueWatchingDeck`、`me/MeRow`、`channel/PlaylistRow`、`subscriptions/SortableSubscriptionRow`、`ChannelSearchRow`、`TranscriptCueRow/TranscriptList`。
**骨架屏**：`Skeleton.tsx` + `ContentSkeletons` + `PlayerSkeletons`（暗色分支硬编码在 Skeleton 内）。
**播放器族**（自成一个封闭体系）：`playerStyles.ts`（937 行 StyleSheet，**全库最大硬编码热点**：62 处 hex/25 处 rgba/39 处 fontSize，`theme.colors` 引用 0）+ `playerChrome/playerSheets/playerRuntime/playerHelpers` + `src/ui/player/` 14 个子组件。播放页样式几乎全部写死，Trancy 对齐要专门做一轮。

## 5. 每屏重构影响面（详表在 screen-impact.json）

| 屏 | LOC | 直连 src/ui | 传递 src/ui | 硬编码热度 |
|---|---|---|---|---|
| player | 4368 | 51 | 9 | 4 hex（styles 全在 playerStyles.ts） |
| settings/subtitle | 1092 | 14 | 7 | 38（10 hex/22 fontSize） |
| settings/translation | 1064 | 11 | 5 | 25 |
| subscriptions | 859 | 12 | 8 | 0 hex，样式干净 |
| (tabs)/index | 850 | 11 | 8 | 0 hex |
| add-subscription | 673 | 8 | 5 | 0 hex |
| settings/more | 610 | 7 | 4 | 15 |
| channel | 607 | 11 | 10 | 0 hex |
| vocabulary | 518 | 6 | 7 | 28（27 处内联 fontSize，`#969AA3` 一处写死） |
| settings/webdav | 481 | 7 | 6 | 13 |
| youtube-account | 467 | 5 | 3 | 35（WebView 登录页整页深色硬编码 `#0B0812` 系） |
| 其余 18 屏 | ≤473 | ≤9 | ≤9 | 基本干净（21/30 屏零 hex） |

规律：**settings 与 tab 主屏已 100% 走 token**（多数屏零 hex），硬编码集中在四块——播放器族（playerStyles.ts+PlayerMoreSettingsSheet）、字幕/翻译设置预览（字号与 swatch）、youtube-account WebView 登录页、杂项 toast/alert/Skeleton 的暗色三元。字号字面量则遍布全库（这是最大替换量）。

## 6. 路由清单（30 条）

- Tab 组 `(tabs)`：`index`（首页·视频）、`podcast`、`learning`、`me`——4 个 tab 均显式注册（标题走 i18n `tab.*`）。
- 根 Stack 显式注册（含转场选项）：`(tabs)`、`player`（fade 220ms、gesture 关）、`subscriptions`、`favorites`、`add-subscription`、`channel`、`settings/translation|language|appearance|webdav|subtitle|voice|export|more|study-plan|cache|about|self-check`、`vocabulary`、`learning-stats`。
- 依赖 expo-router 默认注册（无显式 Stack.Screen，走默认转场）：`history`（学习页/我的页 push）、`settings/playback`、`youtube-account`（我的/播放器/VideoStage push）、`watch`（33 行深链跳转壳）。改这些屏的转场需先在 `app/_layout.tsx` 补注册。
- `app/+not-found.tsx` 404 壳；`app/_layout.tsx`（223 行）是主题/背景/设置壳/Alert/Toast 的宿主。

## 7. 与 Trancy 实测的差异提示

- 现色板注释自称"参照 Trancy 实测 #F7F6FB / #0C0B11"，但设计规格实测为 **#F5F5FA / #110F10**，Tab 栏实测 `#E8EFF6`（现 `#F1F0F5`），卡片深色为偏蓝灰 `#242B30`（现 `#141318`）。换 token 值时以设计规格表为准，一次改 `LIGHT_NEUTRAL`/`DARK_NEUTRAL`/`STATUS_SOFT` 即全局生效。
- Trancy 的次强调紫（字幕/AI 元素 `#7230D2` 系）现体系没有对应 token——`ThemeColors` 需要新增语义键（如 `secondary`/`aiAccent`），不要复用 `primary`。
- 词卡计数三色（新=蓝/学习中=橙/待复习=绿）、filter chip 双态（透明描边/实心）在现 token 中也无对应键，同上新增。

## 8. Wave9 首页视觉口径（2026-12-30）

- 首页吸顶头部改为根层全宽 `FeedTopBar`（不再放入 FlatList 内容盒），上滑 120dp 大标题收起为紧凑条并保留搜索入口，回顶恢复；卡片标题/频道不做滚动缩放。
- 「继续观看」去标题，仅 `WatchingStackDeck` 叠放卡（主卡/幽灵层圆角 16）；下方 chips 行仅「全部/观看中」+ 右侧 `FeedLayoutMenu`（列表/网格/大图，当前项 `primarySoft` 高亮 + ✓，未选中行不挂载 ✓）。
- `VideoCard` 三布局：列表左 168dp 16:9 r14 + 标题 16/22 两行 + 频道 13 + 元信息；网格 16:9 r14 + 标题 14/19 两行 + 频道 12.5；大图全宽 16:9 r18 + 标题 17/24 三行 + 频道/元信息。
