# Kissly

Kissly 是一个 Android / iOS 的 YouTube 双语字幕播放器：在 App 内播放视频，按句抓取字幕、翻译，并把收藏、订阅和历史留在本地。把 YouTube 的双语字幕做成一个原生手机 App，而不是浏览器套壳。

- **四个 Tab**：视频 / 播客 / 学习 / 我的
- **播放**：App 内加载 YouTube 移动版观看页，绕过 embed 的 Error 153；竖屏圆角视频 + 逐句双语稿，横屏沉浸字幕
- **播客**：按长节目筛选、继续收听、按频道筛选
- **学习**：今日待学、生词本、句子收藏、视频收藏、历史记录与学习统计
- **订阅**：频道 RSS 汇总，支持 `@handle`、频道链接、UC ID、Takeout CSV 导入 / 导出
- **翻译**：自动（已缓存优先；默认免费顺序 微软 → 谷歌 → Google 备用，免费失败且开启兜底时按付费顺序回退 DeepSeek → SiliconFlow → OpenRouter → OpenAI 兼容，首次付费兜底前确认）；也可手动选择 Google、系统内置离线、微软、Google 备用及上述 AI 引擎
- **同步**：WebDAV（默认 Koofr），订阅、收藏与播放进度跨设备合并
- **登录**：内置 YouTube 登录入口，登录态尽量与播放器共享；Google 可能拦截 WebView 登录，CSV 导入是兜底
- **两端**：一套 Expo / React Native 代码，Android 与 iOS

## 技术栈

Expo SDK 58 · React Native 0.88 · React 19 · TypeScript · expo-router · zustand · react-native-webview

除视频区域的 WebView 外，页面、列表、设置、订阅管理都是原生控件。

## 本地开发

需要 Node.js 22.13+。

```bash
npm install
npx expo start
```

Expo Go 未包含本地原生模块（系统内置翻译不可用），只适合预览首页、订阅和设置；播放器的 WebView / 屏幕方向能力以正式构建的 APK / IPA 为准。

### 真机调试（播放器 / WebView）

Expo Go 不包含本地原生模块，也无法可靠地测试 WebView 播放。完整的本地 debug 构建、Metro 热更新、adb 操作和 WebView CDP 调试流程见
[`docs/local-debug.md`](docs/local-debug.md)，配套工具在 [`scripts/dev/`](scripts/dev/)。
任何有 shell 权限的 AI agent 都可以按这份文档复现：`device.sh` 负责截图/点击/日志/深链，`cdp.mjs` 负责进入 WebView 内部执行 JS、抓网络和 console。

开发文档：GitHub 默认分支为 `dev`；AI 协作与分支/设备规则见 [`AGENTS.md`](AGENTS.md)，移动端开发规范见 [`docs/development.md`](docs/development.md)。

### 常用命令

```bash
npm run typecheck      # TypeScript 校验
npm run prebuild:ios   # 生成 ios/（需要 macOS 才能 pod install）
npm run prebuild:android
```

## 无 Mac 构建 iOS

仓库自带 [`.github/workflows/build.yml`](.github/workflows/build.yml)：

1. 发版分支为 `dev` 或 `main`；平时推送 `dev`、`dev-b`、`dev-c`、`main` 不会自动构建，发版时在准备发版的分支上推送 `v*` 标签（如 `v1.4.0`）会自动构建并发布 Release，也可以手动触发 **Actions → Build Kissly apps → Run workflow**。
2. 等两个 Job 完成：
   - `kissly-android` → `app-release.apk`（已内置 JS，可离线独立启动）
   - `kissly-ios-unsigned` → `Kissly-unsigned.ipa`
