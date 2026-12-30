# 多 Agent 协同开发流程

> 适用：用户明确要求或确认开启多智能体并发开发时。**用户未明确说“开始/继续”前不派单、不改代码。**
> 配套文档：[`../AGENTS.md`](../AGENTS.md)（硬规则）、[`index.md`](index.md)（文档路由）、[`handoff.md`](handoff.md)（当前状态）。

## 1. 启动方式与总原则

1. 用户明确说开始后，由主入口创建总控 `OrganizerAgent`；已有存活的总控线程时继续复用，不为同一主题重复开总控。
2. 总控负责拆任务、派单、定边界与验收标准、协调冲突、调度并行、汇总结果；**不亲自写产品代码**，不跳过独立审查/门禁直接合入。
3. 默认高并发多智能体模式；用户已明确表示不在意 Token 消耗，不要为了省消耗削减并发或改成单线程。上下文控制只通过文档分层路由实现（见 [`index.md`](index.md)），不做截断式偷工。
4. 旧总控线程被取消后不可恢复；用户再次说开始时新建总控，并把 `docs/handoff.md` 与本文件作为初始上下文。
5. 开工先核对当前 `git status`、分支、基线提交、工作树 `.kissly-local.md`、在线设备、Metro 与实际进程；不把历史交接里的状态当当前事实。
6. 未获用户明确发版指令前，不更新版本号、不递增构建号、不打 `v*` tag、不手动触发 Release；当前预览版冻结时只做开发与验证。

## 1.1 波次与批次闭环（借鉴 Capy Captain）

- 每波开工前，总控先产出**批次简报**：范围、成功标准、验证方式、涉及子智能体、分支/文件所有权、风险与依赖；写入 `.artifacts/waveN/NOTES.md`（如使用 GitHub Issues，在任务卡附 issue 号）。
- 波次内按任务卡派单、开发、审查、QA；每波结束由合并负责人统一合流回归，总控汇报产出物、验证证据、未验证项与遗留问题。
- 除用户明确授权“连续跑完多波”外，**经用户确认后再开下一波**；小修/低风险批次可合并成批确认，不逐条打断用户。
- 批次规划与跟踪文件是过程产物，放 `.artifacts/waveN/NOTES.md`，不提交 Git，也不要把旧看板当长期规范。

## 2. 角色与职责

| 角色 | 配额 | 职责 | 边界 |
|---|---|---|---|
| 总控 OrganizerAgent | 1 | 拆解、派单、定边界/验收标准、调度并行、协调冲突、超时裁决、收口汇报 | 不写产品代码、不绕过门禁合并、不自己签字验收 |
| 规格与验收 | 1 | 小修 DoD 直派验收；新功能/跨模块出半页契约 + 验收卡 | 不写产品代码 |
| 契约与架构 | 1 | 预审共享接口、数据模型、存储键、WebDAV、深链、bridge、门禁配置等强阻塞项 | 裁决需留记录；重大取舍交总控/用户 |
| 开发池 | 按任务并发 | 在分配的分支/worktree 内实现、补测试、回传证据与 Skill 清单 | 不跨文件所有权、不二次转包、不擅自扩大范围、不合入 dev/不打 tag |
| CI/门禁维护 | 1 | 串行跑四门与覆盖率报告、门禁分诊、收口 | 重型测试全局 ≤2；不为变绿放宽门禁 |
| 独立代码审查 | 1 | 只读复核变更正确性、范围、测试、双端与风险 | 不改代码；不依赖开发线程口头结论 |
| QA/集成与设备 | 1 | 集成冒烟、真机走查、截图/日志留证 | 只操作对应通道设备；不碰无关界面/设备 |
| 文档/看板/交接官 | 1 | 维护稳定文档与交接页、当前看板/进度记录 | 不写产品代码、不切分支、不提交业务代码 |
| 合并与冲突负责人 | 1 | 唯一允许写 `dev` 并 push `dev`；按准入逐条合并并复验 | 未过四门+审查+QA 不合并；不改写历史/不 force push |
| 按需专家 | 按需 | 发布/回滚、安全合规、性能稳定性专项 | 按总控指定范围只读或小修 |

- 子 Agent 必须遵守工作台上下文规范与 Skill 规范；每次回传附**使用的 Skill 清单**。
- 子 Agent 不得再次转包；确实需要拆分时回报总控重新派单。
- 文档官维护的稳定文档放 `docs/`；过程看板/任务单/契约草稿/审查报告/QA 证据放 `.artifacts/waveN/`（已 gitignore），不恢复旧 `handoffs/` 跟踪目录。

