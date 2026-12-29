# Kissly 重构交接文档（给接手的 AI 客户端）

> 整理日期：2026-12-29 · 整理人：Captain（Capy 上的编排线程，KISA-1）
> 用途：把 Kissly 整库重构的来龙去脉、当前状态、硬规则与待办一次性交给下一个接手开发的 AI。
> 读完这一份 + 仓库内 `AGENTS.md`、`docs/development.md`、`docs/local-debug.md` 即可开工。
> 配套附件（同批交付）：`kissly-trancy-design-spec.md`（UI 设计权威）、`kissly-style-system.md`（样式系统机制说明）。

---

## 0. 一句话现状

Kissly 的整库重构已完成**波次 0–4** 并全部合入 `dev`（当前 `dev` = **32f9c23**）：代码重写（波次 1–3）与 Trancy 风格 UI 重构的 **P1 播放器 / P2 首页组**（波次 4）都已落地、双真机验证、release 性能复测通过。**接下来要做的是**：波次 4 剩余的 **P3 学习/生词本、P4 设置/我的** 等屏的 Trancy 对齐、首页/播客的**动态取色氛围背景**，以及收尾（旧数据兼容验证、性能文档回填、发版）。

---

## 1. 项目与技术栈

- 仓库：`github.com/Daizhouhui/Kissly`（私有）；本机主目录 `C:\Users\KNNY\Desktop\Code\Kissly`
- 应用：**Kissly** —— YouTube 视频/播客 + 双语字幕 + 查词 + 生词/学习（闪卡）+ WebDAV 同步的移动 App
- 技术栈：Expo ~58 · React 19.3 · expo-router · React Native（Android + iOS 双端）· zustand · jest
- 版本：`1.4.4-preview.20261225.8`（versionCode 44）。⚠️ 预览版版本号里的日期是**定版日期**，不是构建日期
- UI 三语：zh-CN / zh-TW / en-US；仓库文档、提交信息以中文为主

### 目录地图

| 路径 | 内容 |
|---|---|
| `app/` | expo-router 路由（30 条）：`(tabs)/index`（首页视频）、`(tabs)/podcast`、`(tabs)/learning`、`(tabs)/me`；`player`、`vocabulary`、`favorites`、`history`、`channel`、`subscriptions`、`add-subscription`、`settings/*`（13 屏）、`youtube-account`、`watch`（深链壳）、`learning-stats` 等 |
| `src/core/` | 纯逻辑层（无 UI）：`foundation`（主题基座/i18n/storage）、`settings`、`youtube`、`captions`、`translate`、`learning`、`library`、`sync`（WebDAV）、`i18n.ts`、`subtitleTypography.ts`、`subtitleWeights.ts` 等 |
| `src/player/` | 播放器：`PlayerScreen.tsx` + `ui/`（`AmbientBackdrop`、`TranscriptList`、`WordPanel`、`MorePanelMain`、`primitives`、`theme` 等） |
| `src/ui/` | 共享 UI：`components/`（`EmptyState`、`NavHeader`、`UnderlineTabs`、`SearchField`、`Skeleton`、`Chip`…）、`theme/`、`feed/`、`toast/`、`alert/`、`error-boundary/` |
| `src/app/screens/` | 各屏实现：`feed`、`podcast`、`learning`、`me`、`settings`、`channel`、`subscriptions`、`shared`（`VideoCard` 等）、`watch`、`not-found` |
| `src/themePalette.ts` · `src/theme.ts` · `src/tokens.ts` | 主题 token：语义键 + OKLCH 派生；`RADIUS`/`space`/`shadow`。**全库没有字号 token**（字阶需按屏替换） |
| `test/` | `unit/`、`component/`、`architecture/`（`check:arch` 架构执法）、`fixtures/`、`setup/`、`support/` |
| `docs/` | `architecture/*.md`（11 个模块设计文档）、`development.md`（开发规范，必读）、`local-debug.md`（真机调试手册，必读） |
| `scripts/` | `dev/device.sh`、`dev/smoke.sh`、`quality/perf-*.sh`、`release-preview.mjs` 等 |
| `handoffs/` | 仓库内仅 `cleanup-plan.md`（波次 3 清理计划存档） |

