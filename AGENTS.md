# Kissly AI 开发入口

本文件自动加载。只放硬规则、文档路由和最小开工流程；**按任务读取对应文档，禁止一次性读完整个 `docs/`**。

## 1. 开工强制检查

1. 执行 `git rev-parse --show-toplevel`、`git branch --show-current`、`git status --short`，确认当前工作树和分支。
2. 读取当前工作树根目录的 `.kissly-local.md`（不提交 Git）：`workspace`、`branch`、`role`、`device_name`、`phone_model`、`serial`、`metro_port`、`cdp_port`、`shared_node_modules`。
3. `workspace` / `branch` 必须与当前目录和分支一致；设备字段必须属于同一台设备；设备字段全空表示不绑定设备（如 `dev-c`）。不一致或临时 worktree 立即停止并报告。
4. 通过检查后，本次对话第一条进度回复开头写：
   `分支：<branch>｜设备：<device_name>｜Metro：<metro_port>`
   设备名用中文：`小米15 Pro` / `红米K50`。
5. 只读写当前工作树内的文件；禁止 `git checkout`、`git switch`、`git worktree`，禁止改其他工作树（安装已有 debug APK 的只读路径除外）。

## 2. 产品红线与用户约束

- 项目是 Expo / React Native 跨端 YouTube 客户端，Android 与 iOS 必须同时兼容。
- 播放器维持 WebView 内嵌 YouTube 方案，不切换/提议替换原生播放器。
- 指定 Bug 只改相关代码与同类入口，不改未提及业务逻辑；不得用关闭/禁用功能当修复；真机只测相关页面。
- 新功能/修复优先测试先行、薄切片、小步提交、每步全绿；跳过验证阶段必须在报告说明原因。
- 字幕公式 / 字号 / 字体设置改造已列入 `docs/handoff.md` 待办，由 AI 按任务方案开发；改动需保留旧设置键与存档兼容。
- 不删除既有功能、数据、存储键、WebDAV / 深链兼容；不做/不动会员、订阅、支付、官方云账号、AI Talk。
- 产品对标 Trancy 但无付费体系；保留 AI 能力与用户自定义翻译引擎 / API Key；动态背景取色不能写死单帧颜色。
- 真机或同一测试连续 3 次无效果：停止重试，整理记录并交真人实测。
- 热更新任务期间至少每 1 分钟检查 Metro / adb / 日志是否中断。
- 任务未得到用户明确“开始 / 继续”指令前不自行派单或改代码；当前用户要求恢复高并发多智能体模式且不在意消耗。
- 所有临时产物只能写仓库根 `.artifacts/`；不得落桌面、Downloads、主目录。`.artifacts/` 已在 `.gitignore`。
- 任务收尾（真正执行过任务的轮次）运行打铃：
  `C:\Users\KNNY\Doubao\chats\2026-12-24\new-chat\DoubaoTaskChime\打铃.ps1`

## 3. 文档分层与读取路由

**默认只读：** 本文件 +（新会话首次）`docs/handoff.md`。
**多智能体/总控任务必读：** `docs/multi-agent-workflow.md`（**总控与每个子 Agent 开工必读**：岗位、派单、并行分支、门禁、合并、中断恢复）。
**再按任务只读 1~2 份对应文档**，不要读整目录，也不要把旧审计报告/看板一次性灌入上下文。

| 任务主题 | 只读这份（按需加关联文档） | 不要读 |
|---|---|---|
| 多 Agent 协同 / 总控 / 派单 / 并行开发 / 合并 | `docs/multi-agent-workflow.md`（总控与每个子 Agent 必读） | 无关领域文档（各子任务再按自己的路由读对应领域） |
| 通用开发规范 / 工作流 | `docs/development.md` | 各领域 architecture 文档 |
| 真机 / 热更新 / adb / CDP / 构建 | `docs/local-debug.md` | 业务领域文档 |
| 精听 / 跟读 / 口语评分 / ASR / 录音 | `docs/architecture/speaking.md`；只有涉及播放器 UI/播放链路才加 `player.md` | **`learning.md`** |
| 生词本 / 闪卡 / SRS / 学习计划 / 学习统计 | `docs/architecture/learning.md` | `speaking.md` |
| 查词 / 词典 / 释义 / 音标 | `docs/architecture/dictionary.md`（查词接入再看 `learning.md` 的 wordLookup 段） | `translation.md`（除非做在线翻译/AI 详解） |
| 播放器 / 字幕 / 全屏 / 逐句稿 / 手势 | `docs/architecture/player.md`；字幕抓取/缓存再加 `captions-store.md` | `learning.md`、`sync.md` |
| YouTube 元数据 / 频道 / 视频解析 | `docs/architecture/youtube-data.md` | 播放器 UI |
| 翻译 / AI 断句 / 引擎路由 | `docs/architecture/translation.md` | `speaking.md` |
| 首页 / 播客 / 订阅 / 收藏 / 历史 / 壳导航 | `docs/architecture/library.md`（UI/路由再加 `app-shell.md`） | `player.md`（除非改播放器） |
| WebDAV 同步 / 设置同步 / 导入导出 | `docs/architecture/sync.md`；存储键再加 `settings.md` | `player.md`、`speaking.md` |
| 设置项 / 存储键 / 画质偏好 | `docs/architecture/settings.md` | `player.md`（除非改播放器设置接入） |
| i18n / CJK 门禁 / lint / 架构门禁 | `docs/architecture/i18n-and-gates.md` | 业务领域文档 |
| 网络异常 / 重试 / 错误态 | `docs/architecture/network-errors.md` | 其他文档 |
| 主题 / 视觉 / 动效 / 组件样式 | `docs/design/style-system.md`、`docs/design/trancy-design-spec.md`（仅设计类任务） | `sync.md` 等无关领域 |
| 性能测量 / 预算 | `docs/architecture/performance.md` | 业务领域文档 |

