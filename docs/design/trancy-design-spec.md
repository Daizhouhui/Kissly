> 说明：本文件是 Kissly 重构波次 4 的设计文档原件（Capy 线程 KISA-21，v1.2，2026-12-27），随《Kissly 重构交接文档》一并交付给接手的 AI。
> 文中出现的线程编号、工作树路径、截图路径是当时 Capy 协作环境的历史记录，外部 AI 无需访问；设备分工以交接文档 §7.1 为准（小米15 Pro = b12d7be2，红米K50 = XWM74DI7TGV4MVU4）。

# KISA-21 · Trancy 对齐设计规格（波次4 全局设计权威）

> **版本 v1.1 · 2026-12-27 · 本文件是波次4 全部 UI 线程（含 KISA-24/25）的设计权威。**
> 任何线程与本文件冲突时以本文件为准；修改请在下方登记。
> **版本记录**：v1.0 首版（tokens+逐屏映射）；v1.1 增加 themePalette 令牌映射、Trancy 各屏形态文字描述；v1.2（2026-12-27）按用户补充与 KISA-22 盘点校准：新增 §7 动态背景（内容取色，扩展首页氛围光注册机制）、§8 双端适配、§1.5 缺失语义键（aiAccent 系/计数三色/chip 双态）、§1.6 与现状机制的校准（37 键 + OKLCH 派生、三条明暗不变量、播放器深色优先例外）。
>
> **配套文档**：KISA-22《样式系统机制说明》`handoffs/KISA-22/style-system.md`（+ inventory.json / screen-impact.json）描述现状机制与硬编码热点，本文只定目标；实现线程两份对照使用。

- Trancy 参考截图（本线程已采，19+ 张）：`C:\Users\KNNY\.capy\worktrees\jam_01MAVR3YMFJNE1WEVDCKXY3AKQ\kissly\.artifacts\trancy-ref\`（本线程不再用真机，24/25 补采的同名文件放各自 worktree `.artifacts/trancy-ref/`，以本目录为初始权威）。
- Captain artifacts 镜像：`~/.capy/artifacts/captain-captain-etwzk8/renders/KISA-21/`（trancy-ref/ + kissly-current/）。
- Kissly 现状截图（本线程采）：同 renders 镜像 kissly-current/；验收期旧图 172 张在 `C:\Users\KNNY\.capy\worktrees\jam_01MAVA8HQ1W3HN6JM75CVWQ16Y\kissly\.artifacts\acceptance-20261227\`。
- 色值为 PowerShell 位图采样实测；文字像素受抗锯齿影响，标 (≈) 的允许 ±10 内微调。

## 0. 采到/没采到

- 采到（浅色）：视频首页、视频首页列表滚动态、播客、学习、我的、我的-滚动(设置列表)、外观弹层、生词本(空态)、闪卡仪表盘、播放器(初始/播放中)、查词弹层、播放器更多设置、Premium 会员墙。
- 采到（深色）：外观弹层、视频首页、学习。
- 会员墙内才有的：字幕样式设置弹层（底部工具栏第二个图标与 AI 图标都会跳 Premium 会员墙），未采到。实现时按「更多设置」弹层的形态自行延伸，观感一致即可。
- 未采到：竖排/横排全屏播放器、查词面板滚动态（滚动无更多内容）。Trancy 无 WebDAV/账号同步页，按其行卡语言自行补齐。

## 1. 设计 tokens（Trancy 实测）

### 1.1 色彩

**主强调色（控制、激活态、CTA）**

| 用途 | 浅色 | 深色 |
|---|---|---|
| accent（实心 pill/大按钮/开关） | `#006689` | `#84D0F8`（实心底+深色文字 `#0B0B0D`） |
| accent 上文字 | `#FFFFFF` | `#0B0B0D` |
| 顶部氛围光起点（首页/播客） | 玫瑰调 `#F4D8DC` → 页面底 `#F5F5FA`（约 60% 屏高内淡出） | 顶部暖紫褐 ≈`#1C1618` → `#110F10` |

**次强调色（学习/字幕文字/AI 元素）**

| 用途 | 浅色 | 深色 |
|---|---|---|
| 当前字幕句、查词高亮词、AI 图标 | 紫 `#7230D2`（实测最大饱和像素；成色 ≈`#7C3AED`） | ≈`#A78BFA` |
| tag/徽章底（固定搭配、B1） | 淡紫 `#E5DCFA` (≈) | ≈`#2A2340` |
| 词卡内计数色：新卡=蓝、学习中=橙、待复习=绿 | 蓝 ≈`#3B7CF0`、橙 ≈`#E08A00`、绿 ≈`#2FA26B` | 各自提亮一档 |