---

## 2. 当前 Git 状态（2026-12-29 核对）

- `dev` = **32f9c23** —— 唯一主线，含全部重构成果（波次 0–4）
- `refactor/main` = c7984b0 —— 重构期集成分支，已合入 dev，使命完成
- 所有 `refactor/*` 分支（波次 1–3 模块分支 + 波次 4 播放器组 5 条 + 首页组 5 条）**都已合入 dev**
- `main` = 0879b97（12-20，1.4.0 时代旧主线）；`dev-b` / `dev-c` = 12-23 的旧开发分支，均已合入 dev
- tag：`refactor-start`（= 6ecd5eb，重构起点 / dev 冻结点）、历史 `v1.4.x` 系列
- 合并拓扑：波次 0–4 以 merge 提交进 `refactor/main`；最终 `refactor/main` 以 `--no-ff` 合入 `dev`（32f9c23，零冲突）

> 仓库 `AGENTS.md` 仍是重构前写的分支/设备规则（`dev` 主线、`dev-b`/`dev-c` 副线、`main` 归档）。重构期间 dev 冻结、所有工作走 `refactor/*`；现在 dev 已恢复为唯一主线——日常开发直接基于 `dev`。
> 所有 `refactor/*`、`dev-b`、`dev-c` 分支已可删除（保留 `dev`、`main` 与 `refactor/main` 即可）。

---

## 3. 重构做了什么（波次 0–4 摘要）

### 波次 0（准备）
- 从 `dev@6ecd5eb` 切出 `refactor/main`，打 tag `refactor-start`，dev 冻结
- 产出规格：11 个模块的边界与依赖（foundation → settings → youtube-data → captions-store/translation/learning → library/sync → player → app-shell + quality-infra）

### 波次 1–2（代码重写）
- 11 个模块逐个重写：`src/core/**` 纯逻辑层、`src/player/**` 播放器、`src/app/**` 壳页面（30 路由）、`src/ui/**` 共享组件库
- 老数据首启迁移：旧 `kissmobile.app` 单快照 → 新 `kissmobile:settings` + `kissmobile:learning.*.v1` + `kissmobile:library.subscriptions.v1` 等键
- 缺口闭环 G1–G10（youtube-data / translation / learning / settings 的遗留能力吸收）
- 验收基建：`smoke.sh` 双真机冒烟、`perf-*.sh` 性能脚本、清理计划

### 波次 3（验收与收口）
- 双真机验收（小米15 Pro + 红米K50）：P0/P1 清零，结论「可收口」；19 项修复（查词 / 同步 / 缓存 / 深链 / 性能标记 / 重音词 / 画质回滚等）
- 死代码清理：**371 文件、−55,222 行**；评审收尾（054 KV 回滚、055 重音词门）

### 波次 4（Trancy 风格 UI 重构，已完成 P1 + P2）
- 设计规格 KISA-21 v1.2 + 样式系统盘点 KISA-22（见 §4 与附件）
- **P1 播放器**（kissly#18，head 2c541ed）：
  - themePalette 换肤；内缩圆角视频卡；**5+4 双排控制区**（8 个入口全保留：自动连播虚线圆+▶ / 上一句 / 64dp 实心圆播放 / 下一句 / 横竖屏 + AI / 字幕样式 / 波形倍速 / 耳机）
  - **AmbientBackdrop** 封面模糊动态氛围底（已动态取色）
  - 逐句稿：当前句紫 700 + 卡拉OK逐词高亮（已唱淡出 0.6、当前词 `aiAccent`）、邻句灰 500 无时间行、时间行上移仅当前句显示；双字幕条纵向布局（去卡片底/色条）
  - 查词面板重排：X 左 / ❤✓ 右、词名 30/800、例句卡紫高亮、tag 淡紫 pill、Sheet 居中标题
  - 画质 / 更多设置弹层 Sheet 化：RowGroup 行卡、开关白钮✓、行高 64、chip 双态 44 触达
  - 字幕字号三面统一走 `subtitleTextMetrics`（公式零改动；22 条断言迁入 `test/unit/subtitle-typography.test.ts`）
