# Kissly 交接（给下一个会话 / 其他 AI）

> 更新时间：2026-12-31（Asia/Shanghai）
> 当前分支：`dev`（最新提交以 `git log -1` 为准；交接时 HEAD 为 `c8663633`）
> 用途：**新会话首次只读本文一次**，然后用 `AGENTS.md` + `docs/index.md` 按任务路由读对应文档；不要自动加载整个 `docs/`。

## 1. 接手须知（最重要）

- 用户在另一个会话继续 Kissly 开发。**未收到用户明确“开始 / 继续”指令前，不要派单、不要改代码、不要动设备。**
- 用户要求多智能体时走**高并发多智能体模式**（总控 Organizer + 多子 Agent 并行，不在乎 Token 消耗）；未要求时按普通开发处理。协同流程权威文档：`docs/multi-agent-workflow.md`（用户说开始后，总控与每个子 Agent 开工前必读：岗位、派单、并行分支、文件所有权、门禁、合并、中断恢复、报告格式）。
- 开发任务沿用 `dev` 主线集成；并行子任务在独立 worktree / 分支开发，由总控或合并负责人统一合入并验证。不要直接改其他 worktree，禁止 `git checkout` / `git switch` / `git worktree`。
- 先读：`AGENTS.md`（硬规则）→ 本文（只读一次）→ 按任务读 `docs/index.md` 指向的 1~2 份文档。典型例子：**精听 / 跟读只读 `docs/architecture/speaking.md`，不要读 `learning.md`**。
- 做界面布局 / 动效相关开发或修复时，必须按极客工坊工作流读取并遵循对应 Skill：`frontend-design` → `frontend-ui-engineering` → `animate-expo`（已有动效修复用 `improve-animations`，多元素编排用 `choreograph`），并在回传中附「已使用 Skill 清单」。未获用户明确要求不要对 Kissly 执行 harness init。

## 2. 当前状态（截至 2026-12-31）

- **Wave11 已合入并推送 `dev`（最终提交 `c8663633`）**：全项目 UI / 动效 Skill 合规审查与修复。
  - 审查覆盖 136 个 TS/TSX（125 个生产文件 100% 覆盖），结论 P0=0、P1=10、P2=77；审查清单：`.artifacts/wave11/ui-skill-audit.md`。
  - 五批并行修复 + F1 收口批全部合并：B1 全局基座（双调色板状态色收敛、`onOverlay` 遮罩前景 token、动效 easing/时长/字阶 token、Toast/Alert、减弱动效与触觉矩阵）、B2 首页与共享组件（FeedTopBar 隐藏层 pointerEvents、ChoiceSheet/ConfirmDialog 焦点回落组件侧、文本截断、边框统一、角标前景恒白）、B3 播放器 UI（RNGH 手势迁移与 runOnJS、按压反馈 120–160ms、进度轨 44pt 热区、token/a11y/布局清理）、B4 设置与我的（MeScreen 错误态/重试、自检页错误态、VoiceSettings 阴影 token 等）、B5 学习/播客/频道/订阅（播客双层 padding 对齐、空态组件化、末行分隔线、标题收缩、减弱动效等）、F1 弹层关闭焦点回落 29 处调用点接线。
  - 真机回归：B3 手势迁移后真机拖动进度轨触发 Worklets 崩溃（`ProgressRail.tsx`），已给全部 5 个手势补 `.runOnJS(true)` 并锁定回归断言（`c86148ed` / `c8663633`），复测拖动/长按/双击/画质 Sheet 正常。
  - 最终四门（日志 `.artifacts/wave11/gates/summary.txt`）：`tsc --noEmit` 0、`lint`（eslint + prettier）0、全量 Jest 191 套件 / 1994 通过（11 skipped）、`check:arch` 119 套件 / 1218 通过（11 skipped）。
  - 真机核对（小米15 Pro，深/浅色 23 张截图与 QA 记录在 `.artifacts/wave11/qa/`）：首页与布局菜单、继续观看叠放卡、外观设置切换、播客/学习/我的、字幕样式、WebDAV、关于、播放页逐句稿/进度轨/底部控制区/更多面板均正常，未回退 Trancy 既有口径。