**中性面**

| Token | 浅色 | 深色 |
|---|---|---|
| 页面底 bg | `#F5F5FA` | `#110F10` |
| 卡片/surface | `#FFFFFF` | `#242B30`（偏蓝灰，注意不是纯黑灰） |
| 弹层 sheet 底 | `#EEF4FB` | `#151D21` |
| 列表行（feed，无卡片感） | 直接铺在 bg 上，仅缩略图是面 | 同 |
| Tab 栏 | `#E8EFF6`(实测带蓝) / Kissly `#F1F0F5` 可保留但需带模糊/轻渐变 | `#1A2026` |
| 非激活 filter chip | 透明底 + 1dp 灰描边（`#C9CBD4` (≈)，不填充） | 描边 `#3A4248` (≈) |
| 激活 filter chip | `#006689` 实心白字 | `#84D0F8` 实心深字 |
| 搜索框 | 氛围光上的半透明加深：≈`rgba(0,0,0,0.06)` 叠加（实测合成 `#E3D4D9`） | `#1E2327` (≈) |
| 主文字 / 次文字 / 弱文字 | `#111418` / `#5A5F68` / `#9AA0A8` (≈) | `#E8EAED` / `#9BA1A9` / `#6E747C` (≈) |
| 禁用行文字 | `#9AA0A8` + 行内小灰字注释 | 同档提亮 |

当前 Kissly `src/themePalette.ts` 的中性色已对 Trancy（注释也写明），主要差距是：
1) 顶部氛围光是"主题色相的柔光"，Trancy 是**玫瑰色相**且视频/播客页更浓——需要按页面给 ambient hue（视频/播客=玫瑰，学习=中性无氛围或极弱）；
2) 深色卡面应偏蓝灰 `#242B30` 而非 `#141318`；
3) light accent `#0E7490` → `#006689`；
4) 缺次强调紫（`#7C3AED` 系）与 tag 淡紫底。

### 1.2 字体层级（Trancy 实测像素/1.2 换算 ≈ dp）

| 层级 | 规格 | 用处 |
|---|---|---|
| 页面大标题 | 34-40dp，800，紧字距 | 视频/播客/学习/我的/生词本/闪卡页首 |
| 当前字幕句 | 26dp，700，紫，可点击词带 2dp 下划线（下划线可留 8dp gap） | 播放器 |
| 字幕译文 | 20dp，400，主文字 | 当前句下方 |
| 邻句 | 20dp，500，`#9AA0A8` | 上下文句子 |
| 列表标题 | 16dp，600，最多 2 行 | 视频/播客行 |
| 次级信息 | 13-14dp，400，次文字 | 频道名、时长、相对时间 |
| 设置行标题 | 16dp，600；值 15dp，400 右侧 + 20dp chevron | 我的/设置/弹层 |
| 大数字 | 28-34dp，800，`fontVariant:'tabular-nums'` | 闪卡 0 张、统计 |
| 底部 Tab 标签 | 11dp，500 | 全部 Tab |

### 1.3 形状/间距/组件参数

- 圆角：卡片 18-20；弹层 sheet 顶部 28；缩略图/视频卡 14-18；chip/按钮/搜索框 全 pill；图标方块 14。
- 间距：屏 gutter 20；卡片内 padding 16；区块纵向间距 24-28；列表行间 16-18。
- 触达：一切可点元素 ≥ 44dp（Trancy 的 chip 高 ≈44，我的行高 ≈64）。
- 底部导航：图标 24dp 装在 ≈56×34dp pill 里（激活态浅蓝 `#D1E5F3`/深色 `#2F363B`），标签在下；非激活无底。Kissly 已是 pill 形态，对齐色值即可。
- 弹层：Trancy 的外观/查词/更多设置都是**底部 sheet**：drag handle（36×4 圆条）+ 标题 28-30dp + 分组圆角行。查词面板是 100dp 高度起步可拉全屏的 sheet。
- 开关：teal 底 + 白色圆形 thumb 内嵌 ✓；关闭态灰底。
- 列表行内图标：36dp 圆角方块，淡色 tint 底（如设置行图标）。
- 空态：吉祥物插画 + 16dp 600 标题 + 14dp 灰说明；不铺卡片。

### 1.5 缺失语义键（现 37 键中没有，命名风格与 themePalette 一致）

> KISA-22 确认现 `ThemeColors` 37 个语义键已覆盖中性面/主色/状态/glass；下面这些是 Trancy 观感必需但体系缺失的，新增键（`ThemeColors` 加字段 + 两套中性表 + OKLCH 派生可复用）：

