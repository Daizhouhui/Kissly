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

- 重构主体已合入并推送 `dev`。已完成主要范围：动态背景死代码清理、播放器错误边界与状态生命周期、翻译重试/冷却/缓存与取消信号、查词面板增强、首页/播客互斥与缓存隔离、settings 同步元数据加固、闪卡防连点、多词本、五态掌握度、CSV/TSV 导入导出加固、ASR 适配层加固、三语 catalog 与 core CJK 门禁、共享组件字阶/字重 token 收敛等。
- 字幕公式 / 字号 / 字体设置现代化改造已加入待办（见第 3 节），由 AI 按任务方案开发，保留旧设置键与存档兼容。
- 完整文档已重写为分层路由：`AGENTS.md`、`docs/index.md`、`docs/handoff.md`、`docs/multi-agent-workflow.md`、`docs/development.md`、`docs/local-debug.md`、`docs/architecture/*`、`docs/design/*`。

## 3. 待办（开始前请用户确认范围）

1. **字幕公式 / 字号 / 字体设置现代化改造**：契约层（`src/core/settings/subtitleAppearance.ts`）、渲染面板、设置页已落地（W7-08/09/12/13）；保留旧设置键与存档兼容。以下挂起项待用户拍板：自定义字体打包、描边/阴影（edge style）、背景透明度落点、`showOnVideo` 语义、字号上限放宽、`repeatCount` 上限口径、逐句稿激活态字重。
2. **架构技术债收敛**：双 KV / 双 HTTP / 三套 i18n / 类型去重；现有契约草稿放在 `.artifacts/` 旧过程目录中（gitignore，仅供查阅），属于强阻塞契约，先复核再派单。
3. **安全与边界专项收尾**：覆盖剩余输入校验、WebView/bridge 边界与联网错误路径；按需唤醒安全审查/专家。（Wave7 已落 W7-02/03 技术债与安全绿区切片。）
4. **无障碍走查收尾**：已落地 W7-04-A（共享组件，W7-08）、W7-04-B（播放器弹层隔离与读屏补齐，W7-14）、W7-04-C（业务屏裸 Modal 隔离、行卡标签、收藏 checkbox，W7-15）、W7-04-D（回归断言，W7-19；轻量静态门禁评估后暂不落地，见 `w7-19.md`）。仍需真机 TalkBack/VoiceOver 人工验证（弹层焦点往返、行卡播报顺序、大字体截断等，清单见 `w7-14.md`/`w7-15.md` 报告）；a11y 剩余 P2 项如 `CueTokens` 逐词查词替代路径待产品决策。
5. **WebDAV 设置视觉对齐 + YouTube 导入页复核**：已落地 W7-06/07；QA-1（小米15 Pro）无 P0/P1，仅 P2 观察项（provider chip 半截、URL 空错误文案偏泛、chapter sheet `reviewList` maxHeight）。
6. **动态背景 P1/P2 差额收尾**：W7-10 + W7-16 已补失败分类可观测性与失败去重随 LRU 淘汰清理；B-3 低端节流、B-5 缓存持久化、B-6 accentShift、B-7 播放器 `AmbientBackdrop`、B-1 跟随滚动 P2 仍挂起待拍板（`w7-05-visual-token-scout.md`）。
7. **业务屏字阶/字重 token 收口**：P1 屏（W7-11）与 P2 屏（W7-20）已收口，残留 8 处字号/9 处行高与共享组件残留已登记（`w7-20.md`）；C.2.3 四项口径（页标题 28/30/34、副标题 13 vs 13.5、大数字 `statNumber` 档、ChoiceSheet 标题 18）仍待用户拍板；fontScale 1.5/2.0 与 iOS 真机复核未做。
8. **QA 收口**：覆盖率 ratchet 已跑（Wave7 W7-17 补齐 youtube core 单测后 `check-coverage` 全模块 PASS，结果见 `.artifacts/wave7/gates/coverage2.log`）；真机双端双语切换与联网路径回归（WebDAV / 订阅 / 推荐 / 音频 / 导入导出）仍未做；W7-12/13/18 字幕新 UI 已在小米15 Pro 走查（无 P0/P1，`w7-qa-2`），深色主题与 TalkBack 读屏、W7-18 文案复核待真机补测。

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