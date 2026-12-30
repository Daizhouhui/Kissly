# Kissly 交接（给下一个会话）

> 更新时间：2026-12-30（Asia/Shanghai）
> 当前分支：`dev` 主线（最新提交以 `git log -1` 为准）
> 用途：**新会话首次只读本文一次**，然后用 `AGENTS.md` + `docs/index.md` 按任务路由读对应文档；不要自动加载整个 `docs/`。

## 1. 接手须知（最重要）

- 用户在另一个会话继续 Kissly 开发。**未收到用户明确“开始/继续”指令前，不要派单、不要改代码、不要动设备。**
- 用户已明确要求恢复**原来的高并发多智能体模式**（总控 Organizer + 多子智能体并行；不在乎 Token 消耗）；当前**没有运行中的 Organizer/子 Agent**。
- 协同流程权威文档：`docs/multi-agent-workflow.md`。用户说开始后，总控与每个子 Agent 开工前必须读它（岗位、派单、并行分支、文件所有权、门禁、合并、中断恢复、报告格式）。
- 开发任务沿用 `dev` 主线集成；并行子任务在独立 worktree / 分支开发，由总控或合并负责人统一合入并验证。
- 先读：`AGENTS.md`（硬规则）→ 本文（只读一次）→ 按任务读 `docs/index.md` 指向的 1~2 份文档。典型例子：**精听/跟读只读 `docs/architecture/speaking.md`，不要读 `learning.md`**。

## 2. 当前状态

- **Wave9 已合入并推送 `dev`（2026-12-30）**：
  - 首页 Trancy 对齐：`FeedTopBar` 全宽吸顶头部（修复旧白块裁切感，上滑 120dp 大标题收起为紧凑条+搜索入口，回顶恢复，卡片文本不缩放）；「继续观看」去标题只留叠放卡（圆角 16）并重排间距；chips 行改为「全部/观看中」+ 右侧布局按钮，频道头像行保留；`FeedLayoutMenu` 锚定浮出面板（列表/网格/大图，当前项高亮+✓，先 `selectionHaptic` 再切换、不循环）；VideoCard 列表/网格/大图与叠放卡视觉精修（`.artifacts/wave9/`）。
  - 播放页竖屏 Trancy 重排：顶栏精简为返回+收藏+更多（分享/倍速移入更多面板可达，循环单句读屏标签修正）；顶栏→视频卡→中间滚动区（精听卡+`TranscriptList`）→底部固定 `ProgressRail`（轨道在上/时间在下）+ `BottomActions`（5 主控+4 工具）；逐句稿 header 当前句时间戳+收藏、离开跟随显示右侧圆形悬浮回顶按钮、译文默认次级色；S8 非激活句主题 text 口径保留。
- **Wave8 已合入并推送 `dev`（2026-12-30）**，四门全绿（tsc 0 / jest 179 suites 1885 passed / check:arch 116 suites 1208 passed / lint+prettier 干净，日志在 `.artifacts/wave8/gates/`）。已落地：
  - 字幕外观 S1–S8（契约 v2：竖屏 14–36、横屏 12–40、精听 16–28、字号/重复遍数快捷档、`edgeStyle` 仅无/阴影、最多 2 行；`backgroundOpacity` 只落视频上字幕底块，`showOnVideo` 真开关，逐句稿去强制灰、激活 700+强调色、当前词 `theme.colors.ai`）。
  - 字阶 T1–T4（Tab 标题 34/800、子页 NavHeader 30/800/副标题 13、`TYPE_SCALE.statNumber 32/800` 与 `statNumberSmall 24/800`、ChoiceSheet 标题 22/700）。
  - 播放器氛围背景接入共用 `useAmbientGradient` 钳制管线（W8-09）；hideVideo 黑屏提示 pill/恢复与舞台宽度溢出修复、位置拖拽接线（W8-03）。
  - 首页 Trancy 对齐：移除整宽搜索 pill 改标题行右侧频道钮、0 订阅也显示频道 chips、频道 chips 主色选中态；首页/播客/学习页标题行 sticky 吸顶；「继续观看」叠放卡重设计；VideoCard 缩略图候选降级链+渐显+错误占位。
  - 全 App 骨架屏审计与四批接入（共享 `Skeleton/SkeletonList/SkeletonGrid` 扩变体；Vocabulary/Channel/AddSubscription/Favorites/History/Feed 三布局/Me/LearningHome/Podcast/Subscriptions/LearningStats/Cache）。
  - 全 App 视频长按操作小面板替代行内 ⋮（W8-05：共享 VideoActionSheet/useVideoActions/shareVideo/haptics；Feed 三布局+继续观看叠放主卡、Podcast 集数+继续收听、Channel 视频行+播放列表弹窗、Favorites/History/LearningHome 接入；管理态不弹）。