| 新键 | 浅色 | 深色 | 语义 |
|---|---|---|---|
| `aiAccent` | `#7230D2` | `#A78BFA` | Trancy 次强调紫：当前字幕句、查词高亮词、AI 图标/徽章前景 |
| `aiAccentSoft` | `#E5DCFA` | `#2A2340` | AI/tag 淡紫底（固定搭配、B1、AI 字幕徽章底） |
| `onAiAccent` | `#FFFFFF` | `#0B0B0D` | aiAccent 实心上的文字 |
| `countNew` | `#3B7CF0` | `#7FA8FF` | 词卡计数·新卡（蓝） |
| `countLearning` | `#E08A00` | `#F0B45C` | 词卡计数·学习中（橙） |
| `countReview` | `#2FA26B` | `#6ED49A` | 词卡计数·待复习（绿） |
| `chipBorder` | `rgba(17,16,28,0.16)` | `rgba(255,255,255,0.22)` | filter chip 非激活态描边 |
| `tabActivePill` | `#D1E5F3`（动态背景下随氛围 hue 淡化，见 §7） | `#2F363B` | 底部 Tab 激活 pill 底 |

不要复用 `primary` 承载紫色语义（primary 是主题色/品牌色，紫色是 AI/学习语义色，两套独立）。计数三色可再派生 `*Soft` 软底（OKLCH 同工具）。

### 1.6 与现状机制的校准（KISA-22 盘点结论，实现线程必读）

1. **主题已是全 token 化**：`src/themePalette.ts` 37 个语义键 + OKLCH 自动派生（primaryDeep/Pressed/Soft/Disabled/onPrimary 自动对比度）。换 `LIGHT_NEUTRAL`/`DARK_NEUTRAL`/accent 值即全局换肤，**键名一律不动**；本文 §5 表即换值清单。
2. **全库没有字号 token**：数百处内联 `fontSize/fontWeight` 是现状，§1.2 字阶就是它们的归宿——实现时按屏替换为语义字号（建议在 `src/theme.ts` 增设 `type` 层级对象，见 §1.2 命名）。
3. **明暗模式三条不可破坏机制**：(a) `useAppTheme()` 是 App 主题唯一入口，JS 侧独立状态，system 档才读 `useColorScheme()`；(b) iOS `app/_layout.tsx` 的 `Appearance.setColorScheme(...)` 锁原生侧（删掉会复现浅色玻璃压深色内容的回归）；(c) 背景由 `src/ui/root-background.tsx` 单层共享承载 + 首页氛围光 context 注册（`AmbientConfig{scrollY, fadeDistance}`，UI 线程衰减、切主题 240ms 交叉淡入）。**动态背景（§7）直接扩展这条机制，不另起炉灶。**
4. **播放器是深色优先例外**：`src/ui/playerStyles.ts`（937 行 StyleSheet、62 hex/25 rgba/39 fontSize，全库最大硬编码热点）root 固定深色 `#0B0812`，不随主题翻转。P1 播放器批次的样式替换全部落在这个文件。
5. 字幕字号是独立体系（`subtitleTypography.ts` 钳制 16–28、刻意不随系统缩放、`test-subtitle-typography.mjs` 锁定）——字幕字号体系不动，只改视觉。
6. 收敛现存 21 处 `theme.dark ?` 手写分支为 token，不逐屏保留暗色三元。

### 1.4 动效要点（依 emil-design-eng / expo 技能）

- Sheet 进出 250-400ms、ease-out；进入不使用 scale(0)（用 0.95+opacity）。
- 播放/暂停按钮 120-160ms 按压反馈（scale 0.97）；字幕句高亮切换用 opacity/color 过渡，不加位移动画。
- 列表/Tab 切换不做入场 stagger；键盘操作路径（词查询、暂停）零动画。

## 2. 逐屏映射（Kissly ↔ Trancy）

### 2.0 Trancy 各屏形态文字描述（供不依赖截图施工）

**视频首页（浅色）**：顶部氛围光玫瑰调从屏幕顶渐隐至 `#F5F5FA`。大标题「YouTube」40dp/800 左对齐，正下方整宽搜索 pill（高 ≈52、全圆角、半透明深色叠加、左放大镜+占位文字）。右上同一行有两个 44dp 圆形图标钮（火焰=热度榜、视频库=收藏/歌单）。搜索行下是横滑圆头像条：56dp 圆头像（右上 12dp 红点角标）、头像下 9.5dp 灰昵称（可选）、末尾 56dp 圆角方块「+」。再下是精选卡：r18 大卡，内嵌 16:9 缩略图，右下角「▶ + 迷你进度条 + 剩余分钟」深色胶囊。再下 filter chip 行：激活「全部」=teal 实心白字 h44 全圆角；「观看中」「AI」=透明底 1dp 灰描边；行尾 44dp 圆形 icon-menu 钮（切换布局）。列表为行式（无卡片底）：左 168×94 r14 缩略图、右侧标题 16/600 两行、频道名 13 灰、`时长 · 相对时间` 13 灰。底部 Tab 栏见 §1.3。