- **P2 首页组**（kissly#25，head f2da55c）：
  - 首页/feed：整宽搜索 pill、56dp 圆头像频道条（附回归锁测试，修掉「巨型竖条」故障根因）、行卡形态、头部右上收藏/历史 44dp 圆入口、网格/行卡标题 2 行
  - 搜索页、订阅列表、频道详情页 Trancy 化；收藏页下划线 tab；历史页工具行（缩略图缺失时按 YouTube ID 推导封面兜底，仅展示层）
  - 底部导航双端：Android pill 56×34 r17 + 激活单色；iOS NativeTabs 同步单色
  - 共享：`NavHeader` 大标题 30/800、`EmptyState` 柔光插画空态、`UnderlineTabs` 提为共享组件（`src/ui/components/UnderlineTabs.tsx`）
  - 播客页随首批共享组件对齐（氛围光 `strength="strong"`）
- 新 token 已入 `themePalette.ts`：`aiAccent` `aiAccentSoft` `onAiAccent` `countNew` `countLearning` `countReview` `chipBorder` `tabActivePill` 等
- 合并后 dev 复验：**tsc 0 错 · jest 1140 passed / 11 skipped · check:arch 799 passed · lint 干净**

### 门禁 7（release 性能复测，双真机，APK vc44）——已收口
| 项 | 红米K50 | 小米15 Pro | 判定 |
|---|---|---|---|
| 冷启动 | 1.45s（门禁 ≤3.5s） | 1.12s（门禁 ≤2s） | ✅ |
| 播放页进入 | 3.5s（门禁 ≤4s）✅ | 首行字幕 ≈2.9s（门禁 ≤2.5s）⚠️ | 见下 |
| 滚动流畅度 | 118 FPS（≥50） | 120 FPS（≥55） | ✅ |
| 30min 内存浸泡 | 稳态零增长；12 轮弹层开关 | +0.52MB/min；88 轮弹层开关 | ✅ |

- 小米「播放页进入」超门禁 0.25–0.4s → 干净视频 ×5 归因复测：**播放器壳首帧 ≤0.5s 达标，超时全部来自 YouTube 字幕网络拉取**（非代码问题），转 dev 包相对复采
- 旧版「更多设置弹层反复开关 +9~15MB/min」的 P0 问题：**两台均实测未复现**
- P4/P5（埋点类指标）：release 包不适用，待 dev 包复采（可选）
- `refactor/main → dev` 合并已于 2026-12-28 完成（用户拍板）

---

## 4. 设计体系（做 P3/P4 前必读）

> 设计权威：附件 `kissly-trancy-design-spec.md`（原文 KISA-21 v1.2）；现状机制：附件 `kissly-style-system.md`（原文 KISA-22）。以下是要点摘录。

### 4.1 用户口径（定调）
- 只对齐 Trancy 的**界面样式**；业务逻辑保持 Kissly 自己的——不新增、不删除业务功能（Trancy 有而 Kissly 没有的入口不做假装饰；红点角标、长按头像进频道页这类新交互不加）
- Trancy 是「灵活的动态背景」（随内容取色），不是固定一种颜色——播放器已用封面模糊底实现；首页/播客的取色氛围光还没做（见 §5.2）
- 标准是「把当年仿 Trancy 没抠完的细节抠到位」：间距 / 字重 / 圆角 / 图标形态 / 按压态 / 过渡，不是换新风格
- 同一界面两台手机显示本就有差异：按各自屏幕适配验证，不追求像素一致
- 性能是重构版的优势，必须守住（每批跑性能相关验证；旧版卡顿问题不能回退）