完整文档地图见 `docs/index.md` 与 `docs/architecture/README.md`。找不到对应文档时先查索引，不要盲读全部。

## 4. 分支、设备与共享依赖

| 分支 | 允许 | 禁止 |
|---|---|---|
| `dev` | 主力开发 + 集成合并 + 小米15 Pro 调试（界面布局/样式参考基准）+ 直接发版 | force push、覆盖已发布 tag、占用其他工作树端口 |
| `dev-b` | 副线开发 + 红米K50 调试 + 推送 `dev-b` | 合并到 `dev`/`main`、打 tag、操作小米15 Pro、`npm install`/`npm ci`/`npm update` |
| `dev-c` | 副线开发（不绑定设备、不做真机调试） | 合并、打 tag、操作任何手机、改 `node_modules` |
| `main` | 历史稳定归档 + 发版提交 | 日常功能开发、force push、覆盖已发布 tag |

- `dev-b` / `dev-c` 的 `node_modules` 指向主目录 `dev` 工作树，禁止在副线安装/替换依赖；依赖变更只在 `dev` 处理。
- 设备名固定：`dev` 优先 `小米15 Pro`，`dev-b` 优先 `红米K50`；`dev-c` 设备字段留空。具体型号/序列号/端口只从当前工作树 `.kissly-local.md` 读取，不写进跟踪文档。
- 自动适配：优先序列号在线用它 → 不在线但仅一台已授权在线可用唯一设备并报告 → 多台无法唯一匹配则停止询问 → 无设备停止。所有 adb 命令必须带 `-s <serial>`。
- 双机并行热更新：小米15 Pro（`dev`）与红米K50（`dev-b`）均已授权开启热更新并行测试；同代码可共用一个 Metro 端口（每台设备各自 `reverse`），不同分支用各自工作树 `.kissly-local.md` 的 Metro 端口错开。界面布局/样式对照优先以小米15 Pro 截图为准。
- PowerShell 中不要直接调 `bash`（可能命中 WSL），用 Git 自带 Bash：
  ```powershell
  $bash = Join-Path (Split-Path (Split-Path (Get-Command git).Source -Parent) -Parent) 'bin\bash.exe'
  & $bash scripts/dev/device.sh devices
  ```
- 手机当前状态只认实际查询结果；不要碰用户明确要求不操作的设备。

## 5. 验证、提交与发布

- 开工前工作区干净时先 `git fetch origin` + 合并对应远程分支（具体见 `docs/development.md`）。
- 只提交当前任务文件，禁止 `git add -A`；提交信息 `<type>(<scope>): <中文摘要>`，不提交密钥、`.env`、日志、构建产物、`.kissly-local.md`。
- 默认验证：`npx tsc --noEmit`、`npm test`（即 jest）；涉及门禁/文档/格式再按任务跑 `npm run lint`、`npm run check:arch`。改动相关门禁必须真实通过，不伪造结果。
- 验证通过后推送当前分支：`git push origin dev` / `dev-b` / `dev-c`；`main` 仅发版时推送。禁止 force push、改写历史、覆盖已发布 tag。
- 普通推送不触发构建；只有推送 `v*` tag 或手动触发 workflow 才发布 Release。
- 详细发布流程以 `README.md` 与 `docs/development.md` 为准；发版后不必等 Actions 构建结果。

## 6. Git Bash 与产物检查

- 结束任务前自查桌面、`Downloads`、`%TEMP%` 无本次遗留文件；有产物移到 `.artifacts/` 或删除。
- iOS Debug 包必须用开发机内网 IP 覆盖包内 `ip.txt`，否则真机红屏 `No script URL provided`；详见 `docs/local-debug.md`。