**播客页**：与视频首页同构，差异：头像为 56dp 圆角方块（r14）；列表缩略图正方形 108×108 r14；行内时长前可带紫色「AI 字幕生成」小徽章图标；氛围光更浓（整页偏玫瑰粉）。

**播放器（竖屏，浅色）**：页面底为暖玫瑰 `#E4DBDB`(≈) 系。顶部行：左 44dp 圆形返回钮；视频为**内缩圆角卡**（左右 16、r18）。视频下方：`当前时间`（14 tabular 灰）行 + 右侧 AI✨ 与 ❤ 两个图标。主体 transcript：当前句 26dp/700 紫 `#7230D2`（可点词下划线），其下紧贴译文 20dp/400 黑；上文与下文句子 20dp/500 灰 `#9AA0A8`（越远越淡可不做，统一灰即可）。之后：细进度轨（3dp 轨、全宽）+ 两端时间（左已播、右总长）。播放控制排 5 键：`自动连播（虚线圆+▶）`、`上一句`、`64dp teal 实心圆 播/停`、`下一句`、`横竖屏切换`（图标大小 22-24，键距均分，主键唯一实心）。最底工具排 4 个 44-48dp 圆形浅底图标钮：`AI`、`字幕样式`、`波形/倍速`、`耳机/听力模式`。点词→底部查词 sheet（见下）。播放中点句或词会自动暂停。

**查词面板**：底部 sheet（起步 ≈45% 屏高、r28、可拖全屏）。头部行：左 X 44dp 圆钮、右 ❤ 与 ✓ 两个 44dp 圆钮（浅描边）。词名 30dp/800 + 紧随的发音喇叭图标；释义 18dp/500。例句卡：底 `#EEF4FB`、r14、内边 16：英文 16/600 其中高亮短语紫色、译文 14 灰、右端喇叭。下方 tag pill 行：淡紫底 `#E5DCFA`、紫字、h30 全圆角（如「固定搭配」「B1」）。再下词典条目行：词 16/700 + 词性释义 14 灰 + chevron，行高 ≈56、细分隔线。

**更多设置（播放器内）**：全屏 sheet、顶部 handle + 居中标题 28/700 + 左 X。行分组成圆角卡（r18 白卡，行高 ≈64）：switch 行（teal 底白 thumb 内 ✓）、值+chevron 行、双行禁用行（主文字灰 + 13dp 注释如「仅 AI 字幕可用」+ 灰 switch）。

**学习页**：大标题「学习」+ 右上搜索/新增圆钮。英雄卡 r18：左 64dp 圆环进度（环内「1 分钟」）、中间「还差 14 分钟」24/700、右侧 44dp 圆钮；卡内下部 7 天周条（7 个 44dp 胶囊：星期字+下圈完成环）。其下 tile 行：闪卡（蓝渐变 56dp r14 图标块 + 标题/副标题 + chevron）、AI Talk（绿）、跟读（琥珀）。「知识点」区标题 20/700；选择词本行卡（56dp 彩色小图 r14）；生词本/句子两计数卡（红粉/蓝渐变图标块 + 大数字 0）。「收藏」区往下。

**生词本**：大标题 + 右上锚点图标/更多圆钮；其下 5 段 tab（生词/学习中/复习中/熟练/已掌握，激活=teal 字+底部 2.5dp 胶囊下划线）；工具行「共 0 词」+ 右「最近收藏 ⌄」排序 dropdown；空态：吉祥物插画 ≈200dp 高 + 标题 16/700 + 说明 14 灰（居中，不铺卡）。

**闪卡仪表盘**：左上吉祥物 ≈120dp + 右侧灰色气泡「🔥 今天学一次，开始连续打卡」；「今天」卡：大数字「0 张」34/800 + 右侧灰字 + 通栏进度槽 + 三色计数行（新卡蓝/学习中橙/待复习绿，数字 tabular）+ 全宽 teal 大 CTA（h52 r999）；「本周」卡（7 日历数字格，今日灰底圆点）；「接下来 7 天」卡（7 根绿色小横条+日期）；生词本/学习词本两张并排卡（56dp 彩色图案块）。