### 4.2 设计 token（`src/themePalette.ts`）
- `ThemeColors` 语义键名**一律不动**，只换值 + 新增键；换 `LIGHT_NEUTRAL` / `DARK_NEUTRAL` / `THEME_ACCENTS` 即全局换肤
- OKLCH 自动派生 `primaryDeep/Pressed/Soft/Disabled/onPrimary`（`onPrimary` 自动对比度），`contrastRatio` 有单测
- Trancy 实测目标值（浅 / 深）：

| 项 | 浅色 | 深色 |
|---|---|---|
| accent（实心 pill/大按钮/开关） | `#006689` | `#84D0F8`（实心底 + 深字 `#0B0B0D`） |
| 页面底 bg | `#F5F5FA` | `#110F10` |
| 卡片 surface | `#FFFFFF` | `#242B30`（偏蓝灰） |
| 弹层 sheet 底 | `#EEF4FB` | `#151D21` |
| 主 / 次 / 弱文字 | `#111418` / `#5A5F68` / `#9AA0A8` | `#E8EAED` / `#9BA1A9` / `#6E747C` |
| 次强调紫（当前字幕句/查词高亮/AI） | `#7230D2` | `#A78BFA` |
| AI/tag 淡紫底 | `#E5DCFA` | `#2A2340` |
| 词卡三色（新/学习中/待复习） | `#3B7CF0` / `#E08A00` / `#2FA26B` | 各提亮一档 |
| tab 激活 pill | `#D1E5F3` | `#2F363B` |
| 非激活 chip 描边 | `rgba(17,16,28,0.16)` | `rgba(255,255,255,0.22)` |
| 顶部氛围光（静态兜底） | 玫瑰 `#F4D8DC` → `#F5F5FA` | `#1C1618` → `#110F10` |

- 字阶（dp）：页面大标题 34–40/800；当前字幕句 26/700 紫；译文 20/400；邻句 20/500 灰；列表标题 16/600（≤2 行）；次级信息 13–14/400；设置行标题 16/600、值 15/400 + 20 chevron；大数字 28–34/800 `tabular-nums`；底部 Tab 标签 11/500
- 形状/间距：卡片 r18–20；sheet 顶部 r28；缩略图 r14–18；chip/按钮/搜索框全 pill；图标方块 r14；屏 gutter 20、卡片内边 16、区块间距 24–28、行间 16–18；可点元素 ≥44dp
- 弹层：底部 sheet（drag handle 36×4、标题 28–30、分组圆角行卡 RowGroup r18 行高 ≈64）；开关 teal 底 + 白圆 thumb 内 ✓；空态 = 吉祥物插画 + 16/600 标题 + 14 灰说明（不铺卡）
- 动效：Sheet 250–400ms ease-out（不用 scale(0)）；按压 120–160ms（scale 0.97）；字幕高亮只做 opacity/color；不做入场 stagger

### 4.3 不可破坏的机制（红线）
1. **明暗模式三条不变量**：`useAppTheme()` 是唯一取主题入口（JS 独立状态，仅 system 档读 `useColorScheme()`）；iOS 原生侧由 `app/_layout.tsx` 的 `Appearance.setColorScheme(...)` 锁定（删了会复现「浅色玻璃压深色内容」）；背景由 `src/ui/root-background.tsx` 单层承载 + 首页氛围光 context 注册（`AmbientConfig{scrollY, fadeDistance}`，UI 线程滚动衰减，切主题 240ms 交叉淡入）
2. **播放器深色优先例外**：播放页根底色固定深色（`#110F10` 系），不随主题翻转
3. **字幕字号独立体系**：`src/core/subtitleTypography.ts` 的 `subtitleTextMetrics()` 是唯一来源；`settings.subtitles.fontSize` 钳制 16–28、**刻意不随系统字号缩放**；22 条 jest 断言锁定（`test/unit/subtitle-typography.test.ts`），不要改公式
4. **字号缩放**：正文默认 `allowFontScaling=true`（红线）；全库仅 3 处定位钉死的 overlay 例外；换字号/高度用 `minHeight` 不用固定 `height`，保证 1.0/1.5/2.0 不裁切
5. **无障碍**：TalkBack 标签（`a11y.*` 三语键）、对比度（accent 白字 ≥4.5:1、紫句对浅底 ≥7:1）、触达 ≥44dp 不得回退
6. 当前句/查词高亮用 `aiAccent`（紫），不要复用 `primary`

