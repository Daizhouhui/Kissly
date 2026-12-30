# Kissly

Kissly 是一个 Android / iOS 的 YouTube 双语字幕播放器：在 App 内播放视频，按句抓取字幕、翻译，并管理订阅、收藏、生词与学习记录；支持 WebDAV 跨设备同步。

## 功能概览

- **视频 / 播客**：四个 Tab 为视频、播客、学习、我的；App 内 WebView 播放 YouTube 移动版观看页
- **字幕与翻译**：逐句双语稿、逐词高亮、多翻译引擎（免费与 AI 引擎可选）与本地缓存
- **学习**：生词本（多词本、五态掌握度）、闪卡复习、句子 / 视频收藏、历史、学习统计、跟读口语评分
- **查词**：离线词典 + 在线释义补全 + AI 词详解
- **同步**：WebDAV 合并订阅、收藏、进度、生词与设置
- **双端**：一套 Expo / React Native 代码，Android 与 iOS

## 技术栈

Expo SDK 58 · React Native 0.88 · React 19 · TypeScript · expo-router · zustand · react-native-webview

## 本地开发

需要 Node.js 22.13+。

```bash
npm install
npx expo start
```

Expo Go 不含本地原生模块（系统翻译等），播放器 / WebView 调试请使用本地 Debug 包。

常用命令：

```bash
npm run typecheck        # tsc --noEmit
npm test                 # jest 全量测试
npm run lint             # eslint + prettier
npm run check:arch       # 核心 + 架构测试
npm run test:coverage    # 覆盖率门禁
```

真机调试、Metro 热更新、adb 操作与 WebView CDP 见 [`docs/local-debug.md`](docs/local-debug.md)，脚本在 `scripts/dev/`。

## 开发文档

- AI 入口与硬规则：[`AGENTS.md`](AGENTS.md)
- 当前交接与待办：[`docs/handoff.md`](docs/handoff.md)
- 多 Agent 协同开发流程：[`docs/multi-agent-workflow.md`](docs/multi-agent-workflow.md)
- 文档分层与任务路由：[`docs/index.md`](docs/index.md)
- 移动端开发规范：[`docs/development.md`](docs/development.md)
- 架构文档索引：[`docs/architecture/README.md`](docs/architecture/README.md)

**不要一次性读完整目录**：按 `AGENTS.md` / `docs/index.md` 的任务路由只读对应文档。

## 分支与发布

- `dev`：主力开发、集成合并、真机调试与直接发版
- `dev-b` / `dev-c`：副线开发；禁止合并到 `dev` / `main`，禁止打 tag
- `main`：历史稳定归档，仅发版提交

发版通过推送 `v*` 标签（或手动触发 GitHub Actions）构建并发布 Release。正式版 `v<major>.<minor>.<patch>`；预览版用 `npm run release:preview` 生成版本号、构建号与发布说明模板，提交推送后再打 `v*` 标签。

Android 与 iOS 构建产物由 `.github/workflows/build.yml` 产出（Android APK 可直接安装；iOS 为未签名 IPA，需用 Sideloadly / AltStore 自签）。完整发布步骤见仓库 workflow 与 `docs/development.md`。

## 目录

```text
app/           # expo-router 路由（视频 / 播客 / 学习 / 我的 / 播放器 / 设置等）
src/app/       # 应用壳、页面组合、适配器
src/core/      # 纯逻辑域：foundation / settings / learning / dictionary / youtube / captions / translate / library / sync / speaking
src/player/    # 播放器界面、状态与 WebView bridge
src/ui/        # 主题与通用组件
plugins/       # Expo 原生插件
modules/       # 本地原生模块（系统翻译等）
scripts/       # 发布、质量与真机调试工具
docs/          # 文档（先看 docs/index.md）
```

## 许可

GPL-3.0。字幕内容仅供个人学习使用，请尊重原视频版权。