**我的页**：大标题；搜索设置 pill（同首页搜索样式，白底）；区头 13/600 灰（「账号与数据」等）；分组白卡 r18 内行高 ≈64：36dp 淡色圆角方块图标 + 16/600 标题（可带 13 灰副标题）+ 右值灰 + 20dp chevron；行间细分隔线。嵌套设置页同语言。**外观弹层**：底部 sheet：区头「模式」13 teal；三选 pill 段（浅色/深色/跟随系统，激活=teal 实心白字 h44、非激活=surfaceAlt 灰底）；「配色」区：两选大 pill（色点 24dp + 标签 + 右 ✓）。

### 2.1 P1 播放器（KISA-24 负责；`app/player.tsx`、`src/ui/player/*`、`src/ui/WordLookupSheet.tsx`）

| Kissly 现状 | Trancy 对照 | 改什么 |
|---|---|---|
| 视频 16:9 全出血贴边 | 视频为**内缩圆角卡**：左右 16、顶部贴 header 下方、r18、轻阴影 | `styles.videoFrame` 改内缩卡；底层页面底色透出 |
| 控制区 3 键 + 8 图标单 pill | 两排：`[自动播放][上一句][大圆播放64][下一句][横竖屏]` + 4 圆形工具 `[AI][字幕设置][波形][耳机]` | `PlayerBottomActions` 拆两排；Kissly 现有 8 个入口不能消失——8 图标里与 4 工具重复的并入对应弹层，其余进 `更多设置` sheet 或顶栏溢出 |
| 字幕区（transcript 全屏滚动） | 同为滚动 transcript，但**当前句突出**：26dp 紫 700 + 译文 20dp 黑，邻句 20dp 灰；当前句上方一行 `当前时间 + AI✨ + ❤` | transcript 行样式分层（active/emphasis）；顶部时间戳行加右侧 AI/收藏图标入口（沿用现有功能） |
| 进度条细轨+两端时间 | 同形态（已接近） | 保持，微调色值 accent |
| WordLookupSheet | 白 sheet r28：顶部 X 圆钮左、❤圆钮+✓圆钮右；词名 30dp 800 + 发音喇叭；释义；**例句卡** `#EEF4FB` r14 内含紫高亮短语+译文+喇叭；tag 淡紫 pill（词性/CEFR）；词典条目行+chevron | 重排 sheet 头部为三圆钮行；例句卡样式；tag pill；条目行。数据/回调全保留 |
| PlayerMoreSettingsSheet | 全屏 sheet：圆角行分组；行内 switch teal+✓；值+chevron 行；禁用行灰+注释"仅 AI 字幕可用"式小字 | 行视觉统一（`SettingsRow`/`SettingSwitchRow` 换 token），分组圆角卡容器 |

### 2.2 P2 首页/feed + 底部导航（KISA-25 负责；`src/app/screens/feed/FeedScreen.tsx`、`FeedChannelChips.tsx`、`src/ui/feed/FeedHeader.tsx`、`ContinueWatchingDeck`、`app/(tabs)/_layout.tsx`）

| Kissly 现状 | Trancy 对照 | 改什么 |
|---|---|---|
| 大标题+右上搜索/布局两图标 | 大标题下**整宽搜索 pill**（h≈52，r999，喇叭图标+占位文字），右上仅 1-2 个圆形图标钮 | FeedHeader 重排：搜索框独立成行 |
| **频道 chips 巨大竖条（视觉故障）** | 圆形头像横滑条（56dp 头像+红点角标+昵称小字+「+」方块） | 这是当前最刺眼的破相：排查 `SUB_AVATAR_SIZE`/约束，头像条与昵称按 Trancy 恢复；保持长按行为 |
| filter chips 灰底白字 | 激活=accent 实心白字；非激活=透明底灰描边；行尾 list-layout 圆形图标钮 | Chip/FeedFilter 样式 |
| 继续观看 deck 卡片 | 卡 r18 + 进度 pill（▶ + 迷你进度 + 剩余分钟） | 套用 pill 进度形态 |
| 列表/宫格（card 白底） | 行式：左缩略图 168×94 r14、右标题 16/600 两行 + 频道 13 灰 + 时长·时间；无卡片底、无描边；宫格由右上 icon-menu 按钮切换 | 行形态对齐；保留现有布局切换功能 |
| 底部导航 4 tab pill 激活 | 同形态；激活 pill 色 `#D1E5F3`/深 `#2F363B`，图标 24、标签 11 | `_layout.tsx` 色值 |
| 播客页空态居中插画 | 同 IA；列表行同视频但方形缩略图 + **AI 字幕徽章**（紫色小图标）在时长前 | 播客页换行形态+徽章；空态保留 |

### 2.3 P3 学习/生词本（`app/(tabs)/learning.tsx`、`app/vocabulary.tsx`、相关屏）

