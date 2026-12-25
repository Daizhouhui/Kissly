# Kissly AI 开发规则

本文件由 AI 工具自动加载，对所有对话生效。开始任何任务前必须先完成下面的“开工强制检查”。

文档分工：

- 本文件：AI 自动入口与硬规则（分支、设备、共享依赖、提交/推送/验证/发布）。
- `docs/development.md`：移动端开发与质量标准，改代码前必须完整读取。
- `docs/local-debug.md`：本地真机调试手册，做真机调试前必须完整读取。
- `README.md`：项目介绍与发布版本操作说明。

改代码前必须完整读取 `docs/development.md` 和 `docs/local-debug.md`；本文件的分支、设备和共享依赖限制优先。

## 开工强制检查

1. 执行 `git rev-parse --show-toplevel`、`git branch --show-current`、`git status --short`，确认当前工作树路径和分支。
2. 读取当前工作树根目录的 `.kissly-local.md`。它不提交到 Git，保存当前工作树的路径、分支、设备名、型号、序列号和端口。字段为 `workspace`、`branch`、`role`、`device_name`、`phone_model`、`serial`、`metro_port`、`cdp_port`、`shared_node_modules`。
3. 文件中 `workspace` 和 `branch` 必须与当前目录和 `git branch --show-current` 完全一致；`device_name`、`phone_model`、`serial` 必须是同一台设备；三者同时为空表示该工作树不绑定设备、不做真机调试（如 `dev-c`）。
4. `.kissly-local.md` 不存在、字段不一致、或当前目录是工具自动新建的临时 worktree 时，立即停止修改和调试，先向用户报告实际目录与分支。禁止猜测设备、端口或擅自切换分支。
5. 通过检查后，在本次对话的第一条进度回复开头明确写出：

   `分支：<branch>｜设备：<device_name>｜Metro：<metro_port>`

   例如：`分支：dev｜设备：小米15 Pro｜Metro：8081`。`dev`、`dev-b`、`dev-c` 使用同一格式；每次输出设备信息时使用中文设备名（小米15 Pro / 红米K50），不要只写“手机 A / 手机 B”，避免用户认错设备。
6. 只能读写当前工作树根目录内的文件；禁止 `git checkout`、`git switch`、`git worktree` 操作，禁止修改其他工作树目录。唯一例外：安装本机已有的 debug APK 时，可只读使用用户提供的 APK 绝对路径，不得修改其所在工作树。

## 分支职责

| 分支 | 允许 | 禁止 |
|---|---|---|
| `dev` | 主力开发 + 集成合并（合并 `origin/dev-b`、`origin/dev-c`）+ 真机调试（优先小米15 Pro）+ 直接发版：验证后更新版本号、构建号、发布说明，提交推送 `dev`，打并推送 `v*` tag | force push；覆盖已发布 tag；两台手机同时在线时操作红米K50；占用另一工作树端口 |
| `dev-b` | 副线开发：功能/修复/样式 + 真机调试（优先红米K50）；提交并推送 `dev-b` | 合并到 `dev`/`main`；打 tag；两台手机同时在线时操作小米15 Pro；运行 `npm install`/`npm ci`/`npm update`；占用另一工作树端口 |
| `dev-c` | 副线开发：功能/修复/样式（不绑定设备，不做真机调试）；提交并推送 `dev-c` | 合并到 `dev`/`main`；打 tag；真机调试或操作任何手机；运行 `npm install`/`npm ci`/`npm update`；占用另一工作树端口 |
| `main` | 历史稳定归档 + 发版：可在 `main` 更新版本号、构建号、发布说明，提交推送 `main`，打并推送 `v*` tag | 日常功能开发（仅发版提交除外）；force push；覆盖已发布 tag |

