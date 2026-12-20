# Kissly AI 开发规则

本文件由 AI 工具自动加载，对所有对话生效。开始任何任务前必须先完成下面的“开工强制检查”。

项目通用开发规范见 `.agents/skills/kissly-mobile-development/SKILL.md`，真机调试说明见 `docs/local-debug.md`。改代码前必须完整读取这两份文件；本文件的分支、设备和共享依赖限制优先。

## 开工强制检查

1. 执行 `git rev-parse --show-toplevel`、`git branch --show-current`、`git status --short`，确认当前工作树路径和分支。
2. 读取当前工作树根目录的 `.kissly-local.md`。它不提交到 Git，保存当前工作树的路径、分支、手机序列号和端口。文件中 `workspace` 和 `branch` 必须与当前目录和 `git branch --show-current` 完全一致。
3. `.kissly-local.md` 不存在、分支或目录不一致、或当前目录是工具自动新建的临时 worktree 时，立即停止修改和调试，先向用户报告实际目录与分支。禁止猜测设备、端口或擅自切换分支。
4. 只能读写当前工作树根目录内的文件；禁止 `git checkout`、`git switch`、`git worktree` 操作，禁止修改其他工作树目录。

## 分支职责

| 分支 | 允许 | 禁止 |
|---|---|---|
| `dev-a` | 开发 A 功能；只调试手机 A；只提交并推送 `dev-a` | 合并到 `dev`/`main`；打 tag；操作手机 B；运行 `npm install`/`npm ci` |
| `dev-b` | 开发 B 功能；只调试手机 B；只提交并推送 `dev-b` | 合并到 `dev`/`main`；打 tag；操作手机 A；运行 `npm install`/`npm ci` |
| `dev` | 集成分支：合并 `dev-a`/`dev-b`、解决冲突、运行完整类型检查和测试、推送 `dev` | 默认不直接开发新功能；不在主目录做真机调试；不打 tag |
| `main` | 发版：合并 `dev`、更新版本号/构建号/发布说明、打并推送 `v*` tag | 日常功能开发；跳过测试 |

在 `dev-a`/`dev-b` 对话中，不执行合并到 `dev` 或 `main` 的操作；合并由主目录 `dev` 的集成对话或用户完成。

## 设备与调试锁定

- 只允许操作 `.kissly-local.md` 中的 `serial` 对应手机，禁止使用“第一台设备”或未指定序列号的 adb 命令。
- 每次调用 adb 前先确认设备在线：`$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"; & $adb devices -l`。如果绑定序列号不在列表中，停止并告知用户，不要回退到其他设备。
- 当前工作树的 Metro 使用本地绑定中的 `metro_port`。手机端口映射（每次都带 `-s <serial>`）：

```powershell
& $adb -s <serial> reverse tcp:8081 tcp:<metro_port>
```

- 运行 `scripts/dev/device.sh` 或 `scripts/dev/cdp.mjs` 前，在同一个 PowerShell 命令中设置环境变量，因为每次命令都是新进程：

```powershell
$env:ANDROID_SERIAL = "<serial>"
$env:KISSLY_CDP_PORT = "<cdp_port>"
bash scripts/dev/device.sh screenshot
```

- 不操作另一分支的手机，不占用另一分支的 Metro / CDP 端口，不结束另一分支的 Metro 进程。
- 只改 JS 时使用 Metro 热更新；改原生代码、`app.json` 或插件后，才在当前工作树执行 `npx expo run:android --device <serial> --no-bundler` 重新安装。

## 同步、提交与验证

- 在 `dev-a`/`dev-b` 开工前，工作区干净时先同步集成分支：

```powershell
git fetch origin
git merge origin/dev
```

- 有未提交改动时先提交或暂存，禁止带着脏工作区合并或切换分支。
- 只提交当前任务相关文件，禁止 `git add -A`。提交信息用 `<type>(<scope>): <中文摘要>`，不提交密钥、`.env`、日志、构建产物、`.kissly-local.md`。
- 只推送到当前开发分支：`git push origin dev-a` 或 `git push origin dev-b`。禁止 force push、禁止改写历史、禁止从开发分支打 tag。
- 提交或合并前必须运行 `npx tsc --noEmit` 和 `npm test`，全部通过后再提交；失败必须如实报告。
- 默认同时兼容 Android 和 iOS；只改当前任务相关代码，不改动未提及的业务逻辑；真机只验证相关页面。

## 共享 node_modules

- `dev-a`/`dev-b` 的 `node_modules` 是指向主目录 `C:\Users\KNNY\Desktop\Code\Kissly\node_modules` 的目录联接。禁止在这些工作树执行 `npm install`、`npm ci`、`npm update`、删除或替换 `node_modules`。
- 依赖变更只在主目录 `dev` 分支处理：先停掉两个 Metro，安装并验证后提交 `package.json`/`package-lock.json` 并推送 `dev`，再让开发分支合并 `origin/dev`。
- 如果某个分支需要与其他分支不同版本的依赖，停止并告知用户；共用 `node_modules` 无法隔离不同版本。

## 发布

- 只有 `main` 分支可以发版：`dev` 合并到 `main` 后更新 `package.json` 版本、`app.json` 双端构建号和 `.github/release-notes/v<version>.md`，提交并推送 `main`，再打并推送 `v<version>` 标签。
- 普通推送 `main`、`dev`、`dev-a`、`dev-b` 不会触发构建；只有推送 `v*` 标签或手动触发 workflow 才会构建并发布 Release。