| Kissly 现状 | Trancy 对照 | 改什么 |
|---|---|---|
| 今日目标卡（双进度条） | 英雄卡：**圆环进度**（分钟）+「还差 14 分钟」大字 + 右侧设置圆钮；下方 7 天周条（7 个胶囊格，含完成环） | 英雄卡换圆环+周条形态 |
| 今日待学 0/0 卡 | 彩色渐变图标方块（蓝=闪卡、绿=AI Talk、琥珀=跟读）r14 56dp + 标题/副标题行卡 | 图标方块语言 |
| 生词本/句收藏/我的收藏/学习统计 4 张平铺卡 | 「知识点」区：选择词本行卡（彩色小图 56dp）+ 生词本(红粉渐变图标)/句子(蓝渐变)两计数卡 | 区块重组，图标渐变方块 |
| 生词本页（Kissly 现有 tabs） | 大标题+5 分段 tab（文字+激活下划线）+ 右侧排序 dropdown + 「共 0 词」工具行 + 空态吉祥物 | tab 形态/工具行/空态插画 |
| 闪卡仪表盘（若有） | 吉祥物+气泡「今天学一次，开始连续打卡」；今天卡（0 张+进度+三色计数+大 CTA）；本周日历卡；未来 7 天条形卡 | 对齐形态（Kissly 若无对应功能不新增，只统一观感） |

### 2.4 P4 设置与其余（`app/(tabs)/me.tsx`、`app/settings/*`、`src/ui/components/SettingsRow.tsx` 等）

| Kissly 现状 | Trancy 对照 | 改什么 |
|---|---|---|
| 我的：搜索设置 + 分组白卡行 | 同 IA；行图标改为 36dp 淡色圆角方块；行高 ≈64；区头 13dp 灰 | 行组件形态 |
| 外观设置页 | Trancy 用底部 sheet：模式三选 pill 段（激活 accent 实心）+ 配色两选（色点+check） | 保留页面路由，内容视觉用 segmented pill；可二选一：就地重排或加 sheet 观感 |
| 设置子页 13 个 | Trancy 嵌套设置同「我的」行语言 | 统一 SettingsRow/FormField token |
| WebDAV（Trancy 无对应） | 按行卡语言自行补齐，观感一致 | 不改语义/键名 |
| Toast/对话框 | Trancy 无可见参照 | 沿用 Trancy sheet/按钮形态即可 |

## 3. 实现顺序建议（给 B 段线程）

1. **先改 token**（§5 的 themePalette 映射），再改屏；各线程才能不漂移。
2. P1 播放器一批（KISA-24）；P2 首页+导航一批（KISA-25）；P3 学习一批；P4 设置一批。
3. 每批截图对照 `renders/KISA-21/trancy-ref/` 同屏位（注意 Trancy 参考图是 1080×2400，对照时按 1.2 缩放坐标）。

## 4. 红线（照录 Captain brief，实现线程必须逐条自检）

- 语义与键名不动：kissly://watch 深链、WebDAV 文件格式与存储键、设置项含义、路由参数名、通知 identifier/channel。
- 验收过的行为不回归；不得以关功能当修复（如播放器 8 个工具入口并入弹层时必须全部可达且功能不变）。
- 无障碍硬指标不回退：TalkBack 标签（现有 a11y.* 文案键全部保留）、对比度（accent 白字 4.5:1 以上、紫句文字对浅底 ≥7:1）、触达面积 ≥44dp。
- 双端（Android/iOS）兼容；`fontScale` 1.0/1.5/2.0 下 tab/chip/行不裁切（minHeight 而非固定 height）。

## 5. themePalette.ts 令牌映射（现值 → 目标值，直接可抄）

> 建议由任一实现线程一次性提交为独立小 PR（token-only），其余批次基于它。`ThemeColors` 字段名不动（红线），只换值；新增字段见末尾。

| Token（现名不变） | 浅色现值 | 浅色目标 | 深色现值 | 深色目标 |
|---|---|---|---|---|
| `THEME_ACCENTS[blue].light` | `#0E7490` | `#006689` | — | — |
| `THEME_ACCENTS[blue].dark` | `#3AABBF` | `#84D0F8`（实心底+深字，`onPrimary` 自动） | — | — |
| `bg` | `#F7F6FB` | `#F5F5FA` | `#0C0B11` | `#110F10` |
| `surface` / `card` | `#FFFFFF` | `#FFFFFF`（不变） | `#141318` | `#242B30` |
| `surfaceAlt` / `inputBg` | `#EFEEF4` | `#EFEEF4`（不变） | `#1B1922` | `#1E2327` |
| `bgElevated` / `raised` | `#FFFFFF` | `#FFFFFF`（不变） | `#1C1A23` | `#151D21` |
| `tabBar` | `#F1F0F5` | `#E8EFF6`（或保留现值+顶部模糊；两可） | `#1A1720` | `#1A2026` |
| `playerBg` | `#F7F6FB` | `#F5F5FA` + 页面级玫瑰氛围光 | `#08070D` | `#110F10` |
| `playerSurface` | `#FFFFFF` | `#FFFFFF`（不变） | `#0C0B11` | `#151D21` |
| `text` | `#17181C` | `#111418` | `#F4F4F5` | `#E8EAED` |
| `textSecondary` | `#5B6069` | `#5A5F68`（≈不变） | `#A6A6AF` | `#9BA1A9` |
| `textTertiary` | `#676C75` | `#9AA0A8`（弱化一档） | `#8B8B95` | `#6E747C` |
| 其余（danger/success/warning/glass 等） | — | 不变 | — | 不变 |

