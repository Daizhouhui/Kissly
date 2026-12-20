# Kissly AI 开发规则

本文件由 AI 工具自动加载，对所有对话生效。开始任何任务前必须先完成下面的“开工强制检查”。

项目通用开发规范见 `.agents/skills/kissly-mobile-development/SKILL.md`，真机调试说明见 `docs/local-debug.md`。改代码前必须完整读取这两份文件；本文件的分支、设备和共享依赖限制优先。

## 开工强制检查

1. 执行 `git rev-parse --show-toplevel`、`git branch --show-current`、`git status --short`，确认当前工作树路径和分支。
2. 读取当前工作树根目录的 `.kissly-local.md`。它不提交到 Git，保存当前工作树的路径、分支、设备名、型号、序列号和端口。字段为 `workspace`、`branch`、`role`、`device_name`、`phone_model`、`serial`、`metro_port`、`cdp_port`、`shared_node_modules`。
3. 文件中 `workspace` 和 `branch` 必须与当前目录和 `git branch --show-current` 完全一致；`device_name`、`phone_model`、`serial` 必须是同一台设备。
4. `.kissly-local.md` 不存在、字段不一致、或当前目录是工具自动新建的临时 worktree 时，立即停止修改和调试，先向用户报告实际目录与分支。禁止猜测设备、端口或擅自切换分支。
5. 通过检查后，在本次对话的第一条进度回复开头明确写出：

   `当前工作树：<workspace>｜分支：<branch>｜设备：<device_name>（<phone_model> / <serial>）｜Metro：<metro_port>｜CDP：<cdp_port>`

   每次输出设备信息时使用中文设备名（小米15 Pro / 红米K50），不要只写“手机 A / 手机 B”，避免用户认错设备。
6. 只能读写当前工作树根目录内的文件；禁止 `git checkout`、`git switch`、`git worktree` 操作，禁止修改其他工作树目录。

## 分支职责

| 分支 | 允许 | 禁止 |
|---|---|---|
| `dev` | 主力开发 + 集成合并；开发功能/修复/样式；合并 `dev-b`；优先用小米15 Pro（`2410DPN6CC`）真机调试；提交并推送 `dev` | 合并到 `main`；打 tag；两台同时在线时操作红米K50；占用 8082 / 9223 端口 |
| `dev-b` | 副线开发：功能/修复/样式；优先用红米K50（`22041211AC`）真机调试；提交并推送 `dev-b` | 合并到 `dev`/`main`；打 tag；两台同时在线时操作小米15 Pro；运行 `npm install`/`npm ci`/`npm update`；占用 8081 / 9222 端口 |
| `main` | 仅发版：从 `dev` 合并、更新版本号/构建号/发布说明、打并推送 `v*` tag | 日常功能开发；跳过类型检查和测试 |

- 在 `dev-b` 对话中，不执行合并到 `dev` 或 `main` 的操作；开发完成后提交并推送 `dev-b`，由主目录 `dev` 的对话或用户合并。
- 在 `dev` 对话中，可以合并 `origin/dev-b`、解决冲突、运行完整验证后推送 `dev`；不要直接合并到 `main`。

## 设备与调试锁定

- 默认设备映射（实际序列号以 `.kissly-local.md` 为准）：
  - 主目录 `Kissly` → `dev` → **小米15 Pro**（型号 `2410DPN6CC`）→ Metro 8081 / CDP 9222
  - 工作树 `Kissly-dev-b` → `dev-b` → **红米K50**（型号 `22041211AC`）→ Metro 8082 / CDP 9223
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

- `device.sh reverse` 会把手机 `tcp:8081` 映射到当前工作树的 Metro 端口（`dev` 8081，`dev-b` 8082）；`device.sh forward` 使用绑定中的 CDP 端口（`dev` 9222，`dev-b` 9223），`cdp.mjs` 会自动读取 `.kissly-local.md` 的 `cdp_port`。
- 只改 JS 时使用 Metro 热更新；改原生代码、`app.json` 或插件后，才在当前工作树执行 `npx expo run:android --device <实际序列号> --no-bundler` 重新安装。
- 真机调试结束恢复竖屏、退出全屏、关闭弹层，不留下测试脏数据。

## 同步、提交与验证

- 在 `dev` 或 `dev-b` 开工前，工作区干净时先同步远程：

```powershell
git fetch origin
git merge origin/dev
```

- 在 `dev` 上合并 `dev-b` 时改用：

```powershell
git fetch origin
git merge origin/dev-b
```

- 有未提交改动时先提交或 `git stash`，禁止带着脏工作区合并或切换分支。
- 只提交当前任务相关文件，禁止 `git add -A`。提交信息用 `<type>(<scope>): <中文摘要>`，不提交密钥、`.env`、日志、构建产物、`.kissly-local.md`。
- 只推送到当前分支：`dev` 推 `git push origin dev`，`dev-b` 推 `git push origin dev-b`。禁止 force push、禁止改写历史、禁止从开发分支打 tag。
- 提交或合并前必须运行 `npx tsc --noEmit` 和 `npm test`，全部通过后再提交；失败必须如实报告。
- 默认同时兼容 Android 和 iOS；只改当前任务相关代码，不改动未提及的业务逻辑；真机只验证相关页面。

## 共享 node_modules

- `dev-b` 的 `node_modules` 是指向主目录 `C:\Users\KNNY\Desktop\Code\Kissly\node_modules` 的目录联接。禁止在 `dev-b` 执行 `npm install`、`npm ci`、`npm update`、删除或替换 `node_modules`。
- 依赖变更只在主目录 `dev` 分支处理：先停掉两个 Metro，安装并验证后提交 `package.json`/`package-lock.json` 并推送 `dev`，再让 `dev-b` 合并 `origin/dev`。
- 如果某个分支需要与其他分支不同版本的依赖，停止并告知用户；共用 `node_modules` 无法隔离不同版本。

## 发布

- 只有 `main` 分支可以发版：`dev` 合并到 `main` 后更新 `package.json` 版本、`app.json` 双端构建号和 `.github/release-notes/v<version>.md`，提交并推送 `main`，再打并推送 `v<version>` 标签。
- 普通推送 `main`、`dev`、`dev-b` 不会触发构建；只有推送 `v*` 标签或手动触发 workflow 才会构建并发布 Release。