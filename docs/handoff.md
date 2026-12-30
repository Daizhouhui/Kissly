# Kissly 交接（给下一个会话）

> 更新时间：2026-12-30（Asia/Shanghai）
> 当前分支/基线：`dev` 主线（代码基线 `5804a5c`；本轮文档整理提交在其后，最新提交以 `git log -1` 为准）
> 用途：**新会话首次只读本文一次**，然后用 `AGENTS.md` + `docs/index.md` 按任务路由读对应文档；不要自动加载整个 `docs/` 或历史审计报告。

## 1. 接手须知（最重要）

- 用户在另一个会话继续 Kissly 开发。**未收到用户明确“开始/继续”指令前，不要派单、不要改代码、不要动设备。**
- 用户已明确要求恢复**原来的高并发多智能体模式**（总控 Organizer + 多子智能体并行；不在乎 Token 消耗），但此前“先别开始”后新总控已被取消；当前**没有任何运行中的 Organizer/子 Agent**。
- 旧总控线程 `o_0004GKfNF40` 早已被取消，不可恢复；不要尝试唤醒。新的开发任务按用户说开始时再新建总控。
- **协同流程权威文档：`docs/multi-agent-workflow.md`。** 用户说开始后，总控与子 Agent 开工前必须读它（岗位、派单、并行分支、文件所有权、门禁、合并、中断恢复、报告格式）。
- 开发任务优先沿用当前 `dev` 主线集成分支；并行子任务在独立 worktree / 分支开发，由总控或合并负责人统一合入并验证。
- 先读：`AGENTS.md`（硬规则）→ 本文（只读一次）→ 按任务读 `docs/index.md` 指向的 1~2 份文档。典型例子：**精听/跟读只读 `docs/architecture/speaking.md`，不要读 `learning.md`**。

## 2. 已完成状态

波次 5 / 6 重构主体已合入并推送 `dev`：

- **W6 首批 18 条**（基线 `b136b71`）：W6-02/03/04/05/06/07/08/09/10/11/12/13/14a/14b/15/21/23/24 全部已合入。覆盖外链白名单复用、动态背景死代码清理、播放器错误边界、翻译重试/冷却/缓存、查词面板增强、首页/播客互斥与缓存隔离、settings 同步元数据加固、闪卡防连点、学习计划/WebDAV 文案 key 化、ASR 适配层加固、翻译取消信号/标题缓存 LRU、YouTube 元数据缓存/解析加固、播放器状态生命周期、播放器 UI 定时器释放、多词本（W6-11）、五态掌握度（W6-12）、CSV/TSV 导入导出逃逸与大小守卫（W6-21）、其余 core CJK key 化（W6-24）。
- **W6-20 门禁收口**（`c8791ae`）：core CJK ESLint 规则 + 4 个精确文件级豁免 + 三语 catalog key/占位符一致性测试。详见 `docs/architecture/i18n-and-gates.md`。
- **W5-Q7 冲突适配与合入**（`2a94662`）：CI `dev` 触发、覆盖率 baseline、架构 import-boundaries 更新（补登记 `dictionary`、`speaking`）。详见 `docs/architecture/i18n-and-gates.md`。
- **W6-16 半成品收尾并合入**（`5804a5c`）：共享组件字阶/字重 token 收敛 + 对比度边界测试；`SettingsRow` 字重使用 `FONT_WEIGHT.heavy`。业务屏剩余字阶与真机复核列入待办。
- **W6-01 不合入**：tr/trIn 原文模型不合规，已由 W6-23/W6-24 替代；旧分支仅本地存档，不要合入。
- **文档体系重写（本轮）**：新增 `docs/index.md`、`docs/handoff.md`、`docs/multi-agent-workflow.md`、`docs/architecture/README.md`、`i18n-and-gates.md`、`dictionary.md`、`network-errors.md`；重写 `AGENTS.md`、`README.md`、`docs/development.md`；精简/更新 `docs/local-debug.md` 与 `learning.md`/`speaking.md`；删除旧 Capy 交接 `docs/kissly-refactor-handoff.md`、`handoffs/cleanup-plan.md` 与 `handoffs/wave5/` 过程文档。
- **热更新历史**：主仓 Metro 8081 曾在重启后恢复（历史 PID 5552，日志 `.artifacts/logs/metro-8081.log`）；小米15 Pro 曾完成 `reverse/reload` 并通过视频页截图确认；**下次使用前重新查询在线设备、Metro 与日志，不要把历史状态当当前状态**。红米K50 用户要求不碰。

## 3. 待办（按优先级，开始前请用户确认范围）