### 4.4 双端适配
- 屏宽相关布局用 flex / `useWindowDimensions` / 比例 / 断点（360 / 400 / 440dp 三档），禁止为某台手机写死像素
- Android 自定义 Tab 栏与 iOS NativeTabs 是两套实现，各自按规格对齐，不互相攀比截图
- 系统字号 1.0 / 1.5 / 2.0 双端各测

---

## 5. 还没做的（按优先级）

### 5.1 【P0 · 下一批】波次 4 剩余屏：P3 学习/生词本 + P4 设置/我的

设计规格 §2.3 / §2.4 有逐屏映射（原文在附件 `kissly-trancy-design-spec.md`）：

- **P3 学习 / 生词本**（`app/(tabs)/learning.tsx`、`app/vocabulary.tsx`、`src/app/screens/learning/**`、`app/learning-stats.tsx` 等）
  - 学习页：今日目标卡 → 英雄卡（圆环进度分钟 + 「还差 X 分钟」24/700 + 右侧 44 圆钮 + 7 天周条胶囊）；tile 行彩色渐变图标方块（蓝=闪卡、绿=AI Talk、琥珀=跟读，56dp r14）；「知识点」区：选择词本行卡 + 生词本 / 句子两计数卡（红粉 / 蓝渐变图标块 + 大数字）
  - 生词本：大标题 + 5 段 tab（激活 teal 字 + 2.5dp 胶囊下划线——复用共享 `UnderlineTabs`）+ 工具行（共 N 词 + 排序）+ 空态吉祥物插画
  - 闪卡仪表盘（如现有功能对应）：吉祥物+气泡、今天卡（大数字 34/800 + 进度槽 + 三色计数 `countNew/countLearning/countReview` + 全宽 teal CTA h52 r999）、本周日历卡、未来 7 天条形卡
  - ⚠️ Kissly 没有对应功能的 Trancy 元素**不新增**（只统一现有观感）
- **P4 设置 / 我的**（`app/(tabs)/me.tsx`、`app/settings/*` 13 屏、`src/app/screens/me/**`、`src/app/screens/settings/**`、`app/youtube-account.tsx`）
  - 我的：大标题 + 搜索设置 pill + 区头 13/600 灰 + 分组白卡 r18 行高 ≈64（36dp 淡色圆角方块图标 + 16/600 标题 + 右值灰 + 20 chevron + 细分隔线）
  - 设置子页：统一 `SettingsRow` / `FormField` token 语言；外观页用 segmented pill 形态
  - `youtube-account`：WebView 登录页整页深色硬编码（`#0B0812` 系，35 处热点）
  - WebDAV（Trancy 无对应）：按行卡语言补齐观感，**不改语义 / 键名 / 存储格式**
- 已知硬编码热点（KISA-22 盘点）：`settings/subtitle`（1092 行，38 热点）、`settings/translation`（25）、`settings/more`（15）、`settings/webdav`（13）、`vocabulary`（28）、`youtube-account`（35）；字号字面量遍布全库（数百处）——按屏替换为语义字阶