- 重构主体已合入并推送 `dev`。已完成主要范围：动态背景死代码清理、播放器错误边界与状态生命周期、翻译重试/冷却/缓存与取消信号、查词面板增强、首页/播客互斥与缓存隔离、settings 同步元数据加固、闪卡防连点、多词本、五态掌握度、CSV/TSV 导入导出加固、ASR 适配层加固、三语 catalog 与 core CJK 门禁、共享组件字阶/字重 token 收敛等。
- 完整文档已重写为分层路由：`AGENTS.md`、`docs/index.md`、`docs/handoff.md`、`docs/multi-agent-workflow.md`、`docs/development.md`、`docs/local-debug.md`、`docs/architecture/*`、`docs/design/*`。

## 3. 待办（开始前请用户确认范围）

0. **Wave9 后待用户拍板**：①逐句稿非激活句颜色是否改回 Trancy 灰（S8 目前保留主题 text）；②首页顶部是否要新增 Trancy 式搜索 pill（当前为标题+收藏/历史/搜索图标，收起为紧凑条）；③逐句稿 AI✨ 暂无真实动作未加；④首页「观看中」口径=history 有进度且未看完（可与频道筛选叠加）；⑤播放页顶栏收藏+更多、倍速在更多面板是否接受。W8-07 §5 的竖屏顺序/顶栏收敛/工具行/倍速归位已由 Wave9 落地，剩余查词例句译文、纵向手势、标题作者归属未做。报告：`.artifacts/wave8/audit/w8-07-player-trancy.md`、`.artifacts/wave9/`。
1. **字幕外观后续**：S1–S8 已落地（见 `docs/architecture/settings.md` 字幕外观契约）；仅「自定义字体打包」仍挂起。真机需复核横屏全屏右侧白条、底块/阴影/两行截断视觉、T1 拖拽持久化、S8 深浅色。
2. **架构技术债收敛**：双 KV / 双 HTTP / 三套 i18n / 类型去重；现有契约草稿放在 `.artifacts/` 旧过程目录中（gitignore，仅供查阅），属于强阻塞契约，先复核再派单。
3. **安全与边界专项收尾**：覆盖剩余输入校验、WebView/bridge 边界与联网错误路径；按需唤醒安全审查/专家。（Wave7 已落 W7-02/03 技术债与安全绿区切片。）
4. **无障碍走查收尾**：Wave7 W7-04-A/B/C/D 已落地；Wave8 长按面板新增 `accessibilityActions` 与面板焦点路径。仍需真机 TalkBack/VoiceOver 人工验证（长按动作播报、面板焦点往返/关闭后回落原卡片、行卡播报顺序、大字体截断）；已知 nit：各接入页暂未传 `returnFocusRef`、LearningHome 自定义长按未触发触觉，可在收口统一补。
5. **WebDAV 设置视觉对齐 + YouTube 导入页复核**：已落地 W7-06/07；QA-1（小米15 Pro）无 P0/P1，仅 P2 观察项（provider chip 半截、URL 空错误文案偏泛、chapter sheet `reviewList` maxHeight）。
6. **动态背景 P1/P2 差额收尾**：W8-09 已把播放器接共用取色钳制管线（B-7）；B-3 低端节流、B-5 缓存持久化、B-6 accentShift（不做）、B-1 跟随滚动 P2 仍挂起待拍板。
7. **业务屏字阶/字重 token 收口**：Wave7 P1/P2 已收口；Wave8 W8-02 已落 T1–T4（见 `docs/design/style-system.md`）。fontScale 1.5/2.0 与 iOS 真机复核未做。
8. **QA 收口**：覆盖率 ratchet 已跑；Wave8 QA-1 已登记 P1-2 Feed 滚到底无法回顶（B-2 根因未证实）、舞台右缘裁切（W8-03 已改结构待真机）、精听卡退出 3 次无响应、全屏/横屏未进入、生词本入口两次未跳转、骨架屏待真机、长按面板双端/读屏/叠层（Channel 播放列表弹窗上再弹面板）/深浅色/安全区/减弱动效待真机复核（清单见 `.artifacts/wave8/reports/w8-*.md`）。
9. **Wave8 可选遗留**：W8-10e（AddSubscription 刷新保留旧结果+行内指示）未做；长按接入层 `returnFocusRef`/触觉一致性收口未做；FeedScreen 收藏回写顺序与仓库头插差异（不可见）。