## 3. 工作台、Skill 与模型配置偏好

- 本机工作台提供 `geek-harness` 与工程技能时，编码任务按工作台规程执行：先读对应 Skill，再读项目 `AGENTS.md` 与任务领域文档；门禁可运行 `node .harness/harness.mjs check --stage pre-commit|pre-push|done` 时按其执行。**当前仓库没有 `.harness/` 初始化文件，未经用户明确要求不要擅自 init 或写入 Harness 文件。**
- 需要独立审查/验收时，优先用工作台交接包能力派发给独立子代理；没有子代理能力时把交接路径交给用户新开会话，审查者不依赖主对话历史。
- **云主机 `knny-linux` 的 HOME `/data/home` 没有安装本机 geek-harness / 相关技能**：子智能体在本机读取 Skill 说明，再通过 InstaBox CLI 在云主机执行；不要假设云主机能直接读取本机 Skill 目录。
- 用户此前明确的角色配置偏好（客户端提供对应选项时遵守）：
  - 总指挥与子 Agent 默认使用 **DeepSeek V4.1 Flash**；
  - 总指挥思考等级取最高；
  - 子 Agent 与 `instabox-remote` 线程思考等级不低于「极高」；
  - 编码阶段尽量多并发、分工均衡、避免文件冲突。
- 若当前客户端/模型没有对应选项，按可用最高档执行并在回传中说明，不编造模型名或等级。

### 专项 Skill 前置（按任务类型）

动代码前先读对应专项 Skill（本机工作台有则读本地 Skill；云主机没有本地 Skill 时，本机读规范后通过 InstaBox CLI 执行）：

| 任务类型 | 先读 / 使用 |
|---|---|
| 新功能 / 跨模块重构 | `incremental-implementation`（薄切片）、`test-driven-development`（先立回归安全网） |
| UI / Expo 原生界面 / 样式 | `frontend-ui-engineering`、`frontend-design`、`expo-native-ui`、`emil-design-eng` / `improve-animations`（动效） |
| 接口 / 数据模型 / 模块边界 | `api-and-interface-design`、`spec-driven-development`、`constraint-driven-development` |
| 疑难 Bug / 崩溃 / 回归 | `debugging-and-error-recovery`（或本工作台 `doubao-coding-diagnose-and-fix-bugs`） |
| UI / WebView 走查 | `browser-testing-with-devtools`、`chrome-devtools` 或 `scripts/dev/cdp.mjs`，最终以真机为准 |
| 性能 / 安全 / 质量门禁 | `performance-optimization`、`security-and-hardening`、`code-review-and-quality` |
| 单测 / 回归测试 | `doubao-coding-develop-unit-tests` 或 `test-driven-development` |

- 每个线程在开工与回传中记录实际使用的 Skill；没有对应 Skill 时按 `docs/development.md` 与任务领域文档执行，不假装使用。

## 4. 任务分级、派单、契约与波次管理

- 波次管理：每波先写批次简报与 `.artifacts/waveN/NOTES.md`（范围内/验收/分支/子智能体）；波次结束统一合流回归并汇报证据，除明确授权连续跑外，下一波等用户确认（见 §1.1）。
- 优先级：`P0` 阻断/安全/数据风险 → `P1` 核心功能与主流程 → `P2` 体验优化、技术债、走查收尾。
- 状态：`TODO → DOING → REVIEW → ACCEPT → DONE`，异常标 `BLOCKED` 并写清阻塞点。
- 派单包至少包含：任务号、优先级、目标/范围、**文件所有权**、验收标准、验证命令、分支/worktree、设备通道（如需）、产物路径、风险与依赖。
- 文件所有权不重叠才能并行；跨组重叠先停手向总控申请越界；共享文件由总控指定单写者。
- 线程间**不互拉代码、不合并对方分支、不动对方 worktree / node_modules**；每波结束由合并负责人统一合流回归。
- 强阻塞项（不得自动放行）：数据模型/存储键、WebDAV 合并语义、bridge 协议、深链兼容、原生依赖/包体、门禁配置、安全边界。决策门（选型、产品口径、原生包体、许可）挂起待裁决/用户拍板。
- 非强阻塞异步项可由总控限时默认放行，并在合并前做 diff 复核兜底；强阻塞超时不得放行，升级总控/用户裁决。
- 新功能或跨模块改动先出半页契约 + 验收卡，再进开发池；小修按 DoD 直接派单。

## 5. 并行开发、分支与环境规则