- **Wave10 已合入并推送 `dev`（收尾提交含 `f09fcfe8`）**：
  - 首页：吸顶头部透明叠整页氛围底无割裂；未吸顶恢复完整搜索栏 pill，仅吸顶折叠态收成搜索按钮；「继续观看」无标题叠放卡、改为横向分页滑动（最多最近 5 条，视口实测宽固定每页宽度）；chips 行为「全部 / 观看中」+ 右侧布局按钮浮出面板（列表 / 网格 / 大图，当前项 ✓，选择前轻震）；`VideoCard` 仅在实际渲染更多按钮（`onMenu`）时才预留 40dp 右留白，列表/网格/大图文本用满宽度。
  - 播放页逐句稿：移除造成黑带割裂的纯色 `LinearGradient` 遮罩，改为纯 alpha 遮罩（`MaskedView` 透明渐变蒙版，不铺底色），保留首尾安全留白 32dp / 72dp，跟随定位 `viewPosition=0.12`。
- **Wave9 已合入并推送 `dev`**：
  - 首页 Trancy 对齐：`FeedTopBar` 全宽吸顶头部，上滑 120dp 大标题收起为紧凑条，回顶恢复，卡片标题/频道字号不缩放；频道头像行保留；`VideoCard` 列表/网格/大图与叠放卡视觉精修。
  - 播放页竖屏 Trancy 重排：顶栏返回 + 收藏 + 更多（分享/倍速在更多面板可达）；顶栏 → 16:9 视频卡 → 中间滚动区（精听卡 + `TranscriptList`）→ 底部固定 `ProgressRail` + `BottomActions`（5 主控 + 4 工具）。
- **Wave8 及更早已完成**：字幕外观 S1–S8 契约 v2、字阶 T1–T4、播放器氛围背景共用取色钳制管线、全 App 骨架屏、全 App 视频长按操作面板、多词本/五态掌握度/ASR/翻译/查词/WebDAV 等重构主体；详见 `docs/architecture/*` 与 `.artifacts/wave8/`、`.artifacts/wave9/`。

## 3. 待办（未完成 / 待人工验证，开始前请用户确认范围）

1. **Wave11 真机人工走查**：release 包的手势跟手感与长按倍速恢复、减弱动效开关的实际表现；TalkBack / VoiceOver 下弹层关闭后焦点回落（29 处已接线，除 MeScreen 外未逐屏读屏实测）、controls 隐藏态读屏可达性、VideoCard 深色角标可读性。
2. **B5 D9 跨批任务**：Podcast / Feed / AmbientGlow 的 `Animated` → `Reanimated` 迁移（与 `src/ui/**` 共享动画契约，Wave11 审查报告允许延期，尚未做）。
3. **字幕外观后续**：S1–S8 已落地（契约见 `docs/architecture/settings.md`），仅「自定义字体打包」仍挂起；真机需复核横屏全屏右侧白条、字幕底块/阴影/两行截断视觉、T1 拖拽持久化、S8 深浅色。
4. **动态背景 P1/P2 差额**：B-3 低端节流、B-5 缓存持久化、B-1 跟随滚动 P2 待拍板；B-6 accentShift 已拍板不做。
5. **架构技术债收敛**：双 KV / 双 HTTP / 三套 i18n / 类型去重；现有契约草稿放在 `.artifacts/` 旧过程目录（gitignore，仅供查阅），属于强阻塞契约，先复核再派单。
6. **安全与边界专项收尾**：剩余输入校验、WebView/bridge 边界与联网错误路径；按需唤醒安全审查/专家。（Wave7 已落 W7-02/03 技术债与安全绿区切片。）
7. **WebDAV 设置视觉与 YouTube 导入页收尾**：Wave7/11 已落地；剩余 P2 观察项（provider chip 半截、URL 空错误文案偏泛、chapter sheet `reviewList` maxHeight）。
8. **fontScale 1.5 / 2.0 与 iOS 真机复核**：Wave8/11 已完成 token 与业务屏字阶收口，大字号截断与 iOS 真机视觉未做。
9. **历史 QA 未闭环项（先复核是否已被 Wave9–11 覆盖）**：Feed 滚到底无法回顶（B-2 根因未证实）、精听卡退出 3 次无响应、全屏/横屏未进入、生词本入口两次未跳转、Channel 播放列表弹窗上再弹长按面板、Wave8 可选遗留 W8-10e（AddSubscription 刷新保留旧结果 + 行内指示）与 Feed 收藏回写顺序差异（不可见）。
10. **Wave11 审查遗留 P2 观察项**（不阻塞合并，可后续批量清理）：F1 的 Map 条目不回收 / 内联回调 ref 每次 render 重建 / 28 处缺行为级单测；B3 的 ProgressRail onUpdate 逐帧 `seekPreview`、OverlaySubtitle onUpdate 逐帧持久化、词级标签热区未扩展、AmbientGlow 核心 `Animated.timing` 保留；其余见 `.artifacts/wave11/reports/` 与 `.artifacts/wave11/review/`。
11. **杂项**：主仓 `docs/Untitled-1.js` 是用户/其他会话产生的未跟踪文件，不属于本任务，不要改动或提交。