- 在 `dev-b` 或 `dev-c` 对话中，不执行合并到 `dev` 或 `main` 的操作；开发完成后提交并推送当前分支（`dev-b` / `dev-c`），由主目录 `dev` 的对话或用户合并。
- 在 `dev` 对话中，可以合并 `origin/dev-b` 或 `origin/dev-c`、解决冲突、运行完整验证后推送 `dev`，并直接从 `dev` 发版；`main` 保留为历史稳定归档，也可用于发版，但日常功能开发不进入 `main`。

## 设备与调试锁定

- 设备中文名固定为 **小米15 Pro** / **红米K50**；默认 `dev` 优先小米15 Pro，`dev-b` 优先红米K50；`dev-c` 不绑定设备、不做真机调试，只做代码修改与 `npx tsc --noEmit` / `npm test` 静态验证（`.kissly-local.md` 的设备字段留空，`device.sh` 的设备操作会直接停止）。具体的 `workspace`、`phone_model`、`serial`、`metro_port`、`cdp_port` 只从当前工作树 `.kissly-local.md` 读取，不在跟踪文档中重复维护。
- 自动适配规则：
  1. `.kissly-local.md` 的优先序列号在线时，使用它。
  2. 优先序列号不在线且只有一台已授权设备在线时，自动使用唯一在线设备，并明确报告实际设备名、型号和序列号。
  3. 多台设备在线时，按优先序列号匹配；不匹配再按 `phone_model` 唯一匹配；仍无法唯一匹配就停止并让用户确认，不自动猜设备。
  4. 没有在线设备时停止并告知用户，不回退到其他设备。
- 只允许操作当前工作树 `.kissly-local.md` 解析出的设备（含唯一在线设备自动适配），禁止“第一台设备”或未指定序列号的 adb 命令。每次调用 adb 都必须带 `-s <实际序列号>`。
- 每个工作树只使用自己的 Metro / CDP 端口；同一台手机不要被两个 AI 对话并发调试。
- 优先使用 `scripts/dev/device.sh`，它自动读取 `.kissly-local.md`、适配在线设备、打印中文设备名，并给所有 adb 命令加 `-s`。
- Windows PowerShell 中不要把 `bash` 当成 Git Bash（可能命中 WSL 存根）；先取 Git 自带 Bash：

```powershell
$bash = Join-Path (Split-Path (Split-Path (Get-Command git).Source -Parent) -Parent) 'bin\bash.exe'
& $bash scripts/dev/device.sh devices
& $bash scripts/dev/device.sh reverse
& $bash scripts/dev/device.sh forward
```

- `device.sh reverse` 会把手机 `tcp:8081` 映射到当前工作树的 `metro_port`；`device.sh forward` 使用绑定中的 `cdp_port`，`cdp.mjs` 会自动读取 `.kissly-local.md` 的 `cdp_port`。
- 只改 JS 时使用 Metro 热更新；改原生代码、`app.json` 或插件后，才在当前工作树执行 `npx expo run:android --device <实际序列号> --no-bundler` 重新安装。只改 JS 且原生配置未变时，新设备可直接安装本机已有的 `app-debug.apk`，无需重复构建；安装后按当前工作树执行 `device.sh reverse` 和 `device.sh reload`。
- 真机调试结束恢复竖屏、退出全屏、关闭弹层，不留下测试脏数据。

## 构建与调试产物（硬规则）

- 所有构建/调试产物（APK、IPA、构建日志、截图、git bundle、性能报告）**只放仓库根的 `.artifacts/`**，该目录已在 `.gitignore`（`/.artifacts/`），永远不入库。详细分类见 `docs/local-debug.md` 第 9 节。
- 禁止散落到桌面、`C:\Users\KNNY\Downloads`、用户主目录、仓库根目录；`downloads` 里下载的临时包用完即删或移入 `.artifacts/`。
- `%TEMP%` 只允许放会话内即用即弃的中间文件（解包目录、临时导出），任务结束前删除，不要留下 `kissly-*` 目录。
- 结束任务前必须自查一遍桌面、`Downloads` 和 `%TEMP%`，确认没有本次产生的遗留文件；有输出就先归档或删除。
- iOS Debug 包（`ios-debug.yml`）打包时必须用开发机内网 IP 覆盖包内 `ip.txt`，否则真机启动即红屏 `No script URL provided`，机制见 `docs/local-debug.md` 第 10 节。