### 5.2 【P1】§7 动态背景（首页 / 播客的内容取色氛围光）
- 现状：`src/ui/feed/AmbientGlow.tsx` 用 `getAmbientGradient(mode, strength)` 的**静态玫瑰渐变**（视频页 soft、播客 strong）；播放器已有 `src/player/ui/AmbientBackdrop.tsx`（封面图模糊铺底 + 渐隐，已动态）
- 要做（规格 §7）：
  - 首屏精选 / 当前频道封面 → 取主色 → 换算氛围 hue → 写入现有 ambient 注册机制（扩展 `AmbientConfig`，加 `{source:'cover', coverUri, ...}` 或 `tint`）
  - 取色可用 `expo-image-manipulator` 缩到 32×32 采样（免原生依赖）或 `react-native-image-colors`；按 OKLCH 选色度最高、亮度中档者
  - **钳制**：浅色氛围 l≥0.92 c≤0.07；深色 l≤0.22 c≤0.05；只作用于低色度面（氛围 / `aiAccentSoft` / `tabActivePill` 级），绝不改文字 / 卡片 / 边框
  - 按 videoId / channelId LRU 缓存；失败 / 离线回退静态；切内容 240–400ms 交叉淡入；系统减动效直接切换；纯装饰层 TalkBack 不播报
- 验证协议：同页两种内容状态各截一张对比氛围 hue 是否随内容变化；对比度单测照跑；滚动衰减 / 回退 / 转场检查

### 5.3 【P1 · 可选】门禁 5/6：旧数据装载 + 跨版本 WebDAV
- 需要**旧版 Kissly APK 或旧数据备份**（用户手头未提供）；有则按 `cleanup-plan.md` §2.6 A/B 做：旧键装载（设置 / 学习 / 订阅 / WebDAV 配置迁移）、旧→新 / 新→旧 / 412 / 坏 JSON
- 迁移逻辑已在 `src/core` 实现并有单测；缺的是真机旧数据实测

### 5.4 【P2】门禁 12：文档回填
- `docs/architecture/performance.md` 回填本次 release 实测数值（见 §3 门禁 7 数字）
- README 版本 / 发布说明（发版前）
- `docs/architecture/*.md` 与实现保持同步

### 5.5 【P2 · 可选】P4/P5 dev 包性能埋点复采
- release 包无 `[KisslyPerf]` 埋点；P4/P5（弹层内存类）需 dev 包 + Metro 复采；旧 P0 已在 release 上确认未复现，优先级低

### 5.6 【P3 · 可选】分支清理
- 所有 `refactor/*`、`dev-b`、`dev-c` 已合入 dev，可删；保留 `dev`、`main`（历史归档）、`refactor/main` 与 tag `refactor-start`

---

## 6. 规则与红线（开工前必读）

### 6.1 仓库自带规则（必读，优先级最高）
- 根目录 `AGENTS.md`：分支职责、设备与调试锁定（`.kissly-local.md` 绑定工作树↔设备↔端口；adb 必须带 `-s <serial>`）、构建产物只落 `.artifacts/`、提交规范、发布流程
- `docs/development.md`：开发规范（证据优先、同类问题全 App 排查、双端兼容、真机只测相关但覆盖同类、三次无效果转人工、完成定义 DoD、反模式）
- `docs/local-debug.md`：真机连接、debug 包、热更新手册

### 6.2 重构期定的红线（用户明确）
- **语义红线五条不动**：`kissly://watch` 深链、WebDAV 文件格式与存储键、设置项含义、路由参数名、通知 identifier/channel
- **不参考旧实现**（旧代码只作参考，不照搬；配色也不用参考项目 dual-sub-replay-main 的）
- **不得以关功能当修复**；验收过的行为不回归（例如播放器 8 个工具入口必须全部可达）
- **性能不回退**（每批跑性能相关验证；旧版卡顿是用户最大痛点）
- **无障碍不回退**（TalkBack 标签 / 对比度 / 44dp / 字号缩放）
- **只对齐界面样式，不改业务逻辑**（不新增交互、不做假数据装饰）
- **双端兼容**（Android + iOS；iOS 未真机验证要写明）
- **产物只落 `.artifacts/`**（已在 .gitignore），不进仓库；测完恢复设备状态（竖屏 / 关弹层 / 主题字号复原 / 不留脏数据）