**新增 token（与 §1.5 同名，加进 `ThemeColors` 与两套中性表）**

| 新字段 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `aiAccent` | `#7230D2` | `#A78BFA` | 当前字幕句、查词高亮、AI 图标 |
| `aiAccentSoft` | `#E5DCFA` | `#2A2340` | tag pill、AI 徽章底 |
| `onAiAccent` | `#FFFFFF` | `#0B0B0D` | 紫底上文字 |
| `chipBorder` | `rgba(17,16,28,0.16)` | `rgba(255,255,255,0.22)` | 非激活 filter chip 描边 |
| `tabActivePill` | `#D1E5F3` | `#2F363B` | 底部 Tab 激活 pill 底 |
| `countNew` / `countLearning` / `countReview` | `#3B7CF0` / `#E08A00` / `#2FA26B` | 各提亮一档 | 闪卡三色计数 |

**氛围光（`getAmbientGradient`）**：现状按主题色 hue 染顶部；目标改为**按页面 hue**——视频/播客=玫瑰（hue ≈ 0-10deg，浅色 top l0.92 c0.045、播客 c0.07 更浓），学习/我的=无氛围或极弱。实现建议给 `getAmbientGradient` 加 `hueOverride` 或按路由传入 hue 参数；深色顶部暖紫褐 ≈`#1C1618`。

**硬约束自检**：`#006689` 对 `#FFFFFF` 5.4:1、对 `#F5F5FA` ≈5.2:1（≥4.5 ✓）；`#84D0F8` 对 `#110F10` ≈9:1、其上深字 `#0B0B0D` ≈9:1（✓）；`#7230D2` 对 `#F5F5FA` ≈7.8:1（✓）。改值后跑 `contrastRatio` 单测（themePalette 已有该工具）。

## 6. 已知环境事实（B 段线程注意）

- **本线程（KISA-21）自 v1.1 起不再碰任何真机**；24/25 独占各自手机（24=小米15 Pro、25=红米K50）。
- knny 本机 8081 被另一 worktree 的 Metro 占用（开工时）；本线程 Metro 曾在 **8082**（worktree jam_01MAVR3YMFJNE1WEVDCKXY3AKQ），用 `adb -s XWM74DI7TGV4MVU4 reverse tcp:8081 tcp:8082` 让已装 debug 包（com.kissly.app）加载本 worktree bundle；各线程 Metro 端口按 CREW 分配错开。
- 本 worktree `node_modules` 是指向 acceptance worktree（jam_01MAVA8HQ1W3HN6JM75CVWQ16Y）的 junction；基线 `tsc --noEmit` 与 `npm test`（1103 tests）全绿。
- 小米15 Pro 上 YouTube 直连超时（Kissly 视频黑卡"连不上 YouTube"），Trancy 能放——网络/VPN 环境问题，与 UI 无关；播放器视觉验证注意先打通网络。
- Trancy 已复原浅色、无个人数据入镜像；24/25 用完记得同样复原。
## 7. 动态背景（用户补充：主表面改为内容取色，静态采样值降级为兜底/装饰色）

> Trancy 观察证据：同是视频首页，两次会话的氛围色调与强调色族整体漂移（前次玫瑰氛围 + teal 强调 `#006689`；本次紫粉氛围 + violet 强调 + 淡紫 tab pill，见 `dynamic/dyn-01-home.png` 与 `01-home-videos.png` 对比；精选卡内容已更换）。说明 Trancy 的"背景"不是固定色，而是随内容/系统上下文变化的动态氛围层；其「外观→配色=跟随系统」选项提示部分来自系统动态色。**按用户裁定：Kissly 实现为内容封面取色驱动。**

### 7.1 机制（扩展现有氛围光注册，不另起炉灶）