## 同步、提交与验证

- 在 `dev`、`dev-b` 或 `dev-c` 开工前，工作区干净时先同步远程：

```powershell
git fetch origin
git merge origin/dev
```

- 在 `dev` 上合并 `dev-b` 时改用：

```powershell
git fetch origin
git merge origin/dev-b
```

- 在 `dev` 上合并 `dev-c` 时改用：

```powershell
git fetch origin
git merge origin/dev-c
```

- 有未提交改动时先提交或 `git stash`，禁止带着脏工作区合并或切换分支。
- 只提交当前任务相关文件，禁止 `git add -A`。提交信息用 `<type>(<scope>): <中文摘要>`，不提交密钥、`.env`、日志、构建产物、`.kissly-local.md`。
- 验证通过后自动提交并推送当前分支：`dev` 推 `git push origin dev`，`dev-b` 推 `git push origin dev-b`，`dev-c` 推 `git push origin dev-c`，`main` 仅发版时推 `git push origin main`。只推送当前分支；禁止 force push、禁止改写历史、禁止覆盖已发布 tag。发版 tag 可由 `dev` 或 `main` 推送，`dev-b`、`dev-c` 不能推送 tag。
- 提交或合并前必须运行 `npx tsc --noEmit` 和 `npm test`，全部通过后再提交；失败必须如实报告。
- 默认同时兼容 Android 和 iOS；只改当前任务相关代码，不改动未提及的业务逻辑；真机只验证相关页面。

## 共享 node_modules

- `dev-b`、`dev-c` 的 `node_modules` 都是指向主目录 `dev` 工作树 `node_modules` 的目录联接（路径以 `.kissly-local.md` 的 `shared_node_modules` 为准）。禁止在 `dev-b` / `dev-c` 执行 `npm install`、`npm ci`、`npm update`、删除或替换 `node_modules`。
- 依赖变更只在主目录 `dev` 分支处理：先停掉所有工作树的 Metro，安装并验证后提交 `package.json`/`package-lock.json` 并推送 `dev`，再让 `dev-b`、`dev-c` 合并 `origin/dev`。
- 如果某个分支需要与其他分支不同版本的依赖，停止并告知用户；共用 `node_modules` 无法隔离不同版本。

## 发布

- `dev` 和 `main` 都可以发版：
  - `dev` 发版：先合并 `origin/dev-b`、`origin/dev-c`，运行 `npx tsc --noEmit`、`npm test` 并完成相关真机验证；然后按 `README.md`「发布版本」更新版本号、构建号和发布说明，提交并推送 `dev`，再在 `dev` 提交上打并推送 `v<version>` 标签。
  - `main` 发版：不参与日常功能开发；在 `main` 上仅做版本号、构建号和发布说明等发版提交，运行 `npx tsc --noEmit`、`npm test` 验证通过后提交并推送 `main`，再在 `main` 提交上打并推送 `v<version>` 标签。
- `main` 保留为历史稳定归档，不要求把 `dev` 的每次改动同步到 `main`，也不要求合并到 `main` 才能发版。
- 不改写、不覆盖已发布 tag；`dev-b`、`dev-c` 不打 tag。
- 普通推送 `dev`、`dev-b`、`dev-c`、`main` 不会触发构建；只有推送 `v*` 标签或手动触发 workflow 才会构建并发布 Release。
- 发布 Release 后不需要等待 GitHub Actions 构建或 Release 发布结果；推送 `v*` 标签并确认工作流已触发后即可结束，构建耗时较长，由用户在 GitHub 查看最终结果。