### 6.3 质量门（每批改完必跑）
```bash
npx tsc --noEmit          # 类型 0 错
npm test                  # jest 全绿（基线 1140 passed / 11 skipped）
npm run lint              # eslint + prettier --check
npm run check:arch        # 架构执法测试（基线 799 passed）
npm run test:coverage     # 覆盖率门（CI 会跑）
```
- CI：GitHub Actions（`.github/workflows/`）有质量检查（tsc / lint / jest+coverage / direct-push guard / scope 等 5 项）
- 提交信息：`<type>(<scope>): <中文摘要>`；禁止 `git add -A`；只提交任务相关文件；不提交密钥 / `.env` / 日志 / `.artifacts` / `.kissly-local.md`
- 禁止 force push、禁止改写历史、不覆盖已发布 tag
- 每批要有证据：四门输出 + 真机截图（浅 / 深 × 字号 1.0 / 1.5 / 2.0，按需要）+ 必要时性能数据

### 6.4 流程约定（重构期间实际执行）
- 小步、可回退：一批 = 一个可独立验证的范围；改完跑四门 + 真机走查（对应设备）
- 新功能 / 大改走分支 → PR（先 draft、评审 findings 清零再 ready）→ **用户批准后才合并**
- 真机同一时间只给一个线程 / 一个 AI 用（避免 adb 抢占）；改代码的线程不要同时操作同一台手机
- 设计规格与实现冲突时以设计规格为准；规格没写的按「同类问题全 App 排查」和成熟产品惯例处理
- 同一真机测试连续 3 次无预期效果 → 停手，写 `docs/human-test-<时间>.md` 交真人

---

## 7. 设备与环境

### 7.1 两台真机（ADB 接在 knny）
| 设备 | serial | 型号 | Metro 端口 |
|---|---|---|---|
| 小米15 Pro | `b12d7be2` | 2410DPN6CC | 8082 |
| 红米K50 | `XWM74DI7TGV4MVU4` | 22041211AC | 8081 |

- ADB：`C:\Users\KNNY\AppData\Local\Android\Sdk\platform-tools\adb.exe`；优先用 `scripts/dev/device.sh`（自动读 `.kissly-local.md`、加 `-s`）
- 当前两台手机装的是 **release 包**（vc44，1.4.4-preview.20261225.8，数据保留）；要做 Metro 热重载需重装 debug 包（`npx expo run:android --device <serial>`，或本机已有 `app-debug.apk` + `device.sh reverse` / `reload`）
- 网络注意：小米15 Pro 上 YouTube 直连常超时（视频加载 / 字幕拉取慢，非 UI 问题）；红米网络较稳
- 设备身份以此表为准（历史文档曾把两台标反，已纠正）

### 7.2 构建与发版
- GitHub Actions `build.yml`：`workflow_dispatch`（platform: both / android / ios）或推送 `v*` tag 触发；android 产物 artifact `kissly-android`（`app-release.apk`）
- release APK 用 debug 证书签名 → `adb install -r` 可覆盖安装并保留数据
- 最近一次构建：run 52195744179（refactor/main@c7984b0，成功）；APK 本地副本 `C:\Users\KNNY\.capy\work\KISA-23\app-release.apk`（sha256 301e3cce…）
- 发版：按 README「发布版本」——`npm run release:preview` 或手动升版本（`package.json` version、`app.json` ios.buildNumber / android.versionCode）→ 写 `.github/release-notes/v<version>.md` → 提交推送 → 打 `v<version>` tag 推送（不覆盖已发布 tag）
- **不要发版**，除非用户明确要求

### 7.3 机器与网络
- knny（用户 Windows 笔记本，i5-8300H / 16GB）：本地开发 / 真机；仓库 `C:\Users\KNNY\Desktop\Code\Kissly`；**knny 直连 api.github.com 不通**，`git push/fetch` 可以
- 云主机 instabox-knny-linux（Debian 13，4C/8GB，免费档有运行预算、会冷却 / 停机；`/data` 磁盘 94% 满）：重构期间用于并行构建与云端线程；**当前已停止**，不是必需品
- WebDAV 测试服务器（重构期在 instabox docker 起的，127.0.0.1:18080）随主机停机大概率不在；需要时重搭
- 参考项目（只读）：`C:\Users\KNNY\Desktop\Code\dual-sub-replay-main`（旧原生 Android 版，业务逻辑参考，配色不用）