## 4. 环境与操作现状（需实时复核）

- **仓库**：`C:\Users\KNNY\Desktop\Code\Kissly`；remote `https://github.com/Daizhouhui/Kissly.git`；`dev` 为主力分支。
- **本机绑定**：以当前工作树 `.kissly-local.md` 为准（`dev` 绑定小米15 Pro，Metro 8081，CDP 9222；`dev-b` 绑定红米K50，Metro 8082，CDP 9223）。
- **真机/热更新**：按 `docs/local-debug.md` 使用 Git 自带 Bash + `scripts/dev/device.sh`；adb 必须 `-s <实际序列号>`；只改 JS 用 Metro，改原生/`app.json`/plugins 才重装；真机只测相关页面；结束时恢复竖屏/退出全屏/关弹层/清测试脏数据。用户已授权小米15 Pro 与红米K50 双机同时热更新并行测试（同代码可共用同一 Metro 端口，各设备独立 reverse；不同分支按各自工作树端口错开）；界面布局/样式对照以小米15 Pro 为参考基准。
- **产物**：所有构建/调试产物只放仓库根 `.artifacts/`（已 gitignore）；禁止桌面、`Downloads`、主目录、`%TEMP%` 遗留；收尾自查。
- **InstaBox 云主机 `knny-linux`**：仓库 `/data/src/Kissly` 与 `/data/src/Kissly-wave6/*`；运行时注意 30 分钟内保持任务活动 / 满 480 分钟前续跑，避免自动关机；云主机用 Deploy key 操作 GitHub。**云主机 HOME `/data/home` 没有安装本机 geek-harness / 相关技能**，子智能体读本地技能再通过 instabox CLI 执行；`manage_environment` 的 `vm` 不是 InstaBox。
- **打铃**：完成真实任务收尾前执行
  `C:\Users\KNNY\Doubao\chats\2026-12-24\new-chat\DoubaoTaskChime\打铃.ps1`。

## 5. 常用验证与门禁

```powershell
npx tsc --noEmit
npm test                       # jest 全量
npm run lint                   # eslint + prettier
npm run check:arch             # core + 架构测试
npm run test:coverage          # 覆盖率 ratchet
```

- 提交前只 stage 当前任务文件，禁止 `git add -A`；提交信息 `<type>(<scope>): <中文摘要>`。
- 用户产品红线：Android/iOS 双端；指定 Bug 只改相关但全 App 排查同类；不删既有功能/数据/存储键/WebDAV/深链兼容；不动会员/订阅/支付/官方云账号/AI Talk；动态取色不写死单帧；字幕公式/字号/字体改造按独立任务方案执行并保留兼容。
- 用户偏好：修复/验证只测相关页面；热更新至少每 1 分钟监控；同一测试 3 次无效果整理记录交真人；小问题/布局瑕疵按成熟产品标准直接落地，重大/高难功能先确认；PR 过检自动合并。多 Agent 由独立文档/看板/交接官维护文档，子线程回传所用 Skill 清单并遵守工作台规范。
- 用户此前确认的多 Agent 角色配置偏好（客户端有对应选项时遵守）：总指挥与子 Agent 默认 DeepSeek V4.1 Flash；总指挥思考等级最高；子 Agent 与 `instabox-remote` 线程思考等级不低于极高。当前仓库无 `.harness/` 初始化文件，不要在未获用户明确要求时擅自 init。

## 6. 文档索引

- `AGENTS.md`：自动加载的硬规则 + 文档路由（改代码前先看）
- `docs/multi-agent-workflow.md`：多 Agent 协同开发流程（用户说开始时总控/子 Agent 必读）
- `docs/index.md`：文档分层与任务路由
- `docs/architecture/README.md`：领域架构文档索引与读取组合
- `docs/development.md`：开发规范与工作流
- `docs/local-debug.md`：真机 / 热更新 / 构建 / 产物
- `docs/design/`：设计深参考（仅设计/UI 对齐任务读）