3. Android 直接安装 APK。当前 CI 使用固定的 debug 签名，可直接覆盖旧版；若系统仍拦截，允许「安装未知应用」即可。
4. iOS 用 Windows 上的 [Sideloadly](https://sideloadly.io/) 或 AltStore 自签安装 IPA：
   - 需要自己的 Apple ID（免费账号即可）
   - 免费签名 7 天过期，到期用同一个 IPA 重新签一次
   - 首次安装后到「设置 → 通用 → VPN 与设备管理」信任开发者证书

> IPA 是**未签名**的，这是刻意的：GitHub Actions 没有你的证书，Sideloadly 会在本地用你的 Apple ID 完成签名。不要把 IPA 直接传到手机上点安装，iOS 会拒绝。

## 发布版本

发版分支为 `dev` 和 `main`：`dev` 是主力开发与发版分支，发版前先合并通过验证的 `dev-b`、`dev-c`；`main` 保留为历史稳定归档，不做日常功能开发，但也可以在 `main` 上做版本号、构建号与发布说明提交后发版。

- **正式版**：`v<major>.<minor>.<patch>`，例如 `v1.4.0`
- **预览版**：`v<major>.<minor>.<patch>-preview.<YYYYMMDD>.<N>`，例如 `v1.4.1-preview.20261220.1`（日期按北京时间，同日序号从 1 递增）

准备新版预览时在准备发版的分支（`dev` 或 `main`）上运行 `npm run release:preview`（可先用 `--dry-run` 查看版本号与构建号变化）：脚本会自动更新 `package.json` 的 `version`、递增 `app.json` 的 `ios.buildNumber` / `android.versionCode`，并生成 `.github/release-notes/v<version>.md` 模板。补全发布说明后提交并推送当前发版分支（`dev` 或 `main`）；再打上并推送 `v<version>` 标签即可触发双端构建和 GitHub Pre-release 发布（仅推分支不会构建）。正式版则手动更新 `package.json` 的 `version` 与 `app.json` 的双端构建号，并新增对应的 `.github/release-notes/v<version>.md`，提交并推送当前发版分支后再打上并推送 `v<version>` 标签。

## 首次配置

### 1. 添加频道

首页右上角 `+`，粘贴：

- `https://www.youtube.com/@handle`
- `https://www.youtube.com/channel/UC...`
- 单个视频链接（会自动识别频道）

也可以在「订阅管理」里导入 YouTube Takeout 的 `subscriptions.csv`。

### 2. 翻译引擎

「我的 → 翻译引擎」：

- **自动（默认）**：已缓存优先；免费顺序 微软 → 谷歌 → Google 备用，免费失败后按付费顺序兜底 DeepSeek → SiliconFlow → OpenRouter → OpenAI 兼容（只尝试已配置 Key 的引擎，首次付费兜底前会确认）
- **微软翻译**：Edge 免费接口，无需 Key
- **谷歌翻译**：网页免费接口，国内通常需要代理
- **Google 备用**：内置公共预设，自动链最后兜底，也可手动选择
- **系统内置**：ML Kit 离线翻译，首次使用需下载语言包
- **DeepSeek**：填 API Key，质量最好；免费接口失败时才会用到
- **SiliconFlow**：国内直连，可自选模型
- **OpenRouter**：聚合多家模型，需 OpenRouter Key
- **OpenAI 兼容**：可保存多套 Base URL、模型和 Key

API Key 存在系统安全存储（iOS Keychain / Android Keystore），不会写进 WebDAV。

### 3. WebDAV

默认地址已经填好：

```text
https://app.koofr.net/dav/Koofr
```

在 Koofr 网页版「设置 → 应用密码」生成一个专用密码，填到 App 里。同步文件夹默认 `Kissly`，会在首次同步时自动创建。

同步内容：

- `subscriptions.json`：订阅列表（含分组、排序与删除标记）
- `favorites.json`：视频收藏（只存视频身份，播放位置由进度文件负责）
- `sentences.json`：句子收藏（最多 500 条）
- `vocabulary.json`：生词本
- `progress.json`：播放进度（最近 60 条、30 天内，最多每 3 分钟写入一次）
- `settings.json`：只同步语言对（源语言、目标语言、学习语言）

不同步：模型与 API Key、字幕样式、主题、缓存、YouTube 登录 Cookie。集合类数据按 id 取并集并用删除标记传播删除；设置按每个字段的时间戳取较新的一方。换设备看同一视频能接着播放，但播放权限仍需各自登录。

## 播放器说明

- 播放源是 `https://m.youtube.com/watch?v=...` 移动版观看页，不再使用 `embed` iframe；旧方案没有 Referer，会触发 Error 153。
- 竖屏：视频下方是逐句稿，点任意一句可跳转；当前句原文字幕使用主题色高亮，译文灰色。
- 横屏：自动锁定横屏，顶部进度条与时间，半透明控制层，底部双语字幕。
- 字幕底部动作：字幕设置（模式）、收藏视频、进入精听、全屏；精听模式提供译文显隐、退出精听与收藏当前句。
- 「更多设置」：字幕与手势、字幕滚动、搜索字幕、导出字幕 / PDF、定时关闭、跟读录音、播放时屏幕常亮、分享视频、收藏视频、登录 YouTube、重新翻译字幕；字幕样式、字号与翻译引擎在「我的」设置页统一管理。
- 画质：播放器内可临时切换当前视频画质，默认档位在「我的 → 播放设置」里设置；支持自动自适应与 720P / 1080P / 2K / 4K 等固定档位，视频不支持所选档位时会回落到最高可用画质。
- 字幕轨通过 YouTube 移动客户端接口获取；网页版 `timedtext` 现在对匿名请求返回空 body，移动端接口仍能拿到正常的逐句数据。

## 已知限制

- 顶层 `embed` 地址仍会报 Error 153；本 App 已改为观看页，不再使用 embed。
- 没有字幕轨的视频无法翻译；自动字幕也不一定每句话都有。
- Google 从 2021 年起禁止 WebView 内登录，App 内登录可能被拦截；订阅可用 CSV 导入。
- iOS 不支持真正的后台播放；Android 的后台音频也受系统限制，当前只保证屏幕常亮。
- 不做视频下载、不去广告。画质支持自动自适应和固定档位选择（含 4K）；视频不支持所选档位时会回落到最高可用画质。
- 国内网络访问 YouTube / 谷歌翻译需要自备网络条件；微软与 DeepSeek 通常可直连。

## 目录

```text
app/                     # expo-router 页面
  (tabs)/                # 视频 / 播客 / 学习 / 我的
  player.tsx             # 观看页播放器 + 字幕翻译
  watch.tsx              # kissly://watch 深链别名
  channel.tsx            # 频道页
  add-subscription.tsx   # 添加频道 / 视频链接
  subscriptions.tsx      # 订阅管理
  favorites.tsx          # 视频 / 句子收藏
  vocabulary.tsx         # 生词本
  history.tsx            # 历史记录
  learning-stats.tsx     # 学习统计
  youtube-account.tsx    # YouTube 登录 / 订阅导入
  settings/              # 翻译 / 播放 / 字幕 / 外观 / WebDAV / 关于等
src/core/                # YouTube、翻译、同步、存储与纯逻辑
src/hooks/               # 数据与交互 hooks
src/ui/                  # 主题与通用组件
src/tokens.ts            # 圆角 / 水波纹 token
src/theme.ts             # 主题色与明暗主题
plugins/                 # Expo 原生插件
modules/kissly-system-translate/  # 本地系统翻译原生模块
scripts/                 # 测试与发布脚本；scripts/dev/ 真机调试工具
```

## 许可

GPL-3.0。播放器与字幕实现参考了 [Kiss Translator](https://github.com/fishjar/kiss-translator) 的桌面版思路；移动端是独立实现。

字幕与翻译内容仅供个人学习使用，请尊重原视频版权。