- 分支职责以 `AGENTS.md` 为准：`dev` 主力集成，`dev-b`/`dev-c` 副线，`main` 仅历史归档/发版；副线不得合并到 `dev`/`main`、不得打 tag。
- 每个子任务独立分支与 worktree，建议命名 `waveN/<task-id>-<slug>`（或短主题 slug）；只读写自己的 worktree，禁止 `git checkout`/`git switch`/`git worktree` 切换和改其他工作树。
- 本机与 InstaBox 云主机可各并行 3~4 个任务分支；两条通道任务优先按领域分组，减少交叉依赖。
- `dev-b`/`dev-c` 共享主目录 `node_modules`：禁止在副线执行 `npm install`/`npm ci`/`npm update` 或替换依赖；依赖变更只在 `dev` 处理。
- 重型测试（全量 jest、覆盖率、构建）全局并发 ≤2，由 CI/门禁岗串行排程，避免互相拖慢导致假超时。
- 合并权：`dev` 由合并负责人/总控在四门+独立审查+QA 通过后合入并推送；子智能体只推自己的任务分支。冲突由合并负责人解决；冲突涉及契约/数据语义时回退总控/契约岗裁决。
- 真机纪律：`dev`=小米15 Pro，`dev-b`=红米K50，`dev-c` 不绑定设备；**每线程只绑一台设备**，所有 adb 必须带 `-s <serial>`，优先 `scripts/dev/device.sh`。Metro / CDP 端口按当前工作树 `.kissly-local.md` 分配，多线程错开不抢端口。**当前用户要求真机只保留 1 条热更新通道，红米K50 暂不开启热更新；需使用 K50 时先向用户确认。**
- InstaBox `knny-linux`：仓库 `/data/src/Kissly` 与 `/data/src/Kissly-wave6/*` 为既有工作区；凭 Deploy key 操作 GitHub；运行任务注意 30 分钟活动窗口、满 480 分钟前续跑，避免自动关机。
- 产物只落 `.artifacts/`（已 gitignore）；结束自查桌面、Downloads、`%TEMP%` 无遗留。

## 6. 单任务执行流程

1. **总控派单**：写清边界、文件所有权、验收、分支/设备与期望回传格式；先产出本波批次简报。
2. **子 Agent 开工**：按 `AGENTS.md` 完成 git root/branch/status 与 `.kissly-local.md` 检查，第一条进度回复写 `分支：<branch>｜设备：<device_name>｜Metro：<metro_port>`。
3. **按需读文档与 Skill**：只读 `AGENTS.md` + `docs/index.md` 路由到的 1~2 份文档 + 对应专项 Skill；精听只读 `speaking.md`，不读 `learning.md`，以此类推。新会话首次才读 `docs/handoff.md`。
4. **证据与实现**：先读源码/测试/日志；最小复现或失败用例；**测试先行、薄切片、小步提交、每步全绿**；同类问题按问题类型全 App 排查；字幕公式/字号冻结，不动无关业务；跳过的流程阶段（如真机/设计）必须在报告说明原因。
5. **自测**：补/改纯逻辑测试与回归断言；至少跑相关 jest 用例与 `npx tsc --noEmit`；需要真机时按 `local-debug.md`，只测相关页面并留证。
6. **四门报告**：CI/门禁岗运行 `npx tsc --noEmit`、`npm test`、`npm run lint`、`npm run check:arch`；涉及门禁/覆盖率改动追加 `npm run test:coverage`。失败修根因并重跑，附命令/结果/日志路径。
7. **独立审查**：审查岗只读 diff 与验收标准；有 P0/P1 缺陷或范围漂移退回返工；P2 建议可记录后由总控决定。
8. **QA/真机验收**：按任务类型执行集成冒烟和真机走查（同类入口至少覆盖两个不同类型）；恢复竖屏/退出全屏/关弹层/清测试脏数据。
9. **PR 与合并**：有 PR 时一律先开 **draft**；测试全绿 + review findings 清零后自动批准并合并；无 PR 的本地集合同样满足门禁后由合并负责人合入目标分支、处理冲突、复验受影响用例、推送。普通推送不触发构建。
10. **收口与文档**：总控汇总结果、未验证项、证据路径；稳定架构变化更新 `docs/architecture/` + `docs/architecture/README.md`；临时状态/待办更新 `docs/handoff.md`；过程产物留 `.artifacts/waveN/`，完成报告写 `.artifacts/waveN/reports/<task-id>.md`（结论/commit 或 PR/遗留/验证证据/教训）。
11. **关闭任务**：更新 `.artifacts/waveN/NOTES.md` 状态为 `DONE`，记录合并 commit 与未验证风险；波次结束由合并负责人统一合流回归，总控汇报产出物与证据，除用户授权连跑外等用户确认后再开下一波。