- 现状：`root-background.tsx` 单层共享背景 + 首页氛围光 context 注册（`AmbientConfig{scrollY, fadeDistance}`，UI 线程滚动衰减、切主题 240ms 交叉淡入）。**扩展点**：`AmbientConfig` 增加内容取色字段（如 `{ source: 'cover', coverUri, mode }`），或在 ambient 注册处传入 `tint`（OKLCH hue+chroma）+ 可选 `accentShift`。
- 数据流：视频/播客页首屏"精选/继续观看"第一张封面（或当前频道头像）→ 取主色 → 换算氛围 hue → 写入 ambient 注册；滚动衰减与切主题交叉淡入沿用现机制。
- 取色管线：RN 侧用图片取色库（`react-native-image-colors` 一类；或 `expo-image-manipulator` 缩到 32×32 再逐像素采样，免原生依赖）拿到 3-4 个候选色（dominant / vibrant / muted），按 OKLCH 选**色度最高、亮度中档**者做 hue 源。
- 钳制（关键）：取出的 hue 只用于氛围光与 `aiAccentSoft`/`tabActivePill` 级低色度面，**绝不直接改变文字/卡片/边框**。氛围 light/chroma 钳制：浅色 `l≥0.92、c≤0.07`；深色 `l≤0.22、c≤0.05`。文本对比度以中性色计算，不受氛围影响——现有 `contrastRatio` 单测照跑。
- 强调色是否随动：Trancy 本次会话 accent 整体从 teal 漂到 violet——实现分两档：默认只漂**氛围 hue**（安全，文字对比度不变）；`accentShift`（主色 hue 跟随氛围，低饱和）作为 P4 可选增强，需先过 `onPrimary`/`primaryDisabled` 的 OKLCH 派生与对比度验证再开。
- 转场：封面色变化（换精选卡/切频道）用 240-400ms ease 交叉淡入；与切主题的 240ms 淡入复用同一机制。滚动衰减不变。
- 缓存：按 `videoId/channelId` 缓存取色结果（LRU，`memoryCaches.ts` 模式），离线/加载失败回退静态值，不阻塞首帧（取色是异步增强，先渲染静态氛围）。
- 无障碍：氛围为纯装饰层，TalkBack 不播报；`prefers-reduced-motion`/系统减动效时取消交叉淡入直接切换。

### 7.2 无内容时的静态兜底色板（即原采样值降级）

- 视频/播客/学习：玫瑰氛围 top `#F4D8DC` → 底 `#F5F5FA`（深色 `#1C1618` → `#110F10`）；播客浓度略高。
- 我的/设置/弹层：无氛围或极弱。
- 播放器：维持 §1.1 播放器暖玫瑰 `#E4DBDB` 系（深色 `#110F10`）。
- 静态值同时是取色管线不可用时的兜底与调试参照；§1.1 其余中性/文字/状态值全部保持静态，不参与动态。

### 7.3 验证协议（交给 KISA-24/25，各自真机执行）

- 用同一组页面在两种不同内容状态（换精选视频/进不同频道）各截一张首页顶部，对比氛围 hue 是否随内容变化（Trancy 参考：`dynamic/dyn-01-home.png` vs `01-home-videos.png`；Kissly 验证同协议）。
- 检查点：文字/卡片对比度不随氛围变化（肉眼+`contrastRatio` 单测）、滚动衰减正常、弱网/封面缺失回退静态、切页 240-400ms 平滑。

## 8. 双端适配（同一界面两台手机不要求像素一致）

- **布局弹性**：一切屏宽相关布局用 flex/`useWindowDimensions`/百分比与 `contentInsetAdjustmentBehavior`，禁止为对齐某台手机写死像素（如把 `168×94` 缩略图写成 `width: 0.31*screenW` 一类要谨慎——小图用固定 dp、大区块用比例/断点）。
- **断点**：以屏宽 ≈360/400/440dp 为三档微调 gutter（16/20/24）与列表列数；`responsive.ts` 已有按宽度档位的先例可扩展。
- **密度/字号**：颜色/圆角/字号 token 全局统一（dp 意义一致）；系统字号缩放 1.0/1.5/2.0 双端各测（allowFontScaling 默认开启是红线，见 §1.6-3）；像素密度差异交给 RN 处理，不在规格内做补偿。
- **色彩**：两台屏的色温/校色差异不追——验证只核对色值写进代码是否一致，不核对两台屏上肉眼是否同色。
- **验证矩阵**：Android（小米15 Pro，KISA-24）与 iOS 模拟器/真机各自截图核对本规格；Android 自定义 Tab 栏与 iOS NativeTabs 是两套实现，各按 §1.3 规格对齐，**不互相攀比截图**。每屏验证以本机截图 + 规格核对为准，另端作为抽检。