1. **W6-17 架构技术债收敛**：双 KV / 双 HTTP / 三套 i18n / 类型去重；契约已备 `.artifacts/wave6/arch/`（忽略目录）。属于强阻塞契约，先复核再派单。
2. **W6-19 安全与边界专项**：C-08 已随 W6-02，D-15 部分随 W6-21；剩余最小范围清单见 `.artifacts/wave6/...`（按需唤醒安全审查/专家）。
3. **W6-18 无障碍走查收尾**：验收卡已备；补 a11y 审计与修复。
4. **W5-15a**：WebDAV 设置行卡/表单视觉对齐 + YouTube 导入页复核（不动语义/键名/存储）。
5. **W5-16b**：动态背景 P1/P2 差额收尾（死代码已于 W6-08 清）。
6. **W5-17 / W6-16 剩余**：业务屏字阶/字重 token 收口、fontScale 1.5/2.0 复核、iOS 复核；共享组件部分已完成。
7. **QA 收口**：验收包基线更新至 `5804a5c`；跑覆盖率 ratchet（`npm run test:coverage`）；真机双端双语切换与联网路径回归（WebDAV / 订阅 / 推荐 / 音频 / 导入导出）。此前明确未跑。

> 旧详细候选队列（W6 派单计划）已从仓库正文移除，只保留本页必要结论；历史过程证据在 `.artifacts/wave6/`（gitignore），不要当跟踪文档提交。

## 4. 环境与操作现状（需实时复核）

- **仓库**：`C:\Users\KNNY\Desktop\Code\Kissly`；remote `https://github.com/Daizhouhui/Kissly.git`；`dev` 为主力分支。
- **本机绑定**：以当前工作树 `.kissly-local.md` 为准：`branch=dev`，`device_name=小米15 Pro`，`phone_model=2410DPN6CC`，`serial=b12d7be2`，`metro_port=8081`，`cdp_port=9222`。红米K50（`XWM74DI7TGV4MVU4`，`22041211AC`）不得在 dev 对话操作。
- **真机/热更新**：按 `docs/local-debug.md` 使用 Git 自带 Bash + `scripts/dev/device.sh`；adb 必须 `-s <实际序列号>`；只改 JS 用 Metro，改原生/`app.json`/plugins 才重装；真机只测相关页面；结束时恢复竖屏/退出全屏/关弹层/清测试脏数据。用户当前要求真机仅保留 1 条热更新通道，红米K50 暂不开启热更新；需要操作 K50 前先确认。
- **旧 worktree 警告**：本地 `C:\Users\KNNY\Desktop\Code\Kissly-wave6\w6-16-visual` 仍有与已合入 dev 重复的 14 文件改动 + 未跟踪 `src/ui/theme/contrast.test.ts`，**不要再次合并**。其他本地 wave6 worktree 与云主机 worktree 之前核对为干净，但使用前重查。
- **InstaBox 云主机 `knny-linux`**：仓库 `/data/src/Kissly` 与 `/data/src/Kissly-wave6/*`；运行时注意 30 分钟内保持任务活动 / 满 480 分钟前续跑，避免自动关机；云主机用 Deploy key 操作 GitHub。**云主机 HOME `/data/home` 没有安装本机 geek-harness / 相关技能**，子智能体读本地技能再通过 instabox CLI 执行；`manage_environment` 的 `vm` 不是 InstaBox。
- **产物**：所有构建/调试产物只放仓库根 `.artifacts/`（已 gitignore）；禁止桌面、`Downloads`、主目录、`%TEMP%` 遗留；收尾自查。
- **打铃**：完成真实任务收尾前执行
  `C:\Users\KNNY\Doubao\chats\2026-12-24\new-chat\DoubaoTaskChime\打铃.ps1`。

## 5. 常用验证与门禁

```powershell
npx tsc --noEmit
npm test                       # jest 全量（不是旧文档里的 scripts/run-tests.mjs）
npm run lint                   # eslint + prettier
npm run check:arch             # core + 架构测试
npm run test:coverage          # 覆盖率 ratchet
```

- 提交前只 stage 当前任务文件，禁止 `git add -A`；提交信息 `<type>(<scope>): <中文摘要>`。
- 用户产品红线：Android/iOS 双端；指定 Bug 只改相关但全 App 排查同类；字幕公式/字号交互冻结；不删既有功能/数据/存储键/WebDAV/深链兼容；不动会员/订阅/支付/官方云账号/AI Talk；动态取色不写死单帧。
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
- 旧文档 `docs/kissly-refactor-handoff.md`、`handoffs/` 已清理，不要恢复。