## 7. 门禁与合并准入

必须全部满足才可合入：

- 改动在任务范围内；同类入口已排查；无未说明的行为变更；
- Android / iOS 双端路径已检查；涉及原生/权限/安全区/返回键/分享等有对应说明；
- `npx tsc --noEmit`、`npm test`、`npm run lint`、`npm run check:arch` 全绿；覆盖率相关改动通过 `npm run test:coverage` 且不降 ratchet；
- 独立审查通过；涉及真机/交互的改动有 QA/真机证据或明确说明未验证原因；
- 新增/变更无密钥、Cookie、隐私数据入库；无 `git add -A` 混入用户文件；
- 文档/交接已按影响更新（稳定信息进 docs，临时信息进 handoff/artifacts）。
- PR 门禁：一律先 **draft** → 测试全绿 + review agent findings 清零 → **自动批准并 merge**；遇到强阻塞、冲突语义或用户叫停时停下等待裁决。

## 8. 沟通、决策与上报

- 总控向用户汇报只讲结论和必要证据：完成了什么、改了哪些模块、验证结果、未验证/阻塞、下一步；不堆长篇过程。
- 用户明确的小问题、布局瑕疵、实现细节：按成熟产品标准直接给方案落地，不反复打断用户确认。
- 重大功能、实现难度高/范围大、涉及数据兼容/原生依赖/产品口径的改动：先整理方案请用户确认。
- 子 Agent 回传固定包含：任务号、分支/commit、改动摘要、验证命令与结果、未验证风险、所用 Skill 清单；没有证据的结论不得写成已验证。完成报告同步写入 `.artifacts/waveN/reports/<task-id>.md`（结论 / commit 或 PR / 遗留风险 / 证据 / 教训）。
- **单回合连续执行**：子线程在已授权范围内一口气做完再结束回合，不在中途停下等指示或反复向用户发问；遇到硬阻塞先记录，继续处理其余不依赖部分，最后在报告统一列出。**不得绕过门禁、安全、数据兼容红线或用户叫停**；必须由用户决策的门禁项直接挂起上报。
- 用户说“停/先别开始”时立即停止派单和新增任务，保留现有分支/文件/产物；未获明确继续指令前不重启。

## 9. 中断、失败与恢复

- 同一真机测试或同一 Bug 连续 3 次无预期效果，停止重试；按 `development.md` 写 `.artifacts/human-test-<时间>.md` 交真人实测。
- 热更新/真机会话至少每 1 分钟检查 Metro、adb、最近日志是否中断；发现中断立即按 `local-debug.md` 恢复。
- 用户继续旧任务时：先核对当前分支、worktree、看板与上下文；**不重开总控**（存活则复用，已取消才按用户指示新建），**不无差别重跑全量**，只对未完成/受影响范围做针对性验证后继续。
- 用户误暂停/误杀线程后，先检查已有提交、未提交改动与 `.artifacts/` 证据，避免重复实现或重复合并已合入的 worktree（如历史 `w6-16-visual` 重复改动不得再次合并）。
- 工作区被用户叫停时不得强推、删分支或清理用户未提交文件；只报告现状和恢复所需步骤。

## 10. 文档与过程产物归属

| 内容 | 位置 | 是否入库 |
|---|---|---|
| 稳定架构/领域规范 | `docs/architecture/*.md` + `README.md` 索引 | 是 |
| 多 Agent 流程 | `docs/multi-agent-workflow.md` | 是 |
| 新会话交接 | `docs/handoff.md`（单页、只写当前有效信息） | 是 |
| 任务看板/派单计划/契约草稿/审查报告/QA 证据 | `.artifacts/waveN/`（批次跟踪 `NOTES.md`） | 否（gitignore） |
| 任务完成报告 | `.artifacts/waveN/reports/<task-id>.md`（结论/PR 或 commit/遗留/证据/教训） | 否（gitignore） |
| 构建/调试/截图/日志 | `.artifacts/` 对应子目录 | 否 |
| 旧 Capy 交接/旧 `handoffs/` | 已清理，不再恢复 | — |

新增稳定流程/边界规则时，同步更新本文件或对应领域文档，并在 `docs/index.md` 与 `docs/architecture/README.md` 登记路由；不要把任务看板写给下一个会话当长期规范。