## 4. 环境与操作现状（需实时复核）

- **仓库**：`C:\Users\KNNY\Desktop\Code\Kissly`；remote `https://github.com/Daizhouhui/Kissly.git`；`dev` 为主力分支。
- **本机绑定**：以当前工作树 `.kissly-local.md` 为准（`workspace`、`branch`、`role`、`device_name`、`phone_model`、`serial`、`metro_port`、`cdp_port`、`shared_node_modules`）；交接前 `dev` 绑定 `小米15 Pro`，`dev-b` 绑定 `红米K50`（当前 offline），`dev-c` 不绑定设备。**具体序列号 / 端口只从 `.kissly-local.md` 读取，不写进跟踪文档。**
- **真机 / 热更新**：按 `docs/local-debug.md` 使用 Git 自带 Bash + `scripts/dev/device.sh`；adb 必须带 `-s <实际序列号>`；只改 JS 用 Metro，改原生 / `app.json` / plugins 才重装；真机只测相关页面；结束时恢复竖屏 / 退出全屏 / 关弹层 / 清测试脏数据并恢复原主题。用户已授权小米15 Pro 与红米K50 双机并行热更新（同代码可共用 Metro 端口，各设备独立 reverse；不同分支按各自工作树 `.kissly-local.md` 端口错开）；界面布局 / 样式对照以小米15 Pro 为参考基准。
- **多 Agent 与 Skill**：子 Agent 必须回传使用的 Skill 清单并遵守工作台规范；UI / 动效改动必须走对应 Skill；不要 init `.harness/`。
- **产物**：所有构建 / 调试产物只放仓库根 `.artifacts/`（已 gitignore）；禁止桌面、`Downloads`、主目录、`%TEMP%` 遗留；收尾自查。Wave9/10/11 证据分别在 `.artifacts/wave9/`、`.artifacts/wave10/`、`.artifacts/wave11/`（含 `reports/`、`review/`、`qa/`、`gates/`）。
- **InstaBox 云主机 `knny-linux`**：仓库 `/data/src/Kissly` 与 `/data/src/Kissly-wave6/*`；运行时注意 30 分钟内保持任务活动 / 满 480 分钟前续跑，避免自动关机；云主机用 Deploy key 操作 GitHub。**云主机 HOME `/data/home` 没有安装本机 geek-harness / 相关技能**，子智能体读本地技能再通过 instabox CLI 执行；`manage_environment` 的 `vm` 不是 InstaBox。Wave11 未使用云主机（本机 worktree 并行）。
- **打铃**：真正执行过任务的轮次收尾、给出最终答复前执行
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
- 推送前按 AGENTS.md 跑对应门禁；禁止 force push、改写历史、覆盖已发布 tag。
- 用户产品红线：Android/iOS 双端；指定 Bug 只改相关但全 App 排查同类；不删既有功能 / 数据 / 存储键 / WebDAV / 深链兼容；不动会员 / 订阅 / 支付 / 官方云账号 / AI Talk；播放器保持 WebView 内嵌 YouTube；动态取色不写死单帧；字幕公式 / 字号 / 字体改造按独立任务方案执行并保留旧设置键兼容。
- 用户偏好：修复 / 验证只测相关页面；热更新至少每 1 分钟监控；同一测试 3 次无效果整理记录交真人实测；小问题 / 布局瑕疵按成熟产品标准直接落地，重大 / 高难功能先确认；PR 过检自动合并。子线程回传 Skill 清单。
- 用户此前确认的多 Agent 角色配置偏好（客户端有对应选项时遵守）：总指挥与子 Agent 默认 DeepSeek V4.1 Flash；总指挥思考等级最高；子 Agent 与 `instabox-remote` 线程思考等级不低于极高。
- UI / 动效验收不能只看单测绿灯：必须在小米15 Pro 真机逐张核对截图（裁切、背景衔接、折叠/展开双态、按压/滚动/深色浅色）。

## 6. 文档索引

- `AGENTS.md`：自动加载的硬规则 + 文档路由（改代码前先看）
- `docs/multi-agent-workflow.md`：多 Agent 协同开发流程（用户说开始时总控 / 子 Agent 必读）
- `docs/index.md`：文档分层与任务路由
- `docs/architecture/README.md`：领域架构文档索引与读取组合
- `docs/development.md`：开发规范与工作流
- `docs/local-debug.md`：真机 / 热更新 / 构建 / 产物
- `docs/design/`：设计深参考（仅设计 / UI 对齐任务读）