---

## 8. 文档索引（本次重构产出）

**在仓库里（直接可读）**
- `AGENTS.md`、`docs/development.md`、`docs/local-debug.md`、`docs/architecture/*.md`（11 篇模块文档）、`handoffs/cleanup-plan.md`

**在 Captain 的 Capy artifacts 里（不在仓库；本次随文档附带副本）**
- `kissly-trancy-design-spec.md` —— 原文 KISA-21 v1.2《Trancy 对齐设计规格》：tokens、字阶、逐屏映射 P1–P4、themePalette 映射表、动态背景 §7、双端适配 §8 → **P3/P4 的设计权威**
- `kissly-style-system.md` —— 原文 KISA-22《样式系统机制说明》：token 体系、明暗不变量、字号缩放 / 无障碍、共享组件盘点、每屏影响面、30 路由清单
- 其他（需要时向用户索取）：`cleanup-plan.md`（12 项门禁、老数据兼容 §2.6、收口步骤 §3、发版前检查 §3.4）、`release-retest-manual.md` / `release-retest-checklist.md`（P1–P6 性能复测口径）、各波次实现报告（含 KISA-24 / KISA-25 波次 4 报告与 release 复测数字）
- Trancy 参考截图 19+ 张（`renders/KISA-21/trancy-ref/`，另有 `dynamic/` 两张对比图）；Kissly 波次 4 验证截图（`renders/KISA-24/kissly/` 23 张、`renders/KISA-25/` 19 张）

---

## 9. 建议的开工步骤（给接手的 AI）

1. 读 `AGENTS.md`、`docs/development.md`、`docs/local-debug.md`；`git status` / `git log --oneline -10` 确认在 `dev@32f9c23` 或其后
2. 跑四门确认基线绿：`npx tsc --noEmit`、`npm test`、`npm run lint`、`npm run check:arch`
3. 读设计规格 §2.3 / §2.4（P3 / P4 逐屏映射）+ `style-system.md`；对照现状代码（learning / vocabulary / me / settings）
4. 从 **P3 学习 / 生词本** 或 **P4 设置 / 我的** 起一批（也可先做 §7 动态背景：工作量小、用户点名要过）；每批：token / 共享组件先行 → 逐屏 → 四门 → 真机截图（浅 / 深、字号 1.5× / 2.0×）→ 提交
5. 完成后更新 `docs/architecture/*.md`（如涉及）与 `performance.md`；发版前走 README 流程

---

## 10. 常见坑（重构期踩过）

- **node_modules 共享**：本机多个 worktree 的 `node_modules` 是指向同一个真实目录的 junction / 硬链接；不要在不同 worktree 并发跑 `npm install`
- **prettier 漂移**：`npm run lint` 含 `prettier --check .`；合并后若有格式漂移，`npx prettier --write <files>` 修掉（重构期出现过 4 个文件的既有漂移）
- **CI direct-push guard**：从平台侧直接推分支偶尔红，属竞态，重跑即可
- **Jest 需要 `.artifacts/` 目录存在**（CI 里已处理；本地新建 worktree 时 `mkdir -p .artifacts`）
- **字幕字号公式有测试锁定**（`subtitleTextMetrics` 16–28），别动公式
- **架构执法**：`check:arch` 会拦「player UI 不得 import legacy src/ui」这类边界（例如字幕度量工具已迁 `src/core/`）
- **历史遗留的 `scripts/test-*.mjs`**：旧版 node 测试已退役，断言已迁 jest；`build.yml` 里的 `test-*.mjs` 循环是历史残留（如遇缺失可忽略/清理）
- **真机装包**：release 包（debug 证书）可 `install -r` 覆盖 debug 包并保数据；测完记得还原主题 / 字号 / 朝向
