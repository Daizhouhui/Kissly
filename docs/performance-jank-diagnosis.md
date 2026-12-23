# Kissly 全 App 与视频播放页卡顿静态诊断报告

## 审计基线与证据说明

- 仓库路径：`C:\Users\KNNY\Desktop\Code\Kissly`
- 分支：`dev`，诊断时 HEAD：`f7e7635d7fd796534860642c3511e16227d428f6`，工作树初始 `git status` 干净。
- 应用标识：名称 `Kissly`，Android 包名与 iOS Bundle ID 均为 `com.kissly.app`，版本 `1.4.0`（`app.json` 中 `versionCode` / `buildNumber` 均为 `33`）。
- 本轮边界：**只做只读代码审查 + 在桌面 Node 中运行项目的纯函数做机制与量级验证**。未修改任何业务代码，未操作手机，未采集真机运行时 trace。
- 静态验证状态：已执行 `npx tsc --noEmit`（通过）；已核对 `node_modules` 中 `react-native-webview@14.0.1`、`zustand`、`@react-native-async-storage/async-storage@2.2.0` 的实际磁盘源码（避免引用过期快照）。
- 文中定位统一采用 **「文件路径 + 方法名 / 组件名 / 常量名」**，不写代码行号，方便后续代码变动后继续引用。

### 证据等级标签

| 标签 | 含义 |
|---|---|
| 【A 机制已证实】 | 直接从当前磁盘源码（含依赖包原生代码）确认的逻辑链路或 React / Zustand 语义，条件成立时必然发生。 |
| 【B 本地执行已验证】 | 用 Node 直接加载项目真实 TS 模块跑出的确定性结果（如引用是否相等、键数量、参考耗时、JSON 体积）。**耗时仅代表桌面 Node V8 参考值，不等于手机 Hermes 实测值。** |
| 【C 静态推断·需运行验证】 | 机制成立，但具体卡顿幅度、在设备上的触发频率或与视频解码/GPU 的占比，必须靠真机数据量化。 |
| 【D 待补充信息】 | 项目文件本身无法提供的事实（用户实际测试机型、安装包类型、使用配置、缓存体量等），不猜。 |

---

## 一页速览：核心结论

**结论：不需要全项目重构，也不需要一上来重写播放器或拆散整个 `app/player.tsx`。**

卡顿由两类问题构成，并且会在视频播放页**强烈叠加**：

1. **全局共性原因（抬高所有页面的基础延迟）**
   - 单一 Zustand `persist` 大 store 在任何 `setState` 后都**无条件全量 `JSON.stringify` 并写 AsyncStorage**，不做内容去重、不做防抖；`patchSettings` 即使传的是相同值也会返回全新 `settings` 对象。
   - 路由默认 `freezeOnBlur: false` 且项目未覆盖：后台 Tab、Stack 下层页面（包括压在下面的 `/player`）保持挂载并响应 store 变化；多个页面和 hook 宽订阅整个 `state.settings` 或 `state.history`。
   - 全 App 通用 `AppPressable` 自带本地布局 state、多个动画值、多路 store selector 订阅、`measureInWindow` 波纹测量和 `overflow: 'hidden'` 裁剪，且在列表行、弹层行中被嵌套大量使用；`VideoCard` 等列表项未 `React.memo`。

2. **视频播放页专项原因（解释为什么播放页“做任何操作都卡”）**
   - **最致命的确定性放大器【A + B】**：`normalizeSettings` 每次都会重建 `openaiProfiles`（新数组 + 新元素对象）和 `autoFreeOrder` / `autoPaidOrder`（新数组）。而这两个字段都在 `PlayerScreen` 字幕加载 `useEffect` 的依赖数组里。结果是——**播放页或从播放页打开的翻译设置页里，任意一次 `patchSettings`（哪怕只是开关“屏幕常亮”、改字号一档、在模型输入框里敲一个字符）都会立即销毁当前字幕翻译会话、重新读缓存并 `JSON.parse`、重建会话、加载多键译文缓存、全量重分段并整页重渲染**。源码注释本意是“用户在设置页改完后**回来**再重翻”，但因为没做路由聚焦判断，在用户**还停留在设置页点按/打字时**就已经在底层反复重载。
   - **单组件巨型状态汇聚**：`PlayerScreen` 所在文件约 6400 余行，文件内约 63 处 `useState`、40 处 `useEffect`、74 处 `useRef`，而 `useMemo` 仅 7 处、`useCallback` 仅 4 处（全文件正则计数）。桥时钟 900ms 上报、翻译进度 300ms 节流全量回调、横屏顶层 10Hz 逐词时钟、进度条 touchmove 逐帧 setState、`visibleCueRange` 变化全部进入同一个组件重渲染；`VideoStage`、`TranscriptList`、`SheetRow`、`SwitchPill` 均未 `React.memo`。
   - **字幕分段与列表重挂载风暴**：`session.ts` 每次进度回调用 `buildProgress()` 克隆**全片所有 cue**；`cues` memo 每次都全量执行 `sentenceCues` → `segmentSubtitleCues`。桌面 Node 实测 1500 条原始字幕断句产生 3000 条显示字幕，**全部命中分段缓存时单次重跑仍需约 362.5 ms，冷分段约 897 ms**（非手机实测值）。`TranscriptList` 的 `keyExtractor` 含 `index`，断句分组一变就会引起后续行 key 全变、批量卸载重挂；`CueFade` 在 `visible` 切换时返回不同根组件类型（普通 `View` 与 `CueFadeAnimated`），导致进入可见范围的行**整棵子树卸载重挂**。
   - **拖动进度条叠加 5 条重负载链路**：拖动中是纯 JS 线程 responder + 整页 `seekPreview` setState + `useNativeDriver: false` 的轨道 `height` 布局动画；松手瞬间又同时叠加 `session.setPlaybackState({ seeking })` 触发的强制全量 `emitProgress(true)`、窗口重算与新批次翻译请求、`activeIndex` 跳变触发的多次 `measureInWindow` + 无动画硬跳滚动校正、以及多行重挂。
   - **“更多设置”弹层自身开销**：弹层状态挂在 `PlayerScreen` 顶层，打开动画前先 `setMounted(true)`（多一次整页 render）再等 2 帧 `requestAnimationFrame`；竖屏主面板一次性非虚拟化挂载 7 组约 26 个 `SheetRow`，每个开关行存在多层 `AppPressable` / `useAppTheme` 嵌套订阅；打开期间底层播放页任何一次 render 都会连带把弹层 JSX 重跑一遍。

3. **为什么 Debug 明显更卡、Release 稍好但仍卡**
   - Debug 包走 Metro 未压缩 bundle、`__DEV__ = true`（React 开发模式校验和警告开销、无生产裁剪），并通过 WebSocket dev bridge 通信；项目 `docs/local-debug.md` 涉及本地调试与 WebView 调试说明，debug 包若在 Chrome `chrome://inspect` 中挂接了 WebView inspect，会进一步显著拖慢 WebView 内 JS 执行与页面渲染。
   - 但上面列出的核心根因（P2 字幕会话误重启、P3 全量分段与对象克隆、P4 组件类型切换重挂、P5 进度条布局动画、G1 全量持久化）**与 `__DEV__` 无关，在 Release 中完整存在**。Release 只是单帧 JS 执行与 React 调度开销变小，因此表现为“稍好，但仍然卡”。

---

## 1. 技术栈、架构、入口和构建方式摘要（不预设架构的扫描结果）

### 1.1 技术栈与核心依赖

依据 `package.json`、`app.json`、`app.config.ts`、`metro.config.js`、`android/gradle.properties`、`plugins/` 及源码实际 import 扫描（Git 跟踪文件约 318 个、约 7.2 万行）：

| 类别 | 实际选型与版本（来自 `package.json` / `node_modules`） | 在项目中的角色与证据 |
|---|---|---|
| 框架与引擎 | Expo `~58.0.26`（SDK 58）、React Native `0.88.1`、React `19.3.0` | `newArchEnabled: true`（`app.json`、`android/gradle.properties`），Hermes（`hermesEnabled=true`），Fabric 新架构。 |
| 路由 | `expo-router ~58.0.32` | 文件路由，`package.json` 的 `"main"` 为 `expo-router/entry`，入口组件树在 `app/_layout.tsx` 的 `RootLayout`。 |
| 状态管理与持久化 | Zustand `^5.1.0`（`persist` + `createJSONStorage`）+ AsyncStorage `2.2.0` + `expo-secure-store` | 单一全局 store `useAppStore`（`src/core/store.ts`），持久化键名 `kissmobile.app`；API Key 等密钥存 SecureStore（`src/core/secrets.ts` 等）。 |
| 视频播放器 | **`react-native-webview 14.0.1`**（WebView 内嵌 YouTube 移动网页），**不是**原生 `expo-video` / `react-native-video` 承载主画面 | `src/ui/playerRuntime.tsx` 的 `AnyWebView`、`WATCH_UA`（Android 伪装 Pixel 8 / Android 14，iOS 伪装 iPhone Safari）；`src/ui/VideoStage.tsx` 渲染 WebView；`src/core/playerWebScript.ts` 生成注入脚本 `playerBridgeScript(...)`（桌面实测生成字符串约 69,007 字符 / 约 71KB UTF-8）。注：代码中存在 `nativeVideo` prop，需以实际传值为准，默认链路为 WebView 网页播放器。 |
| 字幕抓取与解析 | 自研 Innertube / timedtext 抓取 + 纯 JS 解析器 | `src/core/youtube/innertube.ts` 的 `fetchCaptionCues`、`src/core/youtube/parse.ts` 的 `parseCaptionText`（`parseJson3` / `parseSrv3` / `parseVtt`）、`src/core/youtube/captionCache.ts`（缓存键 `captions:v3:{videoId}:{lang}` 等）。 |
| 字幕断句与 NLP | `wink-nlp ^2.4.0`（懒加载）+ 自研规则分组 | `src/ui/sentenceSegmentation.ts` 的 `segmentSubtitleCues` / `splitTextIntoSentences`（内部按需 `require('wink-nlp')`，带 `cueSegmentCache` LRU）；`src/ui/subtitleStyle.ts` 的 `sentenceCues` 包装；`app/player.tsx` 在 `sentenceMode === 'ai'` 时走 `sentenceCuesWithAiPlan`。 |
| 字幕翻译调度 | 自研会话调度器 | `src/core/translate/session.ts` 的 `createSubtitleSession`；并发、节流、自动补全等常量在 `src/core/translate/config.ts`；引擎链与缓存键在 `src/core/translate/autoOrder.ts`；缓存挑选在 `src/core/translate/cacheSelection.ts`。 |
| 动效与手势 | Reanimated `4.7.1`、`react-native-gesture-handler ~3.3.0`、RN 内置 `Animated` 混用 | Reanimated 用于首页滚动 shared value、底栏弹簧、背景动画（UI 线程 worklet）；RN `Animated` 用于 `AppPressable`、弹层 `useSheetTransition`、`CueFade`、进度轨 `seekGrow`、字号滑块 `FontSizeSlider`（部分 `useNativeDriver: false`）。进度条拖动本身用的是 View responder 而非 RNGH/Reanimated。 |
| UI 与视觉 | `@expo/vector-icons`（Ionicons）、`expo-image ~58.0.18`、`expo-linear-gradient`、`expo-glass-effect` | 全局自定义按压组件 `src/ui/app-pressable.tsx`（导出 `AppPressable`）；`src/ui/VideoCard.tsx`；`src/ui/root-background.tsx` 全局渐变背景；`src/ui/liquid-tab-bar.tsx` 液态玻璃底栏。 |
| 其他原生能力 | `expo-screen-orientation`、`expo-speech`、`expo-keep-awake`、`expo-audio`、`expo-notifications`、`expo-sharing`、`expo-file-system` | 全屏横竖屏旋转、跟读 TTS 与录音、防熄屏、本地通知等。 |

**依赖声明卫生提醒（非卡顿主因，但影响构建可重复性）**：
- `expo-glass-effect` 未在 `package.json` 的 `dependencies` 中直接声明，但在 `package-lock.json` 和 `node_modules` 中存在（本地版本 `58.0.5`，由传递依赖提升安装），业务代码（`app/(tabs)/_layout.tsx`、`src/ui/liquid-tab-bar.tsx`）直接 import 它。建议在 `package.json` 显式声明对应 SDK 58 版本，避免换环境安装后 hoist 位置变化导致解析失败。
- `expo-updates` **没有安装**（不在 `package.json` 也不在 `node_modules`）。本地未入 Git 的 `android/app/src/main/AndroidManifest.xml` 里看到的 `expo.modules.updates.ENABLED=false` 是**旧 prebuild 残留**。CI 重新 prebuild 后不会包含 EAS OTA 模块，应用内自更新走 GitHub Release APK（`src/core/appUpdate.ts`）。

### 1.2 架构分层与入口运行链路

项目是典型的 Expo Router + 单 Zustand store 应用，分层大体清晰，但**播放页把大量业务编排、状态机、UI JSX 揉在了一个超大屏幕组件里**：

- 页面路由层（`app/`）：
  - `app/_layout.tsx`：`RootLayout` 包裹 `GestureHandlerRootView` → `SafeAreaProvider` → `ThemeProvider` → `RootBackgroundProvider`（全局共用 `LinearGradient` 背景层）→ `ErrorBoundary` → `Stack`（`screenOptions` 设 `backgroundColor: 'transparent'`、`animation: 'fade'`），并常驻 `YoutubeLoginProbe`、`AppAlertHost`、`AppToastHost`。
  - `app/(tabs)/_layout.tsx`：4 个底部 Tab（`index` 视频流、`podcast` 播客、`learning` 学习、`me` 我的），`sceneStyle` 透明、`animation: 'fade'`，**未设置 `freezeOnBlur`**。底栏通过 `canUseLiquidGlassTabBar` 判定：仅当 `platform === 'ios'` 且系统液态玻璃与 GlassEffect API 均可用时（`src/core/tabBarGlass.ts`）使用 `LiquidGlassTabBar`；Android 及其他情况使用常规底栏 + 自定义 `TabBarButton`。
  - 业务页面：`app/player.tsx`（播放页）、`app/settings/*.tsx`（各设置子页，含 1485 行的 `translation.tsx`）、`app/channel.tsx`、`app/favorites.tsx`、`app/history.tsx`、`app/vocabulary.tsx` 等。
- UI 组件层（`src/ui/`）：`VideoStage`、`TranscriptList`、`playerSheets`（`SheetRow`、`SwitchPill`、`FontSizeSlider`）、`playerChrome`（`CueFade`、`CueTranslationSkeleton`、`TranscriptSkeleton`）、`app-pressable`、`VideoCard` 等。
- 核心逻辑层（`src/core/`）：`store.ts`（全局状态与持久化）、`settingsNormalize.ts` / `settingsSync.ts`（设置规范化与时间戳比较）、`youtube/`（Innertube、字幕抓取解析、缓存）、`translate/`（翻译会话、引擎链、限流冷却、缓存挑选）、`storage.ts` / `cacheExpiry.ts`（缓存清理）。

**启动与全局运行链路**：

```text
expo-router/entry
  └─ app/_layout.tsx: RootLayout
       ├─ persist rehydrate（AsyncStorage 读取 'kissmobile.app' → JSON.parse → settingsMigration / normalizeSettings）
       │    └─ hydrate 完成后 setHydrated(true)（注意：非持久化字段也会触发一次全量 persist 写盘）
       │    └─ 延迟约 2.5s + requestIdleCallback → pruneExpiredCaches()
       │         （AsyncStorage.getAllKeys → multiGet 所有匹配缓存前缀的完整原文 → 逐条 JSON.parse 只为读 at 判过期）
       └─ Stack（fade，透明背景）
            └─ app/(tabs)/_layout.tsx: Tabs（4 Tab，fade，freezeOnBlur 默认 false）
                 └─ 点击视频 router.push('/player')
                      └─ app/player.tsx: PlayerScreen
                           ├─ VideoStage（未 memo）→ AnyWebView → 加载 m.youtube.com/watch?v=... + 注入 playerBridgeScript(~69KB)
                           │    └─ WebView 内 window.__kiss：
                           │         · bridge.timer 每 900ms report(false) → postMessage({ type: 'time', ... })
                           │         · bridge.cssTimer 每 3000ms injectCss（重写 <style> textContent）
                           │         · qualityWatchTimer / enforceAutoQuality（auto 画质策略检查）
                           │         · 回传 qualities / audio-tracks / cue-ended / seek-stalled / problem / blocked 等
                           │    └─ PlayerScreen.handleMessage → 各 setState → PlayerScreen 整页 render
                           └─ 字幕链路：
                                loadCachedCaptions / fetchCaptionCues（未命中缓存时走网络多格式解析）
                                → setSourceCues
                                → createSubtitleSession（loadCache 并发读最多 9+ 个候选缓存键并 JSON.parse）
                                → 窗口内 2 并发 worker 翻译 + 后台 auto-fill 补全到 90%
                                → emitProgress（300ms 节流，或 force 立即触发）→ buildProgress 全量 cue 克隆
                                → onProgress（setTranslatedCues + setStatus 新对象）→ cues memo 全量 sentenceCues
                                → TranscriptList（FlatList，data={cues}）
```

### 1.3 构建、运行与发布方式

- 本地运行：
  - `npm start` → `expo start`（当前 `dev` 工作树配置 Metro 端口 `8081`，绑定调试机中文名为 **小米15 Pro**，型号 `2410DPN6CC`，序列号 `b12d7be2`）。
  - 真机安装：`npm run android`（`expo run:android`）或 `npm run ios`（`expo run:ios`）。详见 `README.md` 与 `docs/local-debug.md`。
  - 只改 JS 时用 Metro 热更新；改原生代码或配置插件时需重新构建安装。项目根目录已有可复用 debug APK 时按 `AGENTS.md` 规则安装后 `device.sh reverse` + `reload`。
- 原生工程来源：
  - 本地 `android/` 目录**未被 Git 跟踪**，是旧 prebuild 产物（`android/app/build.gradle` 中 `versionCode` 仍是 `27`，与 `app.json` 的 `33` 不一致）；本地不存在 `ios/` 目录。因此**不能用本地 `android/` 的旧数值当作线上 Release 原生配置的最终依据**。
- CI 发布（`.github/workflows/build.yml`）：
  - 触发条件：push `v*` tag 或手动触发 workflow（普通 push `dev`/`main` 不触发构建）。`dev` 和 `main` 均可发版（见 `AGENTS.md`、`README.md`）。
  - Android：ubuntu runner 上执行 `npx expo prebuild --platform android --no-install` 重新生成原生工程，再 `./gradlew assembleRelease` 出 Release APK 并发布到 GitHub Release。
  - iOS：macOS runner 上 prebuild 后用 Xcode 构建并发布 Release。
- Debug 与 Release 差异：
  - Debug：JS 由 Metro 实时下发（未压缩）、`__DEV__ = true`、React 开发模式额外检查、WebView debugging 开启（本地调试手册涉及），运行效果不能代表线上性能上限，但**代码架构级问题在两边都在**。
  - Release：内嵌压缩 JS bundle + Hermes 字节码，`__DEV__ = false`。
  - 测试策略：项目 `npm test` 执行 `scripts/run-tests.mjs`（跑 `scripts/` 下所有 `test-*.mjs`）；类型检查与 lint 脚本均为 `tsc --noEmit`。

---

## 2. 全局共性卡顿原因排序（与播放页局部问题分开排查）

排序标准：影响范围（全 App / 多页面）× 触发频率 × 单次 CPU / 渲染 / 存储开销。以下均与“冷启动无关、任何时候都卡”的现象兼容（启动期一次性任务单独标注，不列为主因）。

### G1【高｜A 机制已证实；幅度 C 需实测】单一 Zustand `persist` 大 store 无差别全量序列化写盘 + `patchSettings` 必建新引用

- **每次 `setState` 都全量落盘，不管改的是不是持久化字段**
  - 代码依据：`src/core/store.ts` 的 `useAppStore` 使用 `persist` + `createJSONStorage(() => AsyncStorage)`，`name: 'kissmobile.app'`，`partialize` 持久化：`settings`（抹掉 `webdav.password`）、`subscriptions`、`subscriptionTombstones`、`subscriptionOrderUpdatedAt`、`favorites`、`sentenceFavorites`、`vocabulary`、`history`、`favoriteTombstones`、`sentenceTombstones`、`vocabularyTombstones`、`historyTombstones`、`youtubeAvatar` 等。
  - `node_modules/zustand/middleware` 中 `persistImpl` 包装后的 `api.setState`：先执行 `savedSetState(...args)`，随后**无条件调用 `setItem()`** → `options.partialize({ ...get() })` → `storage.setItem` → `JSON.stringify` 全量切片 → `AsyncStorage.setItem`。没有 `partialize` 前后 diff，也没有 debounce/throttle。
  - 因此连 `setHydrated`、`setSync`、`setYoutubeLoginStatus`、`setYoutubeAvatar` 这类**不在 `partialize` 里的状态更新**也会触发一次全量 store `JSON.stringify` 和 SQLite 写入。例如 `YoutubeLoginProbe` 探测成功时连续调用 `setYoutubeLoginStatus` 与 `setYoutubeAvatar`，会连续写两次完整大 JSON。
- **`patchSettings` 即使设置值没变也会广播新引用并写盘**
  - `src/core/store.ts` 的 `patchSettings`：`const next = normalizeSettings(deepMerge(state.settings, patch))`，然后 `return { settings: next, settingsStamps: stamps, ... }`（`stamps` 也是每次新建的对象）。
  - 即使传入值与当前完全一致、`changedSettingKeys` 返回空数组，`settings` 和 `settingsStamps` 引用依然全新 → 所有 `state.settings` 订阅者重渲染 + 全量持久化写盘。
  - `normalizeSettings`（`src/core/settingsNormalize.ts`）每次全量构造并校验几十个字段，重建语言数组、字幕模板，并通过 `normalizeOpenAiProfiles`（`src/core/translate/openaiProfiles.ts` 的 `cleanProfile` 为每项 `return { ... }`）和 `normalizeAutoFreeOrder` / `normalizeAutoPaidOrder` 生成全新数组引用。`changedSettingKeys`（`src/core/settingsSync.ts`）再对顶层 key 做递归 `equalValue` 深比较计算时间戳。
- **与超大字幕缓存争抢同一个原生串行队列**
  - Android AsyncStorage 原生模块（`node_modules/@react-native-async-storage/async-storage/android/.../AsyncStorageModule.java`）将读写删全部包在单一 `SerialExecutor` 上串行执行。主 store 的大 `setItem` 排在前面时，后面的字幕缓存 `getItem` / `multiGet` 必须排队等它写完。
  - `plugins/withAsyncStorageDbSize.js` 的注释提供了直接旁证：AsyncStorage Android 默认 SQLite 容量只有 6MB，项目曾因 feed 快照与字幕/译文缓存累积导致 `SQLITE_FULL` 写失败，故通过 Gradle 属性 `AsyncStorage_db_size_in_MB = 128` 把上限提升到 **128MB**。这说明单设备 AsyncStorage 中积累的 JSON 体量远超普通配置项级别。
- **为什么这会让“其他页面也整体偏卡但不好排序”**：在普通设置页点一个开关，或某处更新一次同步状态，背后都可能是一次数百 KB 级字符串的 `JSON.stringify` + 主 store 整包覆盖写 SQLite。在快机上单次可能只要几毫秒，用户只是觉得“按钮跟手度差点意思”；在存储较慢或缓存/生词/订阅数据较多的机器上，单次几十毫秒就会直接吃掉 2–5 帧。它不挑页面，但大小随用户数据量变化，因此难以精确排序——这与你描述的“其他页面整体偏卡但无法精确排序”高度吻合。

### G2【高｜A 机制已证实；幅度 C 需实测】后台路由不冻结（`freezeOnBlur` 默认 false）+ 宽订阅导致跨页面穿透重渲染

- **后台页面保持挂载**：`app/_layout.tsx` 的 `Stack` 与 `app/(tabs)/_layout.tsx` 的 `Tabs` 都未设置 `freezeOnBlur`。已核对 `expo-router` 使用的 `@react-navigation` native-stack 与 bottom-tabs 实现，默认 `freezeOnBlur` 为 `false`。这意味着：
  1. 访问过的 Tab 切走后仍挂载在 React 树里；
  2. `/player` 之上压入 `/settings/translation`、`/settings/playback`、`/vocabulary`、`/channel` 等路由时，**底层 `PlayerScreen` 不会卸载、不会 blur 暂停 session**（`app/player.tsx` 全文件没有任何 `useFocusEffect`、路由 `blur` 监听或 `beforeRemove` 监听；`appActive` 只监听系统 `AppState`，路由覆盖不改变系统 `AppState`）。
- **直接订阅整个 `state.settings` 对象引用的位置**（`git grep` 核实）：`app/player.tsx`、`app/(tabs)/learning.tsx`、`app/(tabs)/me.tsx`、`app/settings/appearance.tsx`、`app/settings/export.tsx`、`app/settings/language.tsx`、`app/settings/playback.tsx`、`app/settings/study-plan.tsx`、`app/settings/translation.tsx`、`app/settings/voice.tsx`、`app/settings/webdav.tsx`、`app/learning-stats.tsx`、`src/hooks/useTranslatedTitles.ts`。
  - 由于 G1 已证实 `patchSettings` 每次返回全新 `settings` 引用，以上**所有当前已挂载的页面**（包括后台页面）在任何一次 `patchSettings` 时都会一起重渲染。
- **标题翻译 hook 把无关设置变化放大成列表 `data` 变化**：`src/hooks/useTranslatedTitles.ts` 订阅整个 `settings`，effect/memo 依赖为 `[items, settings, translations]`。任何设置改动都会让它重跑并对 `items.map(...)` 生成新对象数组；调用方包括 Learning Tab（2 处）、`app/channel.tsx`、`app/favorites.tsx`、`app/history.tsx`、`src/hooks/useChannelFeed.ts`。结果是用户只是改了一个与标题翻译无关的设置（比如字号或常亮），频道页/收藏页/学习页的 FlatList `data` 引用就变了。
- **播放中的 `history` 更新穿透到后台 Tab**：播放页 `recordHistory` 由 `PlayerScreen` 内 `setInterval(persist, 15000)` 每 15 秒触发一次（外加暂停/切后台/卸载时触发），`recordHistory` 每次新建 `history` 数组引用（`HISTORY_LIMIT = 120`）。订阅 `history` 的后台页面包括 `app/(tabs)/index.tsx`、`app/(tabs)/learning.tsx`、`app/(tabs)/podcast.tsx`；其中 `podcast.tsx` 的 `episodes` memo 每次 `history` 变化都全量 `map` 出新 item 对象，进而让 `visibleEpisodes` / `continueItems` 引用更新，直接刷新 FlatList `data`。

### G3【中高｜A 机制已证实；幅度 C 需实测】全局按压组件 `AppPressable` 实例过重、嵌套使用 + 列表项未 memo

- **代码依据**（`src/ui/app-pressable.tsx`，`PlayerRuntime` 的 `Pressable` 以及弹层/列表里的 `Pressable` 底层都是它）：
  - 每个实例持有 2 个 `Animated.Value` ref、波纹节流 gate（`usePressRippleGate`）、本地 `layout` state（`onLayout` 里 `setLayout` 更新宽高，尺寸变化即触发该组件二次 render）；
  - 调用 `useAppTheme()`，而 `src/ui/theme.ts` 的 `useAppTheme` 内部固定执行 **3 个独立的 `useAppStore` selector 订阅**（`state.settings.theme`、`state.settings.themeAccent`、`state.settings.bgStyle`）+ `useColorScheme()`；
  - 挂多个触摸回调（`onTouchStart` / `onTouchMove` / `onTouchEnd` / `onTouchCancel` 等）参与 responder 协商；
  - 非 compact 反馈模式下，波纹定位先调用 `node.measureInWindow(...)` 跨原生桥异步测量（带超时/延迟兜底）再 `setRipple` 显示波纹；
  - 样式 `styles.clip` 带圆角与 `overflow: 'hidden'`。在 Android 上，圆角 + `overflow: hidden` 会增加裁剪层开销，并妨碍部分视图扁平化优化。
- **嵌套叠加**：
  - 播放页 `SheetRow` 外层是可点的 `Pressable`（`AppPressable`），行内右侧 `SwitchPill` 里又渲染底层 `Pressable`（也是 `AppPressable`）——一行开关就是 2 层完整 `AppPressable`，合计约 6 个 store selector 订阅与两组 `Animated.Value` / 布局 state。字幕行 `TranscriptList` 外层 `Pressable` 与内部可点词/收藏按钮同理。
  - 单击一下开关，事件要穿过外层行容器的 responder 协商与内层按钮的触摸回调，两者各自维护状态与动画。
- **列表卡片与虚拟列表配置**：
  - `src/ui/VideoCard.tsx`（约 306 行）**没有 `React.memo`**；封面使用 `expo-image` 并开启 `transition` 淡入，容器圆角 `overflow: 'hidden'`。列表父组件在 `renderItem` 中用内联箭头函数传 `onPress` / `onLongPress`（例如 `app/(tabs)/index.tsx` 的 `Reanimated.FlatList` 在 renderItem 中 `.map` 包 `VideoCard`），一旦父组件因 G2 的 `settings`/`history` 穿透而 render，所有可见 `VideoCard` 全部跟着重渲染。
  - 首页 `app/(tabs)/index.tsx` 用了 `Reanimated.FlatList` 且配了 `windowSize={7}`、`initialNumToRender={6}`、`maxToRenderPerBatch={8}`，滚动回调 `handleFeedScroll` 是 Reanimated worklet（UI 线程），这部分做得不差；相对偏弱的是 `app/(tabs)/podcast.tsx` 用普通 `FlatList` 且未显式限制 `windowSize` / `initialNumToRender` / `maxToRenderPerBatch`（默认 `windowSize` 为 21 屏窗口预算），快速滚动时批量挂载重卡片的开销更高。

### G4【中低 / 特定时机尖峰｜部分 C 需实测】透明页面叠全屏渐变与 fade 转场、底栏材质、延迟缓存清理尖峰

1. **全屏渐变背景 + 页面透明 + 统一 `fade` 转场（C，需 GPU 渲染条验证）**
   - `src/ui/root-background.tsx` 的 `RootBackgroundProvider` 常驻全屏 `LinearGradient` 层（含氛围光 `ambient` 动画层）；`app/_layout.tsx` 的 `Stack` 和 `app/(tabs)/_layout.tsx` 的 `Tabs` 背景都设 `transparent`，转场动画统一 `animation: 'fade'`。
   - 路由切换的约 180ms 内，前后两个页面的所有内容同时做透明度变化，再叠在底层全屏渐变上做 alpha 混合；从播放页跳设置页或打开弹层时叠加 GPU overdraw。这是静态推断，需要 Android GPU 呈现条或 Perfetto SurfaceFlinger / GPU 轨道确认，**权重低于 G1–G3**。
2. **底栏视觉材质（按平台区分，不夸大）**
   - iOS 支持液态玻璃的机型（`canUseLiquidGlassTabBar` 为 true）启用 `LiquidGlassTabBar`（`src/ui/liquid-tab-bar.tsx`）：含 `GlassContainer` / `GlassView` 原生材质、`AnimatedGlassView`、多层 `LinearGradient`（外高光 + 药丸霜化）以及 Reanimated 弹簧。动画本身在 UI 线程 shared value 上跑（不走 JS setState），但多层毛玻璃采样在常驻底栏上有持续 GPU 合成成本。
   - Android 不走 `GlassView`（`canUseLiquidGlassTabBar` 明确限定 `platform === 'ios'`），使用常规底栏 + 自定义 `TabBarButton`（带 Reanimated `pressScale` / `selectScale` 动画和波纹 gate）。因此 Android 底栏卡主要查 JS 线程被其他任务占用导致的帧调度延迟，而不是原生玻璃材质。
3. **缓存清理的全量读取 + 逐条 `JSON.parse`（A 机制已证实，但属于间歇尖峰而非常态主因）**
   - `src/core/storage.ts` 的 `pruneExpiredCaches` 以及 `removeKeysByPrefixes`：先 `AsyncStorage.getAllKeys()`，再对匹配前缀（`captions:v3` / `captions:v4` / `cues:v3` / `cues:v4` / `feed:` 等）的键调用 `AsyncStorage.multiGet(matches)` **一次性把所有字幕/译文/feed 缓存原文读进 JS 内存**，然后在 `src/core/cacheExpiry.ts` 的 `shouldPruneCacheEntry` 中对每条 `raw` **执行 `JSON.parse`** 只为读取 `at` 字段判断是否过期。
   - `RootLayout` 在启动 hydrate 后延迟执行一次 `pruneExpiredCaches`；另外“重新翻译字幕”等操作也会触发 `removeKeysByPrefix('cues:...')`。由于 combined 体积极大（结合 128MB SQLite 上限的背景），执行时会造成明显的内存尖峰、连续 `JSON.parse` 的 JS 线程长任务，并长时间占住 AsyncStorage `SerialExecutor` 队列。用户反馈“任何时候都卡”说明它不是唯一主因，但它可以解释**特定时刻（启动后几秒、点重新翻译、缓存清理时）突然卡死 1–2 秒**的尖峰体验。
4. **常驻 `YoutubeLoginProbe`（低权重、范围受限）**
   - `src/ui/youtube-login-probe.tsx` 挂在 `RootLayout`，但 `shouldProbeYoutubeLogin` 限定只在 `/me` 路由且状态 `unknown` 或超过 TTL（3h）时才挂载隐藏的 360×640 WebView 去请求 `LOGIN_PROBE_URL`（约 12s 超时）。不会在其他页面常驻拉网页，只在“我的”页触发隐藏 WebView 加载瞬间带来局部网络/CPU 竞争。

---

## 3. 视频播放页专项卡顿原因排序

### 3.0 播放页结构性总貌

- `app/player.tsx` 单文件约 6400 余行；`export default function PlayerScreen()` 从文件前部一直延伸到最后，承载：WebView 桥消息处理、播放/暂停/倍速/画质/音轨、横竖屏与全屏旋转动画、手势、进度条拖动预览与 seek 确认、字幕抓取与翻译会话生命周期、字幕断句（含 AI 断句方案）、当前句索引与滚动自动跟随/多级测量校正、生词高亮与点词查词、逐词高亮时钟、睡眠定时、精听/盲听、历史记录定时上报、收藏/句藏/生词 store 订阅，以及**主设置弹层与全部子弹层（倍速、画质、字幕、字号、字体、滚动、断句、精听等）的显隐与状态**。
- `PlayerScreen` 直接订阅 `state.settings`（整个对象），以及 `favorites`、`sentenceFavorites`、`vocabulary` 等 store 切片。任何一个收藏切换、`patchSettings`、进度上报、状态文本变更都进入同一个组件 render。
- 代码里能看到一些零散的局部性能护栏：`applyTimeBridgeMessage`（`src/core/playerBridge.ts`）对 `time` 消息做字段级 `changed` 判断、分段器有 `cueSegmentCache` LRU、`TranscriptList` 的 `FlatList` 设了 `windowSize={5}` / `initialNumToRender={12}` / `maxToRenderPerBatch={10}` / `getItemLayout`，并且 `extraData` 刻意不包含 `visibleCueRange`（注释说明此前曾因把 viewability 范围放进 `extraData` 导致 VirtualizedList viewability 缓存重置循环）。但这些局部护栏**被上层持续的全量引用新建和状态汇聚穿透了**，没有形成端到端的渲染隔离。
- 以下按对体感的综合影响排序，并在每一项下明确对应用户点名的子场景。

### P1【极高｜A 机制已证实】`PlayerScreen` 整页渲染入口过多，核心子组件均无 memo 隔离（影响：视频播放器初始化与渲染、播放页任何操作、播放页状态更新）

- **高频 state 更新源汇总**（都会触发 `PlayerScreen` render）：
  1. WebView 桥 `time` 消息每约 **900ms** 一次（`playerWebScript.ts` 中 `bridge.timer = setInterval(function(){ report(false); }, 900)`）。`handleMessage` 中：
     - `changed.current` → `setCurrent(next.current)`（并调 `sessionRef.current?.setAnchor(next.current)`）；
     - `changed.bufferedStart` / `changed.bufferedEnd` → `setBufferedStart` / `setBufferedEnd`（缓冲增长期间会变化）；
     - `changed.duration` → `setDuration`；
     - `applyVideoBuffering` → 内部有节流/相等判断但缓冲切换时会 setState；
     - `message.ready || message.playing` 时每次都会调用 `setReady(true)`、`setVideoLoading(false)`、`setVideoPosterVisible(false)`、`setTranslationOffline(false)` 与 `clearVideoLoadIssue()`。同值 `useState` 大多会 bail out，但 `clearVideoLoadIssue` 内部若 setState 对象或有额外副作用仍需注意，且前面 `setCurrent` 几乎每次都触发整页 render。
  2. **字幕进度回调 `setStatus` 每次必产生新对象**（详见 P3）：`makeCaptionStatus`（`src/core/captionStatus.ts`）直接 `return { code, text }`，`setStatus` 包装里 `setCaptionStatus(makeCaptionStatus(code, text))` 没有做同值复用 → **React `Object.is` 比较永远不等**，每次翻译进度回调都额外强制一次 `PlayerScreen` render。
  3. **横屏全屏下 `PlayerScreen` 顶层挂着 10Hz 逐词时钟**：
     - `app/player.tsx` 顶层调用 `const liveTime = useKaraokeClock({ enabled: immersive && settings.karaokeHighlight, ... })`（`immersive = fullscreenLayout`），`settings.karaokeHighlight` 默认是 `true`（`src/core/defaults.ts`）。
     - `src/ui/useKaraokeClock.ts` 在 `enabled` 时启动 `setInterval(..., 100)` 每 100ms `setLiveTime` state，算出的 `liveTime` 用于 `PlayerScreen` 顶层 `activeKaraokeStates` memo（给横屏当前句逐词高亮用）。
     - **讽刺点**：`useKaraokeClock` 文件注释本意是“把时钟隔离在渲染 token 的组件里，避免重渲染整个播放页”——`TranscriptList` 里的 `OriginalTokens` 确实把它放在行内局部使用（仅 active 行且满足 `hasWordTiming` 时），但 `PlayerScreen` 顶层又调用了一次！因此**横屏全屏开启逐词高亮（默认开）时，每 100ms 整个 `PlayerScreen` 重渲染一次（每秒 10 次）**，而且该 hook 的 effect 依赖含 `current`（桥每 ~900ms 更新一次），interval 每秒还会被清理重建一次。竖屏非全屏时 `enabled` 为 false，这路 10Hz 停止。
  4. 条件触发的定时 state：盲听/精听计时 `setPrecisionElapsed`（每秒，仅 `blindMode` 开启时）；睡眠定时 `usePlayerSleepTimer` 的 500ms interval（仅用户设置了睡眠截止时间 `sleepDeadlineAt != null` 时才启动，没设时不跑）。
- **每次 `PlayerScreen` render 连带做什么**：
  - 重新执行数百行 hooks、memo 判断、派生数据（如 `subtitleTextMetrics` 字体样式、词集合、activeCue 等）；
  - 重新生成 `<VideoStage>` JSX：其 props 共 40+ 个（`src/ui/VideoStage.tsx` 的 `VideoStageProps`），包含大量内联函数（如 `onGestureSeek`、回调 props）与对象字面量，且 `injectedJavaScript` prop 每次 render 都**直接内联调用 `playerBridgeScript(startAtRef.current, qualityPrefRef.current, settings.playerGestures !== false, webRecovery?.paused === true, webBridgeStartPreset)`**（未 `useMemo`）。`VideoStage` 本身未 `React.memo`，内部包含 `AnyWebView`（WebView）和 `PlayerGestureLayer`（手势层）、加载遮罩、`expo-image` 海报等，每次都重新执行函数组件体并 diff WebView props；
  - 重新生成 `<TranscriptList>` JSX（传 50+ 个 props，其中含大量内联函数、对象）和未 memo 的列表子树；
  - 若设置弹层打开，还把整棵 `sheetOverlay()` 弹层树（26 个 `SheetRow` 等）全部重新执行一遍 JSX 创建与 diff。
- **特别说明（避免误诊）**：虽然每次 render 都重新调 `playerBridgeScript(...)` 生成约 69KB 的新字符串，**但它不会导致 WebView 每次 render 重新加载页面**。已核对 `react-native-webview` 原生与 Fabric 代码：Fabric `Props.cpp` 对 `newSource` 和 `injectedJavaScript` 都是值比较（`newSource != oldProps->newSource`、`injectedJavaScript != oldProps->injectedJavaScript`，`RNCWebViewNewSourceStruct` 的 `operator==` 为 `= default` 按字段比较，`injectedJavaScript` 是 `std::string`），值没变时不会下发 native setter；Android `setInjectedJavaScript` 只赋 `view.injectedJS` 字段（页面加载完成时 `callInjectedJavaScript` 才执行），`loadSource` 遇到 `previousUrl == url` 直接 `return`。69KB 字符串拼接在桌面 Node 单次约 0.018ms，属于**应顺手 `useMemo` 消除的小开销**，不是 WebView 重载元凶。唯一例外是切换 `playerGestures` 时字符串内容真实改变，iOS `setInjectedJavaScript` 会调 `resetupScripts` 重建 `WKUserScript`（只在切换该开关瞬间发生一次）。

### P2【极高｜A + B 已完全证实】任意 `patchSettings` 都会引爆字幕会话销毁与重载（影响：更多设置里所有设置项点击、字号滑块、翻译引擎/模型设置页）

这是本次排查中**最确定、影响面最广、修复成本却极低**的根因。用 Node 直接执行项目的 `normalizeSettings` 已验证，不只是代码阅读推断。

**完整因果链（每一步均已核实）**：

1. **触发源（都调用 `patchSettings`）**：
   - 播放页“更多设置”弹层内：几乎所有开关（逐词高亮、生词高亮、播放手势、隐藏视频、隐藏标题、屏幕常亮、翻译显示等）与断句模式、字号滑块每一档（`FontSizeSlider` `onChange` → `PlayerScreen` 的 `setFontSizeForTarget` 直接 `patchSettings`）。
   - 从弹层跳进 `/settings/translation`（`app/settings/translation.tsx`）后：
     - 点击引擎卡片：`selectProvider(id)` 立即调用 `patchSettings({ provider: id })`；
     - 调整免费/付费自动顺序：`reorderFree` / `reorderPaid` 立即 `patchSettings({ autoFreeOrder })` / `autoPaidOrder`；
     - 输入 DeepSeek / SiliconFlow / OpenRouter 模型名：`Field` 的 `onChangeText={(value) => patchSettings({ deepseekModel: value })}` **每敲一个字符直接写全局 store**（`Field` 内是 `value={value}` 受控 `TextInput` 直连 props）；
     - 编辑 OpenAI 兼容配置的名称、Base URL、模型：`updateActiveProfile` 的 `Field` `onChangeText` 也是**每敲一个字符**调一次 `patchSettings({ openaiProfiles: profiles })`；
     - 切换思考模式、超时毫秒按钮、失败自动付费兜底开关等同样立即 `patchSettings`。
2. **`patchSettings` 必然产生新的 `openaiProfiles` 和 `autoFreeOrder` 引用**：
   - `patchSettings` 调 `normalizeSettings` → `normalizeOpenAiProfiles` 内 `source.map((item, index) => cleanProfile(item, index))`，`cleanProfile` 每次返回新字面量对象；`normalizeAutoFreeOrder` / `normalizeAutoPaidOrder` 同理返回新数组。
   - **Node 实测结果**（直接 require `src/core/defaults.ts` 与 `src/core/settingsNormalize.ts`）：
     - 模拟改字号 `normalizeSettings({ ...DEFAULT_SETTINGS, subtitle: { ...subtitle, fontSize: 21 } })`：`next.openaiProfiles === prev.openaiProfiles` 为 **`false`**，`next.openaiProfiles[0] === prev.openaiProfiles[0]` 为 **`false`**，`next.autoFreeOrder === prev.autoFreeOrder` 为 **`false`**；
     - 模拟改逐词高亮 `karaokeHighlight: false`：`next.openaiProfiles !== prev.openaiProfiles` 同样为 `true`。
3. **字幕加载 `useEffect` 的依赖数组把这些引用全部包含在内**：
   - `app/player.tsx` 中字幕加载 effect 的依赖数组除了 `videoId`、`initialAuthor`、`initialTitle`、`learningLang`、`captionReloadToken`，还包含 `settings.provider`、`settings.sourceLang`、`settings.targetLang`、`settings.autoFallbackDeepSeek`、`settings.deepseekModel`、`settings.siliconflowModel`、`settings.openrouterModel`、`settings.openaiProfiles`、`settings.openaiProfileId`、`settings.autoFreeOrder`、`settings.autoPaidOrder`、`settings.requestTimeoutMs`、`settings.deepseekThinking`。
   - React 用 `Object.is` 比较依赖项 → `openaiProfiles` 和 `autoFreeOrder` 每次引用都不同 → **上述任何一个 `patchSettings` 都 100% 让该字幕 effect 重新执行**。因此不仅改模型/引擎会重启，**在弹层里开关“屏幕常亮”、切“隐藏视频”、拖一下字号滑块也全部会重启字幕会话**。
   - 源码注释原文写着：“The player opens settings on top of itself. When the user changes the engine, model or target language and comes back, retranslate instead of leaving the old provider's subtitles on screen.” —— 设计意图是**“用户改完回来（导航回播放页）时”重翻一次**，实现却写成了响应 store 即时变化。由于 `/player` 被压在 Stack 下面时既不卸载也不冻结（G2），用户在设置页上每点一下、每敲一个字母，底层播放页就已经在“销毁旧会话 → 重读字幕 → 新建翻译会话”了。
4. **每次 effect 重跑的真实工作量**（`app/player.tsx` 的 `load()` / `translate()` 与 `session.ts`）：
   - cleanup 执行：`cancelled = true`、`clearWebCaptionRequest(...)`（reject pending 字幕请求）、`sessionRef.current?.stop()`。`stop()`（`src/core/translate/session.ts`）标记停止后会等待在飞批次结束（`Promise.race([waitForIdle(), wait(2000)])`）并 `flush()` 写一次缓存快照。
   - `load()` 同步先执行一串 setState：`setTranslatedCues(null)`（**清空译文，让界面先退回纯原文**）→ `setTranslationPending(false)` → `setProviderLabel('')` → `setStatus('loading', '正在读取字幕…')`（新 `captionStatus` 对象）→ 触发 `PlayerScreen` render，`cues` memo 因 `translatedCues` 变 null 立刻退回对 `sourceCues` 跑一次 `sentenceCues`。
   - 读原文缓存：`loadCachedCaptions` → `AsyncStorage.getItem`（排在前面各次 store/snapshot 写盘之后）→ 对整份原文 JSON 做 `JSON.parse` 得到全新 cue 对象数组 → `setTrackKey` + `setSourceCues(cached.cues)`（又一次新数组引用，`cues` memo 再全量跑一遍 `sentenceCues`）。若缓存未命中才走 `fetchCaptionCues` 网络抓取（见 P6）或 WebView 字幕回读兜底。
   - `translate()` 新建会话：再次调 `sessionRef.current?.stop()` → `createSubtitleSession(...)` → `session.start()` → `loadCache()`：
     - `loadCacheKeys()`（`src/core/translate/session.ts`）中的 `settings` 取自会话创建时的 `getSettings()` 快照。手动模式下键来自 `buildProviderChain(settings)`；**默认 `provider: 'auto'`**（`src/core/defaults.ts`）下基础键来自 `autoCacheProviders()`，Node 实测为 **9 个 provider**：`["auto","system","microsoft","google","google2","deepseek","siliconflow","openrouter","openai"]`，另外还**遍历 `settings.openaiProfiles` 为每个 profile 额外 push 一个以 `openaiProfileId: profile.id` 计算的 `'openai'` 缓存键**，最后经 `Set` 去重（因此 auto 模式候选键总数约为 `9 + (profile 套数 - 1)`）。缓存键后缀由 `src/core/translate/cacheKey.ts` 的 `providerCacheScope` 生成：`'auto'` scope 包含 `deepseekModel`、`siliconflowModel`、`openrouterModel`、当前激活 profile 的 `baseUrl`/`model`、`autoFreeOrder`、`autoPaidOrder`（以及开启时的 `deepseekThinking`）；`'openai'` scope 只含对应 profile 的 `baseUrl` 和 `model`（**不含 profile 的 `name`**）。
     - 随后 `Promise.all(loadCacheKeys().map(key => loadCachedEntry(key, ...)))` **一次性把所有候选键对应的完整译文快照从 AsyncStorage 读出来并逐个 `JSON.parse`**（即使最后只用其中一份）。桌面参考：单份 1500 句带译文快照 JSON 约 **341KB**（长视频/多字段更多），9 个键若都存在，一次会话启动就并发读入并解析数 MB 字符串。
     - 然后 `pickBestCueCache`（`src/core/translate/cacheSelection.ts`）对每个非空 entry 跑 `cueCacheMatches`（遍历全部 cue 比对 `start`/`end`/`text`）+ `cues.map` 抽译文 + `.filter(Boolean).length` 统计已译行数，只挑一份。
     - 挑中缓存后 `emitProgress(true)` → `buildProgress` 全量克隆 → `onProgress`（`setTranslatedCues` + `setStatus`）→ 全量分段 → 字幕列表 `data` 更新；若缓存覆盖率不足还会启动 `pump()` 发网络翻译请求（2 并发）并后台 `auto-fill`。
   - **用户视角的叠加体感**：在弹层里每拨一个开关 → 译文闪一下消失（变原文/骨架）→ 状态栏切到“正在读取字幕…”/“正在翻译当前字幕…” → 后台几 MB JSON 读写解析 + 多轮全量分段 + 多次整页 render。在 `/settings/translation` 输入模型名时更夸张：**键盘每敲一个字母，上面的 1485 行 `TranslationSettingsScreen` 整页重渲染一次，下面被压着的 `PlayerScreen` 也销毁并重建一次字幕会话、并发读解析多份全量译文 JSON**。输入框卡顿、掉字、点击开关半天没反应，是必然结果。

### P3【极高｜A + B 已证实算法量级；设备耗时 C 需实测】字幕翻译进度/自动补全的高频全量克隆、全量重分段与列表重建（影响：字幕加载、字幕切换/断句模式切换、播放中周期性卡顿、拖动 seek 后加载字幕）

- **后台一直在偷偷跑翻译（`auto-fill`）**：
  - `src/core/translate/config.ts`：`PROGRESS_THROTTLE_MS = 300`（注释明写“Progress callbacks carry the whole cue array; throttle React setState”）、`CACHE_WRITE_THROTTLE_MS = 3000`、`TRANSLATE_CONCURRENCY = 2`、`AUTO_COMPLETE_ENABLED = true`、`AUTO_COMPLETE_COVERAGE = 0.9`。
  - 意思是：即使当前屏幕上的句子已经翻译好了，只要全片译文覆盖率还没到 **90%**，`session.ts` 后台就会持续 `auto-fill` 把剩余部分翻到 90%。所以用户“明明没在拖动、也没点翻译，放着看视频也隔一会儿卡一下”，很可能就是后台补全批次回来触发了 UI 链路，而非视频本身卡。

- **每次 `emitProgress` 做的是什么**（`src/core/translate/session.ts`）：
  - `buildProgress()` 执行 `cues.map((cue, index) => ({ ...cue, translation: translations[index] ?? '' }))` —— 对**全片 N 条原始 cue**（30 分钟视频常见 1000–2000 条 ASR cue）新建 N 个对象，每次返回**全新数组 + 全部新元素引用**。
  - `emitProgress` 虽有 300ms 节流，但存在多处 `force = true` 绕过：`setPlaybackState` 中 `playback.seeking` / `foreground` / `ad` 发生变化时调 `emitProgress(true)`（**拖动进度条开始与结束时各强制立刻回调一次全量**）、批次状态翻转/异常分支也会 `force`。
- **`onProgress` 回调（`app/player.tsx` 的 `createSubtitleSession` 参数）**：
  - `setTranslatedCues(progress.cues)`：每次新数组；
  - `setStatus('translating', ...)` / `setStatus('loading', tr('正在补全全文字幕… {done}/{total}', ...))` / `setStatus('idle')`：如 P1 所述，`makeCaptionStatus` 每次新建 `{ code, text }`，**`status` 引用必变，强制整页 render**。同时 `setProviderLabel(...)`、`setTranslationPending(...)` 在同值时会 bail out，不是主要矛盾。
- **`cues` memo 每次全量跑断句器**：
  - `app/player.tsx` 中 `cues = useMemo(..., [sentenceMode, aiSegmentationPlan, sourceCues, translatedCues])`。`translatedCues` 每次 `emitProgress` 都是新引用，因此每次进度回调都进入 `sentenceCues`（`src/ui/subtitleStyle.ts`，`sentenceMode` 默认 `'smart'`，见 `src/core/defaults.ts`）或 `sentenceCuesWithAiPlan`，底层调用 `segmentSubtitleCues`（`src/ui/sentenceSegmentation.ts`）。
  - `segmentSubtitleCues` 不是纯跑缓存结果列表：虽然单句 NLP 分词结果被 `cueSegmentCache`（LRU Map）缓存（所以**不是每次都跑 `wink-nlp`**），但每次仍要对**全量 raw cue** 执行：
    1. 用多字段（含当前 `cue.translation` 等）拼接 cache key 字符串（每条字幕 key 都是一段较长的字符串拼接）；
    2. Map `get` 查找 + LRU 命中后 `delete` + `set` 触碰（`touchLru`）；
    3. `groupSentences` 分组 + `splitForSmart` / `limitWhole` 切分判断；
    4. `toDisplayCues` **为所有显示字幕创建全新对象数组**；
    5. 对带译文的条目逐条执行 `stripRepeatedTranslationLead` 等正则清洗。
  - **桌面 Node 参考实测【B】**（强调：桌面 V8 数值，仅用于证明算法工作量量级，手机 Hermes 耗时需按第 5 节实测）：
    - 输入 1500 条英文 raw cue（带译文），`segmentSubtitleCues(raw, 'smart')` 产生 **3000 条 display cue**（智能断句把长 ASR 句切成两半）；
    - 首次冷分段（无缓存）耗时约 **897 ms**；
    - **全部命中 `cueSegmentCache` 后，用新对象再跑一次仍需约 362.5 ms**。
  - 对照 `PROGRESS_THROTTLE_MS = 300`：**桌面 Node 全缓存命中单次分段参考耗时（约 362ms）就已经超过 300ms 的进度节流间隔**。在移动端 Hermes 上若耗时达数百毫秒，翻译或 auto-fill 期间就会出现“上一批进度还没分段渲染完，下一批已经排队”的持续 JS 线程拥塞。
- **切断句模式（`sentenceMode`）时的额外放大**：
  - 分段 cache key 包含分段模式相关字段，切换 `sentenceMode`（或 `'ai'` 模式切换、`aiSegmentationPlan` 异步加载完成后 `setAiSegmentationPlan`）会让原有分段缓存大面积不命中 → 冷分段重算（涉及 `wink-nlp` 的句子冷分词与模型首次初始化）→ 产生**分组数量与顺序完全不同的新 `cues`** → 直接撞上下面 P4 的 `keyExtractor` 含 `index` 雷区，整屏字幕行大批量 key 变化卸载重挂。
- **传到 `TranscriptList` 后的影响**：
  - `<FlatList data={cues} ...>`：`data` 是**全量 display 数组**（如 3000 条，不是只取当前窗口的数据切片）；`windowSize={5}`、`initialNumToRender={12}` 只是限制同时挂载的原生 cell 窗口（这点是有效的，离屏几千条不会全部创建原生 View）。
  - 但是 `TranscriptList` 未 `React.memo`，接收 50+ 个 props（`settings` 整个对象、`transcriptOriginalStyle` / `transcriptTranslationStyle` 每次 `subtitleTextMetrics` 或上层 render 可能新对象、`renderItem` / `keyExtractor` 在 `TranscriptList` 内部每次新建箭头函数、`contentContainerStyle` 内联对象等）。`cues` 每次全新数组引用 + `extraData` 字符串（含 `activeIndex`、字重、颜色、语言等）→ FlatList 当前挂载窗口内的所有 cell 全部重渲染。

### P4【极高｜A 机制已证实】`CueFade` 切换组件类型导致整行卸载重挂 + `keyExtractor` 含 `index` + 逐词碎 `Text` 与自动滚动校正（影响：字幕列表滚动、字幕高亮切换、seek 后字幕跳动卡顿）

- **1. `CueFade` 进出可见范围整棵子树重挂（最隐蔽的行级杀手）**
  - 代码依据：`src/ui/playerChrome.tsx` 的 `CueFade`：`if (!props.visible) return (<View style={{ opacity: 0.7 }}>{props.children}</View>); return <CueFadeAnimated {...props} />;`。
  - 根组件类型一个是宿主 `View`，一个是自定义函数组件 `CueFadeAnimated`（内部渲染 `Animated.View`）。在 React reconciliation 规则下，同一位置元素类型不同 → **直接销毁旧子树（unmount）并创建挂载新子树（mount）**，而不是更新 `opacity`！
  - `visible` 怎么算的（`src/ui/TranscriptList.tsx`）：`index >= visibleCueRange.first && index <= visibleCueRange.last`。`visibleCueRange` 是 **`PlayerScreen` 顶层 state**，由 `onTranscriptViewableItemsChanged` 在首尾可见 index 变化时 `setVisibleCueRange({ first, last })` 更新；`viewabilityConfig` 中 `itemVisiblePercentThreshold: 1`（**只要露出 1% 像素就算可见**）、`minimumViewTime: 80`。
  - 后果链：手指滑列表或程序定位滚动，只要有行边缘新露出 1% → `onViewableItemsChanged` 触发 → `setVisibleCueRange`（**又一次整页 `PlayerScreen` render**）→ 新进入范围的每一行 `CueFade` `visible` 从 false 变 true → **该行整棵子树卸载重挂**（几十个 `<Text>`、外层 `Pressable`/`AppPressable`、单词 `onPress` 闭包、`cueRowRefsRef` 的 ref 回调先以 `null` 解绑再重新绑定、`AppPressable` 挂载后再 `onLayout` → `setLayout` 二次 render）→ 行挂载高度若和 `cueHeightsRef` 缓存有出入又触发后续滚动位置重算。
  - **首次进入播放页同样中招**：`visibleCueRange` 初值为 `{ first: -1, last: -1 }` → 首次 render 所有行 `visible=false`（走普通 `View`）→ 80ms 后 viewability 首次回调写入真实范围 → **首屏 12 个初始行紧接着整棵重挂一次**（首屏播放页字幕区卡顿的重要来源）。
  - 附带小问题：`CueFadeAnimated` 的 `useEffect` 依赖数组含 `past`（`[active, opacity, past, paused, visible]`），但 effect 体内并未使用 `past`——每次 seek 大幅跳变导致大量可见行 `past` 布尔翻转时，会对这些行无意义地重启动画 effect。
- **2. `keyExtractor` 含 `index`**
  - `TranscriptList.tsx`：`keyExtractor={(cue, index) => `${cue.start}-${index}`}`。
  - 只要断句结果发生合并/拆分（翻译进度刚到、AI 断句方案 `aiSegmentationPlan` 异步返回并 `setAiSegmentationPlan`、切 `sentenceMode`、P2 重载把 `translatedCues` 清空又恢复），插入点之后所有元素的 `index` 都会偏移 → **它们的 React key 全部改变** → 本来只是某句译文内容变了，结果后面整屏行被当成“新行”卸载旧实例、挂载新实例，同时所有 memo 失效、ref 重绑、`measureInWindow` 基准抖动。
- **3. `OriginalTokens` 逐词/标点/空格拆成独立 `<Text>`，且 `useMemo` 被击穿**
  - `OriginalTokens`（`src/ui/TranscriptList.tsx`）用 `useMemo(() => cueWordTokens(cue), [cue])` 计算 token。`cueWordTokens`（`src/core/srs.ts`）若 `cue.tokens` 存在且拼接匹配则遍历构造 token 对象，否则 `tokenizeText` 分词。
  - 因为 `buildProgress()` 每次为**每一个 cue** 生成新对象 `{ ...cue, translation }`，所以**哪怕某句译文根本没变，`cue` 引用也变了，所有可见行 `OriginalTokens` 的 `useMemo([cue])` 在每次翻译进度回调时集体失效**，全部重新 token 化。
  - 渲染上每个单词、标点、空格各渲染一个独立 `<Text>`（一句 20 词的英文约 35–45 个原生 Text 节点；屏幕内若挂载 15–20 行，仅字幕正文就是数百上千个原生 Text 节点）；每次渲染对每个词执行 `normalizeWord` + `vocabularyKey`（`src/core/vocabulary.ts`，含字符串正则清洗）并创建 3–4 层嵌套 style 数组；当前高亮词样式还带 `borderRadius` 与 `overflow: 'hidden'`。
- **4. 自动跟随定位与多级校正状态机（`app/player.tsx`）**
  - `activeIndex` 变化触发 effect 排延迟定时器（首次常见 `[0, 120, 320]`ms，后续 `[80]`ms）→ `scrollTranscriptToActive` → `runCueScroll`（默认 `settings.subtitle.scrollMode` 为 `'top'`，见 `src/core/defaults.ts`）。
  - 执行链：`measureCueTopOffset`（串行调用 `row.measureInWindow` 与 `scroll.measureInWindow` 跨原生桥测量，带超时兜底）→ `scrollToOffset` → 160ms / 420ms 后 `verifyTranscriptTarget` 校验 → 位置不满足时**多次无动画 `scrollToOffset` 硬跳并重试（最多 4–6 次或按 `waits` 重试 3 次，间隔 150–240ms）**。
  - 每次硬跳改变滚动位置 → 触发 `itemVisiblePercentThreshold: 1` 的 `onViewableItemsChanged` → 若越过某行边缘就 `setVisibleCueRange`（整页 render）+ 触发 `CueFade` 行重挂 → 高度/位置测量又变 → 下一轮校正。**“字幕定位抽搐 + 列表越跟越卡”来自这套校正环路和上面的重挂载环路互相喂食**。校正机制本身的触发频率是否收敛，需真机打点确认（标 C）。

### P5【极高｜A 机制已证实】进度条拖动与松手 seek 的全链路叠加（影响：拖动视频进度条、拖动并加载字幕）

用户点名“拖动视频进度条并加载字幕时，卡顿尤其明显”。代码把这条链路拆成**拖动中**和**松手后**两段，两段都重，而且松手后是 5 件事同时爆发。

#### A. 拖动中（`onResponderMove`）

- 进度条实现（`app/player.tsx` 竖屏进度轨与横屏 `landProgressRail` 两处 JSX）：使用 RN View 原生 responder（`onStartShouldSetResponderCapture={() => true}`、`onMoveShouldSetResponderCapture={() => true}`、`onMoveShouldSetResponder={() => true}`、`onResponderTerminationRequest={() => false}`），不是 UI 线程手势。
- 每次 move 执行 `moveSeekDrag(pageX)` → `setSeekPreviewValue(value, duration)`（按 0.1 秒四舍五入后调 `setSeekPreview(next)`）。拖动中**不会每帧去 seek YouTube 播放器**（`seekTo` 只在松手 `commitPreviewSeek` 调用——这一点源码有明确设计意图，避免了网络反复 seek，是正确的），但 `setSeekPreview` 每次值变化直接放在 **`PlayerScreen` 顶层 state**：
  - `PlayerScreen` 每帧整页 render（`VideoStage`、`TranscriptList`、控制栏等全部跟着 render 一遍）；
  - 进度轨高度由 `seekGrow` 驱动，而 `seekGrow` 的 `Animated.timing` 在 `PlayerScreen` 中使用 **`useNativeDriver: false`**，动画目标是 `progressRail` / `landProgressRailHeight` 的 **`height` 布局属性**——**每一帧动画都在 JS 线程生成布局更新 → Yoga 重排 → Fabric 提交 UI 变更**。全项目仅 2 处 `useNativeDriver: false`，一处在这里，另一处在设置弹层的 `FontSizeSlider` 轨道高度；
  - 进度填充与缓冲预览用 `left` / `width` 布局样式（同样走 Yoga 布局而非 transform），每帧随 `seekPreview` 改宽度；
  - **横屏额外放大**：横屏进度轨 `onResponderMove` 里还调用 `keepControlsVisible()`（`src/ui/usePlayerControls.ts`）——它内部同时执行 `setControlsVisible(true)` 和 `setControlsActivity(value => value + 1)`。`controlsActivity` 每次**必加 1**，所以横屏哪怕手指停在原地微抖、0.1s 预览值没变（`setSeekPreview` 同值 bail out），`setControlsActivity` 也保证每次 touchmove 都触发一次 `PlayerScreen` 整页 render，并让 `usePlayerControls` 内以 `controlsActivity` 为依赖的自动隐藏 `setTimeout` 每次清理重建。
- 拖动时同时 WebView 的 900ms `time` 上报仍在回来（`handleMessage` 在 `seekPreview != null` 时部分进度 UI 显示预览值，但 `setCurrent` 等逻辑与 `bufferedEnd` 变化仍会继续触发 `PlayerScreen` render）。

#### B. 松手后（`commitPreviewSeek` → `seekTo`）的“五连击”

1. **预览状态收尾与确认定时器**：`commitPreviewSeek` 把 `pendingSeekRef.current = target`、启动 `SEEK_CONFIRM_TIMEOUT_MS`（900ms）兜底定时器并调 `seekTo(target)`。`seekTo` 先 `setCurrent(next)` 并 `injectJavaScript` 执行 `window.__kiss.seek(next)`。`handleMessage` 收到 `time` 消息且 `Math.abs(message.current - pending) <= 1` 才清 `pendingSeekRef` 并 `setSeekPreview(null)`（又是一次 render）；若 WebView 缓冲慢，确认前持续有预览态切换开销。
2. **视频 seek 与缓冲状态变化**：WebView 内 `seek` 调 YouTube `seekTo`，跳转新位置触发视频分片重新请求与解码缓冲 → WebView `report` 上报 `buffering` / `ready` / `playing` 变化 → `PlayerScreen` 多个 buffer/loading state 更新。
3. **强制全量字幕回调（绕过 300ms 节流）**：`seeking` state 翻转进入 `PlayerScreen` 的 effect 调 `session.setPlaybackState({ ..., seeking })`。`session.ts` 的 `setPlaybackState` 检测 `previous.seeking !== playback.seeking` 时调用 **`emitProgress(true)`** → 立即 `buildProgress()` 全量克隆 N 个 cue 对象并调 `onProgress` → `setTranslatedCues`（新数组）+ `setStatus`（新对象）→ `sentenceCues` **全量重分段**（桌面缓存命中参考已需 ~362ms）。开始 seek 一次、seek 确认结束再一次，一次拖动至少触发 **2 次强制全量分段**。
4. **跳出新字幕窗口触发重拉新窗口翻译 + 再来一次全量回调**：
   - `session.setAnchor(next.current)`（`ANCHOR_THROTTLE_MS = 1000` 节流）进入 `applyWindow`；若跳变超过 `SEEK_JUMP_SEC = 10`（秒）或当前位置越出已有窗口（窗口上限 `WINDOW_MAX_CUES = 40`、`WINDOW_AHEAD_SEC = 120`），则重建 `cueWindow`，触发 `emitProgress(false)`（**再一次全量 `buildProgress` + 全量重分段**）并 `pump()` 启动 2 个并发 worker 拉取新窗口译文；
   - 新译文批次回来后，又进入 P3 的 300ms 一轮的全量克隆 + 全量重分段 + `setStatus` 新对象 + `TranscriptList` 可见行重渲染；如果新批次译文到达改变了断句分组数，还叠加 P4 的 `keyExtractor` index 位移大重挂。
   - 同时 WebView 内 YouTube 网页自己在 seek 到新位置后也可能拉取 timedtext 和新的视频分片，在 WebView CPU 内抢占资源（但回传 RN 的 `caption-payload` 在无主动 `requestWebCaptions` 请求时会被 `handleMessage` 第一行 `if (!pending) return;` 直接忽略，**不会**额外触发 RN 解析——这点已排除误报）。
5. **`activeIndex` 跳变触发字幕滚动定位 + 多次测量/硬跳校正**：
   - 拖动 seek 导致当前播放位置落到全新句子，`activeIndex` 大幅跳变 → P4 的自动跟随 effect 触发 → `measureInWindow` 测量 + 多次无动画硬跳 `scrollToOffset` → `setVisibleCueRange` → `CueFade` 切换组件类型导致进入范围的可见行整棵重挂（几十个 `<Text>` 重建 + `AppPressable` `onLayout` 二次 render + `ref` 解绑重绑）。

**结论**：拖动进度条时卡，是因为“JS 线程逐帧渲染整页 + 非 native driver 布局动画”先占满了 JS 线程；松手那一下更卡，是因为“2 次以上强制全量 cue 克隆/分段、新窗口翻译回包分段、WebView seek 缓冲回调、滚动定位测量与多次硬跳、多行卸载重挂”在同一时间窗口内集中爆发。这完全对应你反馈的“拖动视频进度条并加载字幕时卡顿尤其明显”。

### P6【高｜A 机制已证实；网络与缓存体量 C 需确认】播放器初始化、字幕抓取多格式重复解析与缓存读放大的 I/O 风暴（影响：视频播放器初始化与渲染、字幕首次加载与重拉）

- **1. 播放器初始化链路的固有重负载 + 周期脚本开销**
  - WebView 加载 `https://m.youtube.com/watch?v=...`（`src/ui/playerRuntime.tsx` 的 `WATCH_UA` 移动 UA）本质是**在 App 里跑了一个完整的 YouTube 移动网页客户端**：网页 HTML/JS 框架、推荐流 DOM、播放器脚本、广告模块、DRM/解码器初始化。进入 `/player` 瞬间 WebView 创建与 YouTube 网页冷启动会占用大量 CPU、内存和网络连接（【C】这部分在 Android 中端机与 4K 高码率下更明显，需 Perfetto WebView/Chromium 轨道量化）。
  - 注入 `playerBridgeScript`（约 69KB 字符串）后：
    - `bridge.timer` 900ms `report(false)`；
    - `bridge.cssTimer = setInterval(injectCss, 3000)` 每 3 秒执行一次 `injectCss`：**已核对 `src/core/playerWebScript.ts` 的 `injectCss` 源码，它有幂等守卫**（`var old = document.getElementById('kiss-watch-css'); if (!old) { ... }` 只在样式标签不存在时创建一次 `style.textContent`；隐藏 `ytm-app` 前先判断 `app.style.getPropertyValue('display') !== 'none'` 才 `setProperty`），所以**不会每 3 秒重写 CSS 触发样式重算**。每 3 秒剩下的只是几次 DOM 查询和 `disableAutonav()` 检查，开销很小（已列入附录 A 排除项）。
    - 画质 `auto`（默认自动）模式下 `report` 或定时器内运行 `enforceAutoQuality()`（`src/core/playerWebScript.ts`），读取 `getPlaybackQuality` / `getAvailableQualityLevels` 并尝试升档（`setPlaybackQuality` / `setPlaybackQualityRange`），升档/降档切换时 WebView 重新拉流解码（已有 `src/core/playerAutoQuality.ts` 与 `test-player-auto-quality.mjs` 约束策略）。
- **2. `fetchCaptionCues` 最多并发拉 7 种格式并全部在 JS 线程解析（`src/core/youtube/innertube.ts`）**
  - 先构造 **7 个格式变体**：原始 `baseUrl`、`json3`（Android client 参数变体）、`json3`（标准）、`vtt`（Android）、`vtt`（标准）、`srv3`（Android）、`srv3`（标准）。
  - 先**串行**请求前 2 个变体（各 `timeoutMs: 4000`，最坏先等约 8s）；只有当 `captionIsComplete(result.cues, durationSeconds)` 返回 true 才提前停止。
  - `captionIsComplete` 判定条件：要求 `cues.length > 0`、`durationSeconds > 0`、`lastEnd >= durationSeconds * 0.92`（最后一句字幕时间须覆盖到视频总时长的 92%）且 `gapSeconds <= Math.max(8, durationSeconds * 0.12)`。**只要视频片尾超过 8% 是无字幕音乐/片尾画面，或者句间停顿总时长超阈值，即便字幕完全正常也会判为不完整**。
  - 判为不完整后，执行 `Promise.all(variants.slice(2).map(variant => fetchVariant(variant, { timeoutMs: 8000 }).then(...)))` 一次性并发请求剩下 **5 个变体**，并且**每一个成功返回的响应都会在 Promise 回调里立即调用 `parseCaptionText(response.text, track.languageCode)` 在 JS 线程同步完整解析**，最后才用 `captionQualityScore` 挑最高分的一份。
  - `parseCaptionText`（`src/core/youtube/parse.ts`）成本：若 JSON（`{` 开头）→ `JSON.parse` + `parseJson3`（`flattenCaptionEvents` + `groupCaptionSegments`）；若含 `<transcript` / `<timedtext` → `parseSrv3`（全文正则 `<p>` 循环 + 每段内 `<s>` 嵌套正则循环）；否则 `parseVtt`（整份字符串 `split('\n')`、每行正则匹配时间戳与序号前瞻扫描、每 cue `cleanTimedText` 清洗、内联 `<mm:ss.mmm>` 标签 `tagRe` 循环解析、最后 `groupCaptionSegments` 合并）。**同一份字幕内容在一次 `fetchCaptionCues` 中最多被完整解析 7 遍在 JS 线程串行/回调执行**。
  - 外层 `app/player.tsx` 的 `load()` 还有一层 `for (const track of tracks)`：第一轨（如人工字幕）若拉到的结果不满足 `fullEnough`（覆盖率 `>= 0.85`、`lastEnd` 比例 `>= 0.95`、2.5s 以上间隙累计 `gapSeconds <= 5`——**长视频里超过 5s 的句间停顿累计超过 5s 很常见，因此 `fullEnough` 门槛相当苛刻**），还会继续对下一轨（如 ASR 自动字幕）再跑一遍 `fetchCaptionCues`（**再来最多 7 次请求与解析**）。
  - 如果网络请求全部失败或抛错，fallback 到 WebView 内 `requestWebCaptions`：向 WebView 注入 `window.__kiss.captions(...)`，在 YouTube 页面上下文里抓字幕再 postMessage 回 RN，超时时间 **40 秒**；这段时间字幕区一直显示 loading / 骨架。好的一面是 `handleMessage` 对 `caption-payload` 有 `webCaptionRequestRef.current` 非空守卫，YouTube 自身正常播放请求的 timedtext 不会误触发 RN 重解析。
  - 注：`load()` 先查 `loadCachedCaptions`（`src/core/youtube/captionCache.ts`），**原文缓存命中时不会走 `fetchCaptionCues` 网络链**。所以多格式 7 连拉主要发生在**首次播放某视频、点“重新翻译字幕”清缓存后、或原文缓存读取失败时**；而 **P2 的重载在原文缓存命中时也会反复做 `JSON.parse` + `loadCache` 多键读解析 + 重分段 + 重建会话**。
- **3. 缓存读写放大（`session.ts` `saveSnapshot` / `flush`）**
  - `saveSnapshot` 构造全量 `payload = { cues: cues.map(c => ({ ...c, translation: translations[i] })), provider }`，然后对 `cacheKeyList(actualProvider)` 得到的多个目标 key（通常 2 个：如 auto 键 + 实际引擎键）**逐个调用 `saveCached(key, payload)`** → `saveJson` 内部**每个 key 各自执行一次完整的 `JSON.stringify({ at, value: payload })`** 并分别 `AsyncStorage.setItem`（没有用 `multiSet` 合并，也没有共享序列化结果）。
  - 结果：每次 flush（每 3s、窗口完成、暂停、`stop()` 等时机）做 **2 次全量对象数组拷贝 + 2 次全量 `JSON.stringify`**（单份桌面参考约 341KB，长视频更大）并往 AsyncStorage `SerialExecutor` 塞 2 条大字符串写任务。与 G1 的主 store 写盘、以及 P2 重载时的缓存读请求挤在同一条串行队列里互相排队。

### P7【高｜A 机制已证实】“更多设置”弹层打开链路与弹层内设置项点击的 UI/动画开销（影响：点击“更多设置”按钮卡、弹层内切换子面板卡、字号滑块卡）

把“设置项点击卡”拆成两部分：业务侧的大头是 **P2**（任何 `patchSettings` 重启字幕会话），UI/弹层侧自身也有以下独立开销：

- **1. 点击“更多设置”按钮（`openMainSettings`）后的首帧延迟与二次 render**
  - 头部省略号按钮（`PlayerScreen` 头部 JSX）`onPress={openMainSettings}`：`openMainSettings` 连续调用 `setRateSheet(false)`、`setSheetParent('main')`、`setSheetPanel('main')`、`setSheet(true)`。React 18/19 自动批处理会把它们合并成一次 `sheet=true` 的 render（这点没问题）。
  - 弹层动画由 `src/ui/motion.ts` 的 `useSheetTransition` 控制：`open` 变 true 后，effect 里先执行 `setMounted(true)` → **在已经 render 了一次的基础上再触发第二次整页 `PlayerScreen` render**（这一次才把弹层 DOM/React 树真正挂进原生视图，执行数百个 View/Text/Icon/AppPressable 的 measure 与 layout）。
  - 随后动画启动前还要**等 2 个 `requestAnimationFrame`** 才调用 `Animated.timing` 开始 translateY / opacity / scale（动画本身 `useNativeDriver: true` 在原生侧跑，这点好）。
  - **实际后果**：点击按钮 → 第 1 次整页 render → effect setMounted → 第 2 次整页 render（最大最卡的一次，挂载整个弹层并触发 26 个 `SheetRow` 各自 `onLayout`）→ 再等 2 帧 RAF（约 32ms，若这两帧里有长帧则等 100ms+）才开始滑入动画。在 `PlayerScreen` 本来就因桥时钟/字幕回调繁忙的情况下，“点了更多设置按钮，按钮按下反馈有，但弹层迟一下才弹出来、第一下动画掉帧”就是这条链路的直接表现。

- **2. 弹层内容一次性全量挂载 + 多层订阅/嵌套 Pressable**
  - 弹层 JSX 由 `PlayerScreen` 内的 `sheetOverlay()` 函数直接返回（每次 `PlayerScreen` render 都重跑），包含：`sheetMask`（`Animated.View` 背景 opacity + 全屏关闭 `Pressable`）→ `Animated.View`（`sheetCard`，挂 `onLayout={handleSheetLayout}`）→ `Animated.ScrollView`（style 带 `translateX: sheetPanelOffset` 和 `opacity: sheetPanelOpacity`）→ 主面板（竖屏 `!realFs` 分支一次性渲染 **7 个 `sheetGroup`、约 26 个 `SheetRow`**；横屏 `realFs` 分支约 10 个 `SheetRow`），没有任何 FlatList 或按需折叠，全部一次性 mount。
  - `src/ui/playerSheets.tsx` 中的 `SheetRow` 与 `SwitchPill`：
    - `SheetRow` 调用 `useAppTheme()`（3 个 store selector），渲染左侧 `Ionicons` 矢量图标（字体 glyph 绘制）+ 标题 `Text` + 可选副标题/右侧 `value` 文本 + `right` 节点；
    - 开关行右侧传 `<SwitchPill ... />`：`SwitchPill` 自己也调 `useAppTheme()`（再 3 个 store selector），内部又渲染底层 `Pressable`（即 `AppPressable`，又是 3 个 store selector + 2 个 `Animated.Value` + 波纹 + 本地 layout state）；
    - 而 `SheetRow` 外层整体本身又是一个可点的 `Pressable`（`AppPressable`）。
    - 所以一行普通开关从外层 `SheetRow` Pressable 到内层 `SwitchPill` Pressable，叠了多层 `overflow: 'hidden'` 圆角裁剪视图、多个 `useAppTheme`（合计可达约 9 个 store selector 订阅）和多组触摸回调。26 行同时挂载，瞬时新增数百个 React 组件实例与原生视图节点。
  - 弹层打开期间，`PlayerScreen` 每收到一次 900ms `time`、每来一次翻译 `onProgress`、每滑一下字号，都会**把底下视频舞台、字幕列表和上面这整棵 26 行弹层一起重新执行 render**（因为 `sheetOverlay()` 就是 `PlayerScreen` render 函数的一部分）。

- **3. 点击“更多设置”内各功能分类的卡顿来源对照**

  | 你点的那一类功能 | 直接触发链路 | 主因定位 |
  |---|---|---|
  | 普通开关（逐词高亮、生词高亮、屏幕常亮、播放手势、隐藏视频、隐藏标题、翻译显示等） | `patchSettings` → `openaiProfiles`/`autoFreeOrder` 引用变 → 字幕 effect 重启（译文闪没、重读缓存、`loadCache` 多键 JSON.parse、重分段）+ 全量 store `JSON.stringify` 写 SQLite + 弹层与整页 render | **P2 + G1**（业务层重启为主），叠加 P7 的弹层全量 render |
  | 字号面板 `FontSizeSlider` 拖动字号 | `src/ui/playerSheets.tsx` 的 `FontSizeSlider` 用 JS `PanResponder` 在 `onPanResponderMove` 里按整数档位回调 `onChange`；轨道高度动画同样 `useNativeDriver: false`；填充/滑块用 `width`/`left` 百分比布局属性。每跨一档 `PlayerScreen` 的 `setFontSizeForTarget` 就调一次 `patchSettings` → **每跨一档字号就触发一次 P2 完整字幕会话销毁与重载**！同时字号变化使当前所有可见字幕行高度变化 → Yoga 重排 + 行高测量缓存更新 + 可能触发 P4 滚动定位校正。拖 10 格字号 ≈ 10 次完整字幕会话重启 + 10 次全量写库 + 10 次全列表排版 | **P2（最凶）+ P5 同类 JS 手势/布局动画 + P4 高度重排校正** |
  | 切断句模式 / AI 断句、字幕滚动模式等 | `patchSettings` → P2 重载；若改 `sentenceMode` 还直接改 `cues` memo 的分段模式参数 → 全量 `segmentSubtitleCues`（缓存 key 变 → 冷分段）+ `keyExtractor` index 变化 → 字幕行大批卸载重挂 | **P2 + P3 + P4** |
  | 切“播放手势” `playerGestures` | 除 P2 外，传入 `playerBridgeScript` 的第 3 个参数改变 → 生成的 69KB 注入字符串内容真变 → Fabric 字符串值比较不通过 → native `setInjectedJavaScript` 执行 → **iOS 上调用 `setInjectedJavaScript` 会执行 `resetupScripts` 重建 WKUserScript** | P2 + 单次 iOS 脚本重建（仅该项） |
  | 切“隐藏视频” `hideVideo` | 除 P2 外，`VideoStage` 将 WebView 外层媒体容器切换为透明/隐藏（`opacity` 类处理），**WebView 和 YouTube 视频并没有暂停或释放，底层仍在继续解码播放与 900ms 上报** | P2 + WebView 仍在后台运行 |
  | 跳子弹层面板（`openSheetPanel`：滚动、字体、精听等） | `setSheetParent` + `setSheetPanel` → 整页 `PlayerScreen` render → 旧面板卸载、新面板全部行一次性挂载 → 动画加在整个 `Animated.ScrollView` 的 `translateX` / `opacity` 上（`Animated.ScrollView` 跨面板复用） | P7 自身渲染成本（不重启字幕，除非子面板项又调 `patchSettings`） |
  | “重新翻译字幕”（`retranslate`） | 清原文缓存（`clearCachedCaptions`）+ 两次 `removeKeysByPrefix('cues:v3...')` / `'cues:v4...'`（`getAllKeys` + `multiGet`/匹配 + `multiRemove`，在串行队列里排队）→ 触发字幕重新 `load()`（走 P6 的多格式最多 7 连拉与 JS 多次解析）+ 全片重新翻译（P3 持续分段与 auto-fill） | **G4 缓存清理尖峰 + P6 网络解析 + P3** |
  | 跳路由项（翻译引擎 `/settings/translation`、生词本 `/vocabulary`、频道 `/channel`、登录 YouTube `/youtube-account`） | `setSheet(false)` + `router.push(...)`：① 路由 `fade` 转场时底层 `PlayerScreen`（含视频 WebView 和字幕列表）与上层新页面同时透明叠加渲染；② 跳过去后底层 `/player` 不冻结、无 blur 处理——继续播放、继续 900ms `setCurrent` 整页 render、继续后台字幕 `auto-fill` 和 `onProgress` 重分段与 render（`session` 的 `foreground` 只看 `AppState` 的 `appActive`，路由被覆盖仍为 `true`）；③ 若进 `/settings/translation`，立即进入 **P2 最密集的逐键重启 + 逐字符重启风暴**，同时 `TranslationSettingsScreen` 自身订阅整个 `state.settings`（每次 `patchSettings` 整页 render 1485 行组件的全部 `SettingRow`/`Field`/引擎卡） | **G2（不冻结）+ P1（底层继续 render）+ P3（后台继续翻译）+ P2（设置交互重启字幕）** |

- **补充：`TranslationSettingsScreen` 自身的独立负担**（在 `/settings/translation` 页面内）：
  - 1 秒一次 `setInterval` 调用 `setGateTick` → `setGateTick` state 变化 → 整个 `TranslationSettingsScreen`（1485 行）每秒固定重渲染一次，并在 render 期间执行 `listProviderHealth([...8 个引擎])` 构造健康状态 Map（检查各引擎冷却时间戳）。
  - `SettingRow` / `Field` 等子组件未 `React.memo`（或 props 每次 render 新建对象），上层 render 全部子组件重跑；`Field` 输入框又是受控直连 store，每次输入在 JS 繁忙（P2 正在底层解析字幕缓存 JSON）时无法及时处理键盘事件，手感明显掉帧。

---

## 4. 先分开排查后的交叉判断：两者如何互相叠加 & 双端差异推断

### 4.1 全局共性卡顿与播放页局部卡顿是否互相叠加？

**明确结论：高度叠加，而且是双向放大，不是各卡各的。**

所有 RN 侧的 React render、Zustand `setState`、JSON 解析/序列化、字幕断句器全部跑在**同一条 JS 线程**上（无论 iOS 还是 Android）。

| 全局因素 | 在普通页面的表现 | 进入播放页后如何与专项问题叠加 |
|---|---|---|
| **G1：persist 全量写盘 + AsyncStorage 单 `SerialExecutor`** | 偶尔点击开关或后台状态更新时多一次几十到几百 ms 的存储排队 | ① 播放页 15s 一次 `recordHistory`、翻译每 3s 一次 `saveSnapshot`（双 key 各序列化一次）、暂停/`stop()` 再 flush，写盘频率远高于普通页；② 每次 `patchSettings` 在写盘前先被 P2 放大成“重启字幕会话再读多份缓存 JSON”，而**读缓存排在队列里前序写盘之后** → 写盘越慢，缓存读取越慢；③ 重启会话的 cleanup（`stop()`）又会触发一次 `flush()` 写盘，新会话 `loadCache` 又要读，形成“写 → 读 → 重启 → 又写 → 又读”的 IO 放大闭环。 |
| **G2：`freezeOnBlur: false` + 宽订阅 `settings`** | 后台 Tab 偶尔被 store 改动唤醒 render | ① 从播放页跳去 `/settings/translation` 时，6445 行级别的 `PlayerScreen`（仍在播放）与 1485 行级别的 `TranslationSettingsScreen` **同时订阅 `state.settings`**；在设置页敲一个字符，两个巨型组件在同一帧一起 render，且底层播放页额外跑 P2 字幕重启；② 后台首页/播客/学习页订阅 `settings` 和 `history`，播放中每 15s 的 `recordHistory` 和每次设置修改都在后台偷偷消耗 JS 帧预算。 |
| **G3：`AppPressable` 重实例 + 嵌套** | 列表里每个按钮多一点点 mount/layout/测量成本，单点不明显 | 播放页和弹层是 `AppPressable` 密度最高的场景：字幕行整屏多行 `AppPressable` 且被 P4 的 `CueFade` 切换频繁卸载重挂（每重挂一次就重新付一遍 `AppPressable` mount + `onLayout` setLayout 二次 render + 多 selector 订阅成本）；弹层 26 个 `SheetRow` × 嵌套开关在 P7 打开和 P1/P3 每次 render 时反复重跑。G3 的成本被 P4/P7 的“重挂/高频重渲染”成倍放大。 |
| **G4：透明页面 + fade 转场 + 全局渐变背景** | 切换页面 180ms 内的轻微 overdraw | ① 跳设置页时底层 `PlayerScreen` 正在疯狂 render（P1/P2），上层还要 fade 进入；② 打开“更多设置”弹层的首 2 帧 RAF 延迟若撞上路由 fade 或字幕批次回调，掉帧感知被放大。 |

**反向看播放页对全局的影响**：用户从播放页退回首页/播客页时，`PlayerScreen` 卸载 cleanup（`session.stop()` → 等 `waitForIdle` 或 2s 超时 → `flush()` 写全量译文快照、`recordHistory` 写全量 store、清各种 interval/timeout、WebView 销毁）会集中在退出瞬间产生一轮 IO 与 `JSON.stringify` 峰值，可能让“退出播放页回列表那一下”也感觉卡一下（标 C，需真机 trace 确认退出耗时分布）。

### 4.2 iOS 和 Android 是否都会卡？平台差异推断（C / D）

- **你的已知信息缺失【D】**：项目只能告诉我们双端都在支持（`AGENTS.md` 要求同时兼容 Android 与 iOS），无法知道你在哪些具体机型上观察到了卡。本地 `.kissly-local.md` 绑定的 `dev` 工作树调试机是 **小米15 Pro（型号 `2410DPN6CC`，Android）**；`AGENTS.md` 中还提到另一台设备 **红米K50**。iOS 测试机型、iOS 版本完全未知，需要你补充。
- **高置信推断：两端在代码层共有全部核心瓶颈，所以两端大概率都会卡（Release 也会），但卡的外在表现可能不同**。
  - **两端完全相同的 JS 侧根因**：P2（任意 `patchSettings` 重启字幕会话）、P3（`buildProgress` 全量克隆、`segmentSubtitleCues` 全量重分段、`setStatus` 新对象）、P4（`CueFade` 重挂、`keyExtractor` index 重挂、`OriginalTokens` 碎 Text）、P5（JS 进度条拖动 + `useNativeDriver: false` 布局动画 + 松手 5 连击）、P7（弹层顶层状态 + 26 行非虚拟化 + 2 帧 RAF 门控）、G1（全量 JSON 写盘）、G2（宽订阅穿透）。这些都在 JS 线程，跟系统平台无关。
  - **Android 更容易放大的部分**：
    1. WebView 与 RN 视图在同一 Android 窗口渲染管线中合成视频图层，Android System WebView 版本差异影响很大（`dumpsys webview update` 可查版本）；中低端机（如红米 K50 或更旧设备）在解码高分辨率视频同时 JS 线程又频繁阻塞时，画面帧率/音画同步更容易一起受影响；
    2. Debug 构建 WebView debugging / Chrome inspect 对 Android WebView 性能影响非常直接；
    3. AsyncStorage Android SQLite 的 `SerialExecutor` 队列排队（G1）在大缓存体下更明显；
    4. `overflow: 'hidden'` 圆角裁剪在 Android 视图扁平化中的负面影响比 iOS 更明显。
  - **iOS 可能的不同表现**：
    1. `WKWebView` 在独立进程中运行和解码网页视频。因此当 RN 侧 JS 线程被 `segmentSubtitleCues`（几百 ms）或 P2 多份 JSON.parse 卡住时，**iOS 上更可能表现为“视频画面和声音还在正常往前走，但字幕列表不动/跳一下、进度条拖不动、更多设置弹层半天弹不出来、设置页打字卡顿”**；而 Android 上更可能连带着觉得“整个播放页画面+控件一起卡”。
    2. iOS 的 `setInjectedJavaScript` 在字符串内容真实改变时（切 `playerGestures`）会 `resetupScripts` 重建脚本，单次成本略高于 Android 只赋值字段，但非常低频。
    3. iOS 支持液态玻璃机型常驻 `LiquidGlassTabBar`（`GlassView` 原生材质），其 GPU 合成成本只在底栏区域，是否构成瓶颈需 Instruments Core Animation 验证，不能静态断定它是全局主因。

---

## 5. 每个原因怎么验证 + 需要我补充的最小运行信息

### 5.1 我可以直接在你的电脑上做的进一步验证（不需要你补设备数据）

以下验证**只跑只读 Node 脚本，不改业务代码**，能把当前标注 C 的部分纯 JS 开销继续量化：

1. **模拟 Zustand `persist` 写盘次数与字节量统计**：用 Node mock `AsyncStorage`（记录每次 `setItem` 的 key、字节长度、调用间隔），直接 require 或加载 `src/core/store.ts`（或等价提取 `persist` 配置 + `createJSONStorage`）：
   - 调一次 `patchSettings({ karaokeHighlight: true })`（即使值没变）、调一次 `setHydrated(true)`、调一次 `recordHistory(...)`，精确打印每次触发的 `AsyncStorage.setItem` 次数和序列化字符串字节数。验证 G1 的“零变更也写全量库”。
2. **模拟 P2 字幕 effect 的依赖触发矩阵**：把 `app/player.tsx` 字幕 effect 的依赖项抽成等值数组，在 Node 中遍历常见 `patchSettings` 动作（改字号、开关常亮、开关手势、改主题色），验证每一项是否都改变依赖引用（预期全部 `true`，与已有的 `normalizeSettings` 实测一致）。
3. **模拟真实分批翻译进度下的分段与对象分配曲线**：不是只测“全量一次”，而是模拟 `session.ts` 从窗口翻译（首批 ~40 句）→ 窗口推进 → auto-fill 到 90% 的 **20–50 次 `buildProgress` + `sentenceCues` 连续调用**，统计：
   - 每次新建 cue 对象总数（如 50 次 × 1500 = 75,000 个 cue 对象分配）；
   - 每次 `segmentSubtitleCues` 产出 `displayCues` 的数量、`keyExtractor` 字符串变化导致 key 位移的行比例（量化 P4 `index` key 重挂范围）；
   - 累计 JS 纯计算耗时（标注 Node V8 参考值，并用 `global.gc` 暴露 GC 次数观察内存抖动）。
4. **Hermes 本地验证（可选，先检查环境）**：若项目 `node_modules/react-native/sdks/hermesc` 下存在可执行 `hermesc`（Windows 版 Hermes 编译器主要用于编译 bundle，不一定能直接执行脚本；如不可执行则明确记录环境不支持，不伪造 Hermes 数据）。

### 5.2 需要你补充的最小运行信息（按优先级分层，普通用户即可完成 P0）

你只提供了项目本身，要把“静态确定”与“真机主因占比”闭环，**最小只需要你补下面 P0 的 4 样东西（合计约 20 分钟，不需要 root，不需要写代码）**。P1 进阶信息是可选加分项。

#### P0 必补包（最小集）

**① 一段文字说明（直接回复我即可，5 分钟）**
- **具体测试机型与系统**：
  - Android：你是在哪台机器上觉得“整个 APP 一直卡”？是不是项目绑定的 **小米15 Pro**，还是 **红米K50**（型号、Android/MIUI 或 HyperOS 版本）？两台都卡还是某一台更卡？
  - iOS：有没有在 iPhone / iPad 上装过测试？如果有，设备型号与 iOS 版本，卡的程度和 Android 相比如何？（如果没有 iOS 设备，请直接写“iOS 未测”，我会把 iOS 结论保持为推断。）
- **安装包与运行来源**：
  - 是 GitHub Release 下载的正式 APK（版本 1.4.0 / `versionCode` 33），还是自己本机跑 `npx expo run:android` 装的 debug 包？debug 测试时有没有开 Chrome `chrome://inspect` 看 WebView？
  - 用的网络环境：手机直连 Wi-Fi 还是开了代理/VPN？拖动进度条时视频本身缓冲快不快（排除纯网络缓冲慢导致的假“卡”）？

**② 4 组“零代码开关对照实验”（只用手指点，观察并记录现象，10 分钟）**
每组只改一个变量，观察 30 秒，回复我“有改善 / 没变化 / 某现象出现”即可：

| 实验 | 具体操作 | 用来证实/排除的根因 | 判读标准 |
|---|---|---|---|
| **实验 A：字幕闪烁与状态重启观察**（验证 P2） | 播放一个有字幕的视频，打开“更多设置”，分别拨动“屏幕常亮”、“逐词高亮”开关各 3 次，**盯着字幕正文和字幕顶部/角落的状态提示看** | P2（任意 `patchSettings` 重启字幕会话）在真机的可见性 | 如果每次开关都能看到**译文短暂消失/闪回原文或骨架、或状态短暂显示“正在读取字幕…”/“正在翻译…”**，P2 的重启风暴直接在真机肉眼复现（静态代码已证路径必走，缓存快时闪烁可能极短，可用 60fps/慢动作录屏确认）。 |
| **实验 B：横屏逐词高亮 10Hz 时钟**（验证 P1 横屏时钟） | 全屏横屏播放。在“逐词高亮”开启时，上下滑动字幕列表 10 秒、拖动进度条 3 次；然后退出全屏进更多设置关闭“逐词高亮”，再全屏横屏重复同样操作 | P1 中 `PlayerScreen` 顶层 100ms `useKaraokeClock` | 若关闭“逐词高亮”后横屏字幕滑动/进度条拖动跟手度明显变顺，证明顶层 10Hz 整页 render 权重很高；若没变化，说明字幕分段/重挂或 WebView 占用占主导。 |
| **实验 C：冷翻译长视频 vs 全缓存热视频**（验证 P3 翻译/auto-fill 负载） | 找 A：一个**从没看过、字幕没翻译过缓存的 30 分钟以上英文视频**，播放并打开“更多设置”开关几个选项；找 B：一个**之前已经看完过（或翻译缓存覆盖率已达 90% 以上）的同类型视频**，同样操作对比 | P3（`onProgress` 全量分段 + auto-fill 后台翻译负载） | 若 A 明显比 B 卡、且 B 在更多设置里不点开关时比较平稳，P3 是播放中持续卡的主要来源之一；若 A、B 一样卡，则 P1（900ms 桥时钟整页 render）、P4、P7 权重更高。 |
| **实验 D：全新清缓存冷拉字幕 vs 二次进入**（验证 P6 网络多格式解析） | 对同一个长视频：第一次点“重新翻译字幕”（清缓存并重新拉字幕）时计时从点击到字幕出现/能跟手操作的秒数；随后杀掉 App 重进同一视频（此时原文缓存已在），观察字幕出现速度与进入后前 10 秒流畅度 | P6（7 格式串/并拉取 + 最多 7 次 JS 解析）vs P3/P2 | 若第一次明显卡很久且网络请求阶段长，P6 权重大；若两次进入同样在开始翻译后持续卡，P3 权重大。 |

**③ Android 帧耗时基础数据（adb 复制粘贴即可，10 分钟）**

> 前提：手机开 USB 调试并连电脑，在仓库目录执行（PowerShell 可用；把 `<序列号>` 换成 `adb devices` 查到的实际设备序列号，例如小米15 Pro 绑定的 `b12d7be2`）。包名已从 `app.json` 核实为 `com.kissly.app`。

先做环境确认：

```powershell
adb devices
adb -s <序列号> shell dumpsys webview update | Select-String -Pattern "version|Current"
adb -s <序列号> shell getprop ro.build.version.release
adb -s <序列号> shell getprop ro.product.model
```

然后测 3 个固定场景（每个场景前先 `reset`，操作完再导出结果）：

```powershell
# 场景 1：播放页竖屏静置看字幕 60 秒（不碰屏幕）
adb -s <序列号> shell dumpsys gfxinfo com.kissly.app reset
# —— 手动静置 60 秒 ——
adb -s <序列号> shell dumpsys gfxinfo com.kissly.app > gfx_scene1_idle.txt

# 场景 2：连续拖动进度条 10 次（每次大幅拖动跨章节再松手）
adb -s <序列号> shell dumpsys gfxinfo com.kissly.app reset
# —— 手动拖 10 次 ——
adb -s <序列号> shell dumpsys gfxinfo com.kissly.app > gfx_scene2_seek.txt

# 场景 3：打开“更多设置”，切换开关 10 次 + 在字号面板来回拖动滑块 10 秒
adb -s <序列号> shell dumpsys gfxinfo com.kissly.app reset
# —— 手动操作 ——
adb -s <序列号> shell dumpsys gfxinfo com.kissly.app > gfx_scene3_settings.txt
```

- 把这 3 个 `.txt` 文件给我（或直接贴末尾 `Profile data in ms` 上方的汇总统计：`Janky frames`、`50th/90th/95th/99th percentile`、`Number Slow UI thread`、`Number Slow bitmap uploads`、`Number Slow issue draw commands`）。
- 为了有对照基准，**请用同一个视频在 Release 包测一次场景 1/2/3**；如果有时间，再用 Debug 包测一遍（测 Debug 时确保 `chrome://inspect` 没有 attach 这台设备的 WebView）。
- 局限性说明：`gfxinfo` 反映的是 Android 视图帧绘制统计，能看卡顿帧比例与慢 UI 帧，但**它无法单独区分“JS 线程忙”“WebView 内部渲染慢”还是“GPU 合成慢”**。所以只做粗筛，精确定位需要下面的 Perfetto。

**④ 本地数据体量与使用配置（2 分钟，看 APP 页面/设置页就能答）**
- 当前“翻译设置”里：引擎选的是 `auto` 还是手动某个引擎（默认 `auto`）？生词/句藏/收藏/订阅频道大概各有多少条？（`HISTORY_LIMIT` 固定上限 120 条，`VOCABULARY_LIMIT` 2000 词、`SENTENCE_FAVORITE_LIMIT` 500 句，告诉我是空的还是快满了）。
- OpenAI 兼容配置（profiles）建了几套？（默认 1 套；每多一套都会多一个 `loadCache` 读取的候选缓存键）。
- 字幕设置是否改过非默认项：断句模式默认 `smart`（你是否改成了 `ai` 或整句 `whole`）、滚动模式默认 `top`、逐词高亮默认开、双语字幕默认显示原文+译文？是否经常开盲听/精听或睡眠定时？

#### P1 进阶包（可选，但能一锤定音定位线程）

如果你愿意多走一步，最有价值的是下面两项之一（二选一即可，首选 Perfetto）：

1. **Perfetto 系统级 Trace（20–30 秒录制，最有诊断价值）**
   - 推荐直接在电脑浏览器打开 `https://ui.perfetto.dev` → 左侧 `Record new trace`（或先用 `adb` 录）→ 连接手机 → 勾选 `CPU scheduling`、`CPU frequency`、`Android apps`（含 `webview` / Chromium 类别）→ 点击录制后，在手机上执行：“播放页静置 5 秒 → 连续拖进度条 3 次 → 打开更多设置切换 5 个开关（含拖一次字号）” → 停止并保存 `.perfetto-trace` 文件给我。
   - 我能从 trace 里直接看到：主线程（`main`）是否在跑 JS / 布局、JS 线程（Hermes 任务 / React Native 线程）长任务持续多久、`RenderThread` 是否耗时、WebView Chromium 线程（`CrRendererMain` 等）是否占满 CPU、SurfaceFlinger 合成是否阻塞。这样能精确给出 G/P 各项的**实测耗时占比**，而不是静态排序。
2. **React DevTools Profiler（Debug 包下看 React 渲染次数，10 秒录制）**
   - 在 Debug 包且 Metro 连接状态下用 React DevTools 的 Profiler 录制 10 秒（静置 3 秒 → 打开更多设置 → 切换 2 个开关）。
   - 导出 commit 火焰图或截图给我，可以直接验证“一次 `time` 上报 / 一次 `onProgress` 是否引起了 `PlayerScreen` + `TranscriptList` + `VideoStage` 的整树 commit，以及单次 commit 的 ms 数”。注意：React DevTools 开启 Profiler 本身在 Debug 下会增加渲染开销，所以只看相对结构和 commit 次数，不把绝对 ms 直接当 Release 性能。
3. **iOS 端（有 Mac + Xcode 才做）**
   - Xcode → `Product > Profile`（或 Instruments 直接选）→ `Time Profiler` + `Core Animation`：录制播放页静置 10s + 打开更多设置切 5 个开关 20s，导出 trace。重点看 JS 线程与主线程 CPU 占用、FPS/hitches 指标。没有 Mac 就先不做，不阻塞 Android 侧优化落地。

---

## 6. 低成本优化方案 vs 需要重构的方案

原则：**只改和卡顿根因直接相关的代码，不动未提及的业务逻辑，双端（Android / iOS）保持一致行为**。每一项写清“改动位置、改动思路、预估规模、风险与回归点”。**以下仅为方案建议，本轮未修改代码。**

### 6.1 低成本优化方案（局部补丁 / 小组件隔离，不需要架构重构）

按“性价比最高、最安全”排在前：

#### L1【P2 核心修复】字幕加载 effect 依赖精确化 + 路由 focus 门控（改动量：小，1–2 个文件）

- 目标：彻底消除“任意 `patchSettings` 都重启字幕会话”，并把“从设置页改完引擎回来重翻”恢复为源码注释原本的设计语义。
- 做法（建议同时做 a + b + c，互不冲突）：
  - a. **保持引用稳定（改 `src/core/settingsNormalize.ts` / `src/core/store.ts` 层）**：给 `normalizeSettings` 加可选的“前一个 settings 引用”参数（或只在 `store.ts` 的 `patchSettings` 中后处理）：将 `next.openaiProfiles`、`next.autoFreeOrder`、`next.autoPaidOrder` 与 `state.settings` 对应旧值做逐项浅字段比较，**值完全相等时复用旧数组与旧元素引用**（`Object.is` 相等则不改，不等才用新引用）。
    - 为什么放这里最安全：让 `normalizeOpenAiProfiles` 等纯函数仍返回全新干净对象（已有测试 `test-settings-normalize.mjs` 不破坏），只在 store 状态更新层做结构共享（structural sharing），其余订阅 `openaiProfiles` 的组件也能减少无效 render。
  - b. **字幕 effect 的依赖数组只放“真实值”而非每次重建的对象/数组引用**（改 `app/player.tsx` 的字幕 effect 依赖处）：
    - `settings.openaiProfiles` → 按 `providerCacheScope` 的真实语义派生一个稳定字符串 scope，只拼接各 profile 的 `${id}:${baseUrl}:${model}`（`profile.name` 改动或数组引用变化但内容没变时都不变）。进一步地，只在 `provider === 'openai' || provider === 'auto'` 时计算该字符串（手动选 DeepSeek 等非 OpenAI 引擎时，编辑 OpenAI profile 根本不影响翻译，不必重启）。
    - `settings.autoFreeOrder` / `settings.autoPaidOrder` → 依赖用 `settings.autoFreeOrder.join(',')` 和 `settings.autoPaidOrder.join(',')`（数组内容没变字符串就不变）。
  - c. **加路由 focus 门控（改 `app/player.tsx`）**：用 `expo-router` 的 `useFocusEffect`（或 `useIsFocused()` 监听 focus 状态）——当 `/player` 不是当前最上层路由（例如用户正在 `/settings/translation`）时，字幕 effect 里检测到“翻译配置键变化”只记录 `pendingRetranslateRef.current = true` 而**不执行 `load()`**；等回到 `/player` 获得 focus 且 `pendingRetranslateRef.current` 为 true 时，再清标记并触发一次重翻。
- 风险与注意点：
  - **必须避免首次进入播放页重复 `load()` 两次**：`useFocusEffect` 初次 focus 回调与挂载 effect 会挨着执行，门控逻辑要区分“首次挂载”和“从设置页返回”（例如用 `hasMountedRef` 跳过首次 focus 触发的重翻），并写验证用例。
  - 缓存键依赖范围已核实（`src/core/translate/cacheKey.ts` 的 `providerCacheScope` 与 `src/core/translate/session.ts` 的 `loadCacheKeys`）：`session` 在 `createSubtitleSession` 内通过 `getSettings()` 抓取当时配置快照来计算缓存键，因此只要把“重翻触发时机”放对（值真正变化且页面回到 focus），新会话自然读到最新 `settings` 与正确缓存键，不需要为旧引用做兼容补丁。
- 回归测试：复用现有 `scripts/test-settings-normalize.mjs`、`scripts/test-translation-cache-key.mjs`、`scripts/test-cache-keys.mjs`；手工验证：播放中打开翻译设置连点 5 个引擎（或改模型），在设置页停留时**字幕状态不闪、译文不清空**，点返回回到播放页后**只重翻一次并切到新引擎译文**。

#### L2【P2 输入链】翻译设置页 `Field` 改本地草稿，失焦/防抖后再写 store（改动量：小，1 个文件）

- 位置：`app/settings/translation.tsx` 的 `Field` 组件与 `updateActiveProfile` / 模型字段调用处。
- 做法：`Field` 内部维护 `draft` state（`useEffect` 在 `value` 外部变化且输入框未聚焦时同步），`TextInput` 绑定 `draft` 保证打字跟手；`onChangeText` 更新本地 `draft` 并按需防抖（如 400ms）或在 `onBlur` 时调用外部 `onChangeText`。若担心用户在设置页改完直接点系统返回手势导致最后一次未提交，则在页面卸载 / 路由 blur 时也 flush 一次草稿。
- 风险：低。注意处理外部 store 更新（例如切换 profile）时草稿被旧值覆盖的同步时机，以及 `secureTextEntry`（API Key 输入框）现有逻辑若直接写 store 可保持 API Key 原逻辑不动（API Key 存 SecureStore，不在字幕 effect 依赖里）。
- 双端兼容：RN `TextInput` 的 `onBlur` 在 Android/iOS 行为一致；若用户在键盘未收起时直接点其他按钮，需要确保点击其他 `SettingRow` 前草稿已提交（用 debounce 双保险即可，避免只靠 `onBlur`）。

#### L3【P3 / P1 直接降 render】`setStatus` 同值复用 + `OriginalTokens` 的 `cue` memo 不再被无关更新击穿（改动量：极小～小）

- a. `setStatus`（`app/player.tsx`）改成函数式更新并同值返回旧引用：
  - `setCaptionStatus(prev => (prev.code === code && prev.text === text ? prev : makeCaptionStatus(code, text)))`。
  - 效果：进度回调里当 `code` 和 `text` 都没变时，`captionStatus` 不再触发 render（React 同值 bail out）。**一行改动，零业务语义变化**。
- b. `session.ts` 的 `buildProgress()` **复用译文未变 cue 的对象引用**（改 `src/core/translate/session.ts` 一处）：
  - 在 session 内部保存一份 `lastEmittedCues: Cue[]`；每次 `buildProgress` 时，若 `translations[index]` 与 `lastEmittedTranslations[index]` 相同且原 `cue` 引用未变，则直接复用 `lastEmittedCues[index]`，只有 `translation` 真正变化的那几十个 cue 才创建新对象 `{ ...cue, translation }`。
  - 效果：`translatedCues` 数组本身仍是新引用（React state 需要它来触发一次渲染），但**数组里 95% 以上未变化的 `cue` 元素引用保持不变**！下游 `OriginalTokens` 的 `useMemo(() => cueWordTokens(cue), [cue])` 立刻恢复有效（只要行组件后续加了 memo，未变行连 render 都跳过）。
  - 风险：低。前提是所有消费者只读 `Cue` 不原地 mutate——项目里 `cue` 都是纯数据映射消费（`toDisplayCues` 也是生成新对象），符合不可变约定。需跑 `scripts/test-session-stop-cache.mjs`、`scripts/test-b5-cache-memory.mjs` 等相关测试确认。

#### L4【P4 核心修复】`CueFade` 永远渲染同一种组件类型 + `keyExtractor` 去位置 `index`（改动量：小）

- a. `src/ui/playerChrome.tsx` 的 `CueFade`：去掉 `if (!props.visible) return <View ...>` 分支，**统一返回 `CueFadeAnimated`**；`visible` 为 false 时把目标透明度直接设为 `0.7`（或 `duration: 0` 立即设置，不做过渡），为 true 时按原动画时长过渡到目标 `opacity`；同时把 `past` 从未使用它的 `useEffect` 依赖数组中删掉。
  - 效果：进出行不再卸载重挂，只更新 `Animated.View` 的原生透明度（native driver），把每次进出可见区的整行重建成本降为一次原生 opacity 属性更新。
  - 风险：极低。需确认 `CueFadeAnimated` 内部对 `opacity` 初值/动画的处理在首次 mount 时不会从 1 闪到 0.7（设初始 `useRef(new Animated.Value(props.visible ? targetOpacity : 0.7))` 即可首帧就正确）。
- b. `TranscriptList.tsx` 的 `keyExtractor`：把 `` `${cue.start}-${index}` `` 改为**与当前列表位置无关的稳定 key**。
  - 保守方案：在 `toDisplayCues`（`src/ui/sentenceSegmentation.ts`）生成 display cue 时附带一个基于其**首条原始 cue 稳定标识 + 组内分段序号**的字段（例如 `segmentKey = `${firstRawCue.start}-${segmentIndexWithinRaw}``，或用首词文本前缀哈希避免同 start 冲突）。若不想改 `Cue` 类型，可在 `TranscriptList` 外/ `cues` memo 后预处理一层稳定 key，或 key 用 `${cue.start}-${hashShort(cue.text)}`。
  - 注意点：改 key 后必须跑 `scripts/test-sentence-segmentation.mjs` 并人工测试“一句拆两句/两句合一句”边界，**防止不同显示行算出相同 key**（FlatList 遇到重复 key 会报警并渲染异常）。若 key 冲突风险没验证透，可以先只做 L4a（`CueFade` 统一组件类型），把 b 放到下一批测透再上。

#### L5【G1 核心修复】持久化写盘“内容没变就跳过” + 短防抖；字幕快照单次序列化 + `multiSet`（改动量：小～中）

- a. 主 store 写盘去重与防抖（`src/core/store.ts` 的 `persist` storage 配置处）：
  - `createJSONStorage(() => AsyncStorage)` 内部已经会把 partialized 对象 `JSON.stringify` 成字符串再调底层 `storage.setItem(name, value)`。
  - 因此只需把 `createJSONStorage` 的参数从 `AsyncStorage` 换成一个**轻量包装对象**（实现 `getItem` / `setItem` / `removeItem`）：
    - `setItem(name, value)` 中：若 `value === lastWrittenJson` 直接 `return Promise.resolve()` **跳过完全重复的写库**；否则做 300ms 左右的 trailing debounce（新值来了重置 timer），在 timer 触发或 `AppState` 切后台（`'background'` / `'inactive'`）时立即 flush 写入 `AsyncStorage.setItem` 并更新 `lastWrittenJson`。
  - 这样上层 `persistImpl` 哪怕每次都调 `setItem`，真正落到 SQLite 的写次数也会被大幅收敛，而且 JSON 内容完全没有变时一次磁盘写都不发生。无需拆分 store 结构。
  - 风险：中低。关键是处理“App 被系统强杀前最后一次防抖写入未落盘”的窗口——300ms 窗口内强杀最多丢 300ms 内的设置变更（例如刚拖完字号立即划掉后台），通过在 `AppState` 进后台时同步 flush 可以把常规风险降到极低；`removeItem` 与 `getItem` 时若有 pending 写入需先 flush 保证一致性。
- b. 字幕快照批量写（`src/core/translate/session.ts` 的 `saveSnapshot` 与 `saveCached` / `src/core/youtube/captionCache.ts` 或 `src/core/storage.ts` 的 `saveJson`）：
  - 新增内部辅助 `saveJsonMany(entries: Array<[string, unknown]>)`：每个 value 只 `JSON.stringify` **一次**，收集成 `AsyncStorage.multiSet(pairs)` 一次提交；`session.ts` 的 `saveSnapshot` 把多个目标缓存键合并为一次 `saveJsonMany`。
  - 风险：低。`multiSet` 在 AsyncStorage Android 原生也是同一个 `SerialExecutor` 里执行，但减少了桥通信次数与重复 `JSON.stringify` 的 JS 时间，且结果一致。
- c. `pruneExpiredCaches` / `removeKeysByPrefixes` 减压（`src/core/storage.ts`）：避免一次 `multiGet` 把全部字幕缓存原文拉进内存；改为分批（如每次 20 个 key）读取、每批之间 `await` 让出微任务/宏任务，且过期判断尽量用轻量正则提取 `"at":<数字>`（或把过期时间索引存进独立小 key）代替整份 `JSON.parse`。
  - 风险：中低（正则提取 `at` 需保证 `at` 在序列化对象顶层——当前 `saveJson` 固定写 `{ at, value }`，`at` 就在顶层，可用锚定前缀正则安全提取并带 `JSON.parse` 兜底）。

#### L6【P5 进度条拖动低成本版】把 `seekPreview` 下沉到独立小组件 + 消除 `height`/`width` 逐帧布局动画（改动量：中，局部 1–3 个文件）

- 不需要立刻换 `react-native-gesture-handler` 手势库（保留现有 `beginSeekDrag` / `moveSeekDrag` / `commitPreviewSeek` 手势与边界判断函数不变，避免改变拖动手感逻辑）。
- 做法：
  - 抽一个 `<SeekBar>` / `<SeekRail>` 的 `React.memo` 组件（竖屏与横屏各包一层或共用内部小组件），把 `seekPreview`、`progressWidth`、`seekGrow` 都放在这个小组件内部 state/Animated 里；`PlayerScreen` 只在**开始拖动**（通知 `setSeeking` / 暂停字幕自动滚动）和**松手提交**（回调 `onCommitSeek(target)`）时收到通知。
  - 拖动全程 `PlayerScreen`、`VideoStage`、`TranscriptList`、弹层**完全不重渲染**！
  - 视觉动画改 transform：轨道加粗改为 `transform: [{ scaleY }]`（`useNativeDriver: true`），进度填充改为 `transform: [{ scaleX }]`（固定满宽轨道 + 变换原点左对齐，`useNativeDriver: true` 或随 RN Animated 在 JS 线程但零 Yoga 布局），去掉 `useNativeDriver: false` 的 `height` 动画；进度缓冲填充条用 `scaleX` 或保留低频 `width`（缓冲只在 `bufferedEnd` 变化时变，不在拖动手势里高频变）。
  - 横屏 `onResponderMove` 里不要每帧 `keepControlsVisible()`：改为 `beginSeekDrag` 时调用一次 `keepControlsVisible()` 并在拖动持续期间用 ref 记录最后活动时间、由原有 timer 延迟隐藏（或 `keepControlsVisible` 内加最小节流如 500ms 且拖动中不递增 `controlsActivity`），消除 `setControlsActivity(v => v + 1)` 的每帧必渲染。
- 风险：中。涉及竖/横两套进度条 JSX 的样式还原（进度圆点位置、预览时间气泡偏移、相对拖动 `relative` 模式的手势起点映射）。需双端测试竖屏、横屏、`relative` 拖动模式、广告中禁止拖动、拖完 900ms 确认超时逻辑（现有测试 `scripts/test-player-buffer.mjs`、`scripts/test-player-time-throttle.mjs` 可辅助）。

#### L7【P1 横屏时钟】把顶层 `useKaraokeClock` 从 `PlayerScreen` 移进只渲染横屏逐词高亮的小组件（改动量：小～中）

- 位置：`app/player.tsx` 中 `liveTime` / `activeCueTokens` / `activeKaraokeStates` 的计算与消费处。
- 做法：找到 `activeKaraokeStates` 最终传给的渲染目标（横屏当前句字幕行/字幕覆盖层），把 `useKaraokeClock` 调用和 `activeKaraokeStates` 计算原样搬进一个独立的 `React.memo` 小组件（例如 `<ImmersiveKaraokeText>`，props 只传 `activeCue`、`playing`、`current` 报告引用或 `progressRef`、`rateRef`、`lastReportAtRef`、`settings` 相关样式）。
- 效果：`PlayerScreen` 不再持有 100ms 变化的 `liveTime` state，横屏逐词高亮照样 10Hz 更新，但**只有那一行字幕组件在重渲染**，与 `useKaraokeClock` 文件注释的原始设计完全一致。
- 风险：低～中。主要确认传给子组件的 props 在 `PlayerScreen` render 时保持稳定，以及 `liveTime` 只在 `activeCueTokens` 有 word timing 时才算状态（现状已有 `hasWordTiming` 判断，保留）。

#### L8【P7 弹层 & G2/G3】memo 生效前置条件（稳定 props）+ 宽订阅收窄（改动量：小～中，多文件局部）

- 先稳定 props 再加 `React.memo`（**只裸加 `React.memo` 但父组件每次传新内联箭头函数和新对象，完全不会生效**，这一点必须强调）：
  - `VideoStage`（`src/ui/VideoStage.tsx`）与 `PlayerScreen` 传给它的回调：`handleMessage` 用 `useCallback`（或通过 ref 间接调用最新实现保持稳定引用），`onLoadStart` / `onLoadEnd` / `onError` / `togglePlay` / `handleFullscreen` / `openQualitySheet` 等用 `useCallback` 固定；`stageRect` / `screenSize` / `windowSize` 用 `useMemo`；`injectedJavaScript` 用 `useMemo` 按实际 5 个参数固化；然后再给 `VideoStage` 包 `React.memo`。
    - 注意：`VideoStage` 有 `controlsVisible`、`videoLoading`、`posterVisible` 等 props，这些变化时它仍该 render（保持功能正确）；隔离后 `current` 变化若只影响字幕/进度而不影响 `VideoStage` 的 props，视频舞台就不会跟着每秒 render。
  - `SheetRow` 和 `SwitchPill`（`src/ui/playerSheets.tsx`）包 `React.memo`，并把弹层 JSX 中每次 render 内联新建的 `right={<SwitchPill .../>}`、图标字符串、`onPress` 处理收敛为稳定 props（或在 `SheetHost` 子组件内用 `useCallback`）；更进一步，把 `sheetOverlay()` 抽成独立的 `<PlayerSettingsSheet>` 组件（放 `src/ui/` 下），把 `sheet` 开关、`sheetPanel`、`rateSheet` 等弹层 UI state 收在它自己内部，用 `ref`（`openSheet()` / `closeSheet()`）或少量 props 对外暴露开关能力。这样即使底层字幕/播放进度还在变，**弹层也不会跟着每 900ms 重渲染整棵 26 行**。
  - 减少 `SwitchPill` 与 `SheetRow` 的嵌套 `AppPressable`：开关类行的整行点击与右侧开关点击若功能相同（都是 toggle 同一个设置），保留整行可点 + 右侧用一个轻量纯 `View`/`Switch` 视觉组件（去掉内层嵌套的 `AppPressable` 波纹与 store 订阅），点击热区反而更大、层级更简单。若右侧开关有独立交互（如长按/不同动作）则保留独立热区——实施前需确认 `SwitchPill` 的业务意图（标为待确认小项）。
- 宽订阅收窄（G2）：
  - 把订阅整个 `state.settings` 的后台页面（`learning.tsx`、`me.tsx`、各 `settings/*.tsx` 等）改为只订阅各自用到的具体字段或 `useShallow` 选择所需切片。
  - `src/hooks/useTranslatedTitles.ts`：把对 `state.settings` 的整体依赖改成只依赖它真正读取的几个字段（如源语言、目标语言、标题翻译开关等具体字段——实施时读取该文件确认实际用到哪几个字段），effect 依赖数组只放这些标量。
  - `app/(tabs)/podcast.tsx`：给 `FlatList` 补 `windowSize={7}`、`initialNumToRender={8}`、`maxToRenderPerBatch={8}`，并让 `episodes` 在未变化的 item 上尽量复用引用（或给 podcast item 组件加 `React.memo`）。

### 6.2 需要局部重构的方案（中等成本，限定在字幕/播放页子系统，不动全 App 架构）

当第一批低成本方案做完后，如果 Perfetto / Profiler 显示剩余卡顿仍集中在以下两处，再做对应的**局部**重构：

#### R1【针对 P3 算法本体】字幕分段与翻译进度改为“增量更新”而非“全量重算”（局部重构 `segmentSubtitleCues` 调用方式）

- 现状瓶颈：`segmentSubtitleCues` 即使命中单句缓存，每次也在做全量字符串 key 拼接 + LRU 重排 + `groupSentences` + `splitForSmart` + 全量 `toDisplayCues` 新对象数组（桌面参考 362ms）。L3b 只是减少了 `cue` 元素对象的新建，**没有减少 `segmentSubtitleCues` 每次对 3000 条 display cue 的全量分组与数组重建**。
- 局部重构思路（不改 UI 表现、不改 `Cue` 消费协议）：
  1. **分组结构与译文解耦**：智能断句的主要依据是英文原文的标点与语义边界（`splitTextIntoSentences`），译文主要影响的是“要不要因为译文过长再做二次切分/合并”。把一次分段拆成两步：
     - 结构缓存 `structureCache`：key 为 `sourceCues` 的稳定标识（`trackKey` + 首末 cue 时间戳 + `sentenceMode`），value 为**分组映射计划**（每个 display segment 对应哪几个原始 cue 区间、segment 起止时间、拼接后的 `text`）。只要 `sourceCues` 和 `sentenceMode` 没变，结构计划**直接复用，不重跑 `groupSentences` / `splitForSmart` / `wink-nlp`**；
     - 译文填充：每次翻译进度更新时，遍历 `structurePlan` 只做 `cues.map` 级别的文本拼装（从 `translations` 里按 raw index 取当前译文，未变的 segment 直接复用上一次 `displayCues[j]` 引用！）。这样 95% 的 segment 连对象都不新建，只有译文刚更新的那十几个 segment 生成新对象。
  2. 如果 `sentenceMode === 'ai'` 依赖 `aiSegmentationPlan`：同样把 `aiSegmentationPlan` 作为结构计划缓存的输入 key，只有 plan 到达那一刻重算一次结构，后续翻译进度只填译文文本。
- 收益：把每次进度回调几百毫秒级的全量分段计算，降到几毫秒级的数组引用复用遍历，同时输出数组中只有真正变化的 segment 引用改变——配合 `React.memo` 行组件后，列表只更新刚翻出来的那几行字幕。
- 改动范围与风险：
  - 范围：`src/ui/sentenceSegmentation.ts`（新增带结构缓存的入口或新模块 `segmentationPlan.ts`）+ `src/ui/subtitleStyle.ts` 的 `sentenceCues` + `app/player.tsx` 的 `cues` memo 入参（把 `sourceCues` 和 `translations` 分开传，或在 session 侧直接产出 display-ready patch）。
  - 风险：中。原 `segmentSubtitleCues` 可能确实在翻译后根据译文长度/重复度做了二次 `limitWhole` 或合并调整——实施前必须通读 `src/ui/sentenceSegmentation.ts` 中译文参与分组的全部代码路径（`cueSegmentKey` 为什么把 `cue.translation` 放进 key，答案就在那里：说明译文确实影响了单 cue 分段或清洗）。若译文影响分组，采用**折中增量方案**：只对“译文相比上次发生了变化的那些 raw cue”失效重算其局部 `segmentCue`，未变化的 raw cue 直接复用上次已分好的 display cue 子序列，再按顺序拼接（而不是全量重分组）。这个折中方案严格保留原算法输出，又避免了全量重算，风险低得多！建议优先采用“**按变化区间局部重算 + 拼接稳定 segment 引用**”方案，并用 `scripts/test-sentence-segmentation.mjs`、`scripts/test-sentence-segmentation-lazy.mjs` 做等价性断言（相同输入下增量结果与一次性全量 `segmentSubtitleCues` 结果 deep equal）。

#### R2【针对 P4 / P3 行渲染】字幕行 `React.memo` 化 + 普通词合并 `<Text>` + 弱化 `visibleCueRange` 顶层状态（局部重构 `TranscriptList.tsx`）

- 做法：
  1. 把 `renderTranscriptCue` 拆成独立的 `React.memo` 组件 `TranscriptRow`（props 明确为 `cue`、`index`、`active`、`past`、`playing`、`style` 对象等，父组件 `TranscriptList` 用 `useCallback` 提供稳定回调）。依赖 L3b（未变 `cue` 复用引用）后，`activeIndex` 每秒切句变化时，**只有旧的 active 行和新的 active 行因为 `active` prop 翻转才重渲染**，其余可见行 props 全等直接跳过。
  2. 普通非高亮词的 `<Text>` 合并：在 `OriginalTokens` 中，把**既不是当前 karaoke 高亮词、又不在 `vocabularyWordSet` 生词集合里的连续普通 token**，合并渲染成一个 `<Text>` 字符串节点；只给“生词（需要点按查词/高亮背景）”和“当前逐词高亮词”保留独立 `<Text>`。这样普通模式下整句就是 **1 个 `<Text>`**（20 个词也不再拆 40 个原生节点），生词模式下也只拆生词附近几个节点；`cueWordTokens` 仍按原逻辑计算（生词判断用的 `vocabularyKey` 照常），**点词查词功能与范围完全保留**。
  3. `visibleCueRange` 下沉或消除：
     - 先确认业务视觉意图（【D 待确认】：`CueFade` 对“不在可见范围行设 opacity 0.7”到底是为了边缘渐隐效果，还是历史遗留？如果用户根本看不出屏幕外那一点透明度的作用，可以把 `visibleCueRange` 从 `PlayerScreen` 删掉、直接给所有行 `visible={true}` 或固定视觉透明度——这能省掉整套 `onViewableItemsChanged → setVisibleCueRange → PlayerScreen render` 链路）。
     - 若必须保留可见范围淡化视觉：把 `visibleCueRange` 移到 `TranscriptList` 自己的内部 state（不再触发 `PlayerScreen` render），配合 `itemVisiblePercentThreshold` 从 `1` 调到更合理值（如 20–30，减少边缘 1px 抖动）与 L4a（`CueFade` 不卸载重挂），三重叠加后这套机制就彻底无害了。
- 改动范围：`src/ui/TranscriptList.tsx` 为主（1 个文件）+ 可能精简 `app/player.tsx` 的 `onTranscriptViewableItemsChanged` / `visibleCueRange` 传递。风险中（需重点回归：点词弹词义、生词高亮颜色、长按时 `locationX`/`textOffset` 定位、当前句跟随高亮、横竖屏切换样式）。

#### R3【针对 P4 滚动校正】简化字幕自动滚动定位与多级硬跳重试（局部重构，需实测后定）

- 现状：`measureCueTopOffset` 两次串行 `measureInWindow` + 固定延迟定时器 + `verifyTranscriptTarget` 多次无动画 `scrollToOffset` 硬跳（最多 4–6 次）。
- 重构建议（**必须在 L4/L6/R2 完成并实测后仍有滚动抽搐才做**）：
  - 已有 `getItemLayout`（`TranscriptList` 已传 `getTranscriptItemLayout`）和 `cueHeightsRef` 高度缓存，优先使用 `scrollToIndex({ index: activeIndex, viewPosition: ... })` 配合 `onScrollToIndexFailed` 的偏移估算重试，替代手写跨桥测量链；
  - 每次 seek（大幅跳变）只做**一次无动画定位 + 一次延迟微调**（例如 250ms 后若行高已稳定且偏差超阈值再调一次），去掉 4–6 次密集硬跳重试；用户手指正在拖动列表（`pendingScrollRef.current` / `followingTranscript` 为 false）时不自动强拉字幕。
- 风险：中高（字幕跟随位置是否精准是用户视觉敏感点，`AGENTS.md` 与用户偏好都要求“不改动未提及业务逻辑”）。**因此不放在第一批做**，必须先真机验证前两批后是否还卡再决定，避免为优化改坏用户已习惯的字幕跟手位置。

### 6.3 更大范围重构方案（暂不推荐，除非低成本方案验证后数据仍不达标）

| 候选重构项 | 为什么现在不建议第一步做 | 什么条件下才考虑做 |
|---|---|---|
| 把 `PlayerScreen` 按领域拆成多个 Context / Zustand slice + 大拆 `app/player.tsx` 为十几个文件 | 文件大（6400 余行）确实增加维护难度，但**“文件行数多”本身不等于卡**；卡的直接原因是高频 state 与订阅范围重叠。如果 L1–L8 已经把高频 state（`seekPreview`、`liveTime`）下沉、把弹层隔离成子组件，剩下的 render 频率和耗时可能已经达标，大拆只会引入大量回归风险 | 做完第一、二批优化并用 React DevTools Profiler / Perfetto 实测后，若 `PlayerScreen` 仍在无意义地以 >2Hz 整页 render，或单次 commit >16ms 且 Profiler 明确定位到未隔离的子模块，再按 `PlaybackClock`、`SheetHost` 边界做精准拆分（无需重写业务逻辑） |
| 进度条彻底改用 RNGH `Gesture.Pan` + Reanimated shared value（UI 线程手势） | L6（`seekPreview` 下沉到 memo 小组件 + `useNativeDriver: true` transform 动画）改动更小、风险更低，已能消除 95% 的拖动卡顿来源（整页 render 与 Yoga 重排） | 若 L6 上线后在低端 Android 机实测拖动跟手仍明显落后于手指（Perfetto 中触摸到画面延迟大），再把进度条手势升级为 RNGH + Reanimated worklet，松手 `runOnJS` 提交 seek |
| 拆分 Zustand 持久化 store 为多个独立存储键（`settings` 与 `history`/`vocabulary` 分库分 key） | L5a（相同 JSON 跳过写库 + 300ms 防抖 + 后台 flush）已经能以极小风险消除 90% 以上的重复写盘；拆 store 涉及数据迁移（`migrate` 版本号升级、WebDAV 同步逻辑 `settingsSync` 与 tombstone 兼容），一不小心会影响多设备同步与数据完整性 | 若实测 `kissmobile.app` 单键字符串特别大（例如生词/订阅序列化后 >300KB），在低端机上**单次必要写入的 `JSON.stringify` 本身**（非写盘排队）就超过 15ms 且频繁发生，再优先把 `history`（15s 更新一次）拆到独立持久化 slice，保留 `settings` 原键不动 |
| 用原生播放器（`expo-video` / `react-native-video`）替换 `react-native-webview` 内嵌 `m.youtube.com` | **强烈不建议为本次卡顿做此重构**。内嵌 YouTube 网页涉及到 YouTube 登录 Cookie、会员/4K 流签名、广告与地区限制、画质策略（代码里大量 `playerWebScript.ts` 桥和 `enforceAutoQuality` 都是围绕网页播放器写的），替换后功能极可能大面积回退。且现有证据表明最大卡顿源在 RN 侧 React/字幕/持久化链路，而非视频解码器本身 | 除非 Perfetto 明确显示在 RN 侧所有优化落地后，**播放页静置无任何操作时的卡顿 100% 来自 WebView Chromium 解码/网页渲染主线程**，才单独立项评估播放器方案（那也是一个独立的大型项目，不属于卡顿优化范畴） |

---

## 7. 优化优先级、风险与是否需要重构的判断

### 7.1 是否需要重构的最终判断

- **全项目重构：完全不需要，也不建议。** 全局技术栈（Expo SDK 58 / RN 0.88 新架构 / Expo Router / Zustand）本身没有问题，卡顿不来自框架选型，而来自几个具体的局部反模式。
- **视频播放页：不需要推倒重写，只需要 2 处小范围“解耦 + 隔离”**：
  1. 把**字幕会话触发条件**从“宽 settings 对象引用驱动”修正为“真实翻译配置值驱动 + 页面 focus 驱动”（L1，几行到几十行逻辑改动）；
  2. 把**高频更新状态**（拖动预览 `seekPreview`、横屏逐词时钟 `liveTime`、弹层内部 state）从 `PlayerScreen` 顶层**下沉到各自的小组件**里，并给列表行消除“组件类型切换重挂”和“不稳定 key”。
- 做完这两点加持久化去重后，`PlayerScreen` 文件依然很大（只是 JSX 和 hooks 多一些），但它的**实际重渲染频率会降到切句级（几秒一次）甚至更低**，体感会先有数量级改善。是否进一步拆分文件纯粹是代码可维护性问题，与卡顿优化解耦，可以以后慢慢做。

### 7.2 推荐实施批次与优先级（每批独立验证、独立可回退）

> 下面每批都建议遵守 `AGENTS.md` 验证规则：在对应工作树先跑 `npx tsc --noEmit` 和 `npm test` 通过，再在真机（小米15 Pro，或红米K50 验证中低端表现）只测相关页面/场景，确认 Android 与 iOS 兼容逻辑未破坏后再提交推送当前分支。所有修改遵循“最小完整可回退”，每个批次单独一个 commit，回退用 `git revert <commit>` 即可。

#### 第一批（P0：止血批）—— 全是非常小的局部改动，优先做、当天可验证

| 顺序 | 改动项（对应方案） | 预期直接消除的现象 | 风险等级 | 核心验收标准 |
|---|---|---|---|---|
| 1 | **L1**（字幕 effect 依赖精确化 + 值等复用 `openaiProfiles`/`autoFreeOrder` 引用 + 路由 focus 门控） | 弹层里点开关、改任何无关设置时不再重启字幕；设置页改引擎/顺序时不再边点边在后台重载 | 中低（需防首次 focus 重复加载） | 在设置页连续改模型/点引擎，字幕状态文本不变、译文不闪；返回播放页后只触发一次重翻；首次进播放页只加载一次字幕 |
| 2 | **L2**（`/settings/translation` 的 `Field` 本地草稿 + debounce/blur 提交） | 模型名、Base URL、OpenAI 配置输入时打字卡顿、掉字 | 低 | 连续快速输入英文模型名不掉帧不丢字，失焦/返回后设置值正确保存并持久化 |
| 3 | **L3a**（`setStatus` 同值复用引用） + **L3b**（`buildProgress` 复用译文未变的 `cue` 引用） | 翻译/auto-fill 进行中无谓的整页 render 减少；为列表行 memo 打好引用基础 | 低 | `npm test` 通过；播放中字幕进度文本正确更新，`buildProgress` 输出的 `progress.cues` 与旧逻辑 deep equal |
| 4 | **L4a**（`CueFade` 固定返回 `CueFadeAnimated`，删除 `past` 多余依赖） | 字幕列表滚动、seek 定位时进出可见范围的行不再整棵卸载重挂 | 低 | 字幕列表滚动与跟随透明度视觉与原版一致，无闪烁；Profiler 中列表滚动不再出现大批 `mount` |
| 5 | **L5a**（store `persist` `setItem` 内容相同跳过 + ~300ms 防抖与后台 flush） + **L5b**（`saveSnapshot` 单次 `stringify` + `multiSet`） | 所有页面开关点击时的无效大 JSON 落盘、字幕翻译期每 3s 的双重序列化与双写 | 中低（防抖 flush 时机需测） | mock 测试确认重复 `setState` 只写一次库；切后台再强杀重启后最近设置不丢；WebDAV 同步读取到的设置一致 |

- **第一批整体风险**：集中在 L1 的“路由 focus 门控首次去重”和 L5a 的“防抖 flush 与读取一致性”，两者都有成熟的测试写法（可用 Node 单测覆盖），不涉及 UI 布局变更，视觉零变化。
- **第一批后如何验证（重要）**：
  - 跑 `npx tsc --noEmit` + `npm test`；
  - 真机做第 5.2 节的实验 A（开关设置看字幕是否还闪）、实验 D 前的“更多设置开关 + 字号拖动”场景 `gfxinfo` 对比（以及最好有 Perfetto trace 对比）；
  - 用 React DevTools Profiler（Debug 包）对比“切换一个弹层开关”前后的 commit 次数与 `PlayerScreen` commit 耗时。**如果这一步后设置项点击卡顿已消失 80% 以上，就不要急着做后面的重构。**

#### 第二批（P1：播放页手感批）—— 局部组件隔离与引用稳定，解决拖动进度条和字幕列表跟手度

| 顺序 | 改动项（对应方案） | 预期直接消除的现象 | 风险等级 | 核心验收标准 |
|---|---|---|---|---|
| 1 | **L6**（`seekPreview` 下沉到 memo 进度条组件；轨道 `scaleY`/进度 `scaleX` 改 native driver transform；横屏 `keepControlsVisible` 不在每帧 move 递增 `controlsActivity`） | 拖动进度条时 `PlayerScreen` 不再逐帧整页 render，字幕列表和 WebView props 不再每帧 diff | 中（进度条样式与手势边界回归） | 竖屏/横屏/相对拖动/边界拖到 0 与末尾均正常；松手只提交一次 seek；Profiler 中 `PlayerScreen` 在拖动过程中 commit 次数为 0 或接近 0 |
| 2 | **L7**（`useKaraokeClock` 移入横屏逐词渲染子组件） | 横屏全屏逐词高亮时不再每秒 10 次重渲染整个 `PlayerScreen` | 低～中 | 横屏逐词高亮 timing 与之前一致；Profiler 中 10Hz 更新只发生在小字幕组件上 |
| 3 | **R2 的第 1、2 步**（`TranscriptRow` memo 化 + 普通非生词合并 `<Text>`） | 切句高亮、生词变化时只更新相关字幕行，原生 Text 节点数下降一个量级 | 中（点词查词/长按 offset 回归） | 点任意单词弹出词义范围正确；生词高亮与收藏句高亮正常；切句时非相关行 render 次数接近 0 |
| 4 | **L8**（`VideoStage`/`SheetRow`/`SwitchPill` 稳定 props 后加 `memo`；`injectedJavaScript` `useMemo`；弹层抽独立子组件隔离 state；`useTranslatedTitles` 等宽订阅收窄；`podcast` 列表窗口参数） | “更多设置”打开后底层播放页的任何更新不再连带重渲染弹层 26 行；后台页面少做无效 render | 中 | 弹层打开时 `time` 上报不再引起弹层 `SheetRow` 批量 render；视频播放、暂停、手势、全屏切换全部正常 |

#### 第三批（P2：按实测数据决定的增强批）—— 先测前两批效果，不达标再做

| 触发条件（满足才做） | 做的内容（对应方案） | 风险与说明 |
|---|---|---|
| 第一、二批完成后，真机 Perfetto 显示翻译/auto-fill 批次到达时 **JS 线程仍有明显分段计算长任务**（例如单次分段 >20–30ms，或累计占 JS 时间高） | **R1**（分段增量局部重算 + 复用未变化 segment 引用，严格用全量函数结果做 deep equal 等价测试） | 中。只动分段器缓存/增量层，用 `test-sentence-segmentation.mjs` 保证输出与旧函数完全一致，不改分段规则本身 |
| 字幕跟随仍有肉眼可见跳动/硬跳，且不是行重挂引起 | **R3**（滚动定位简化，减少 `measureInWindow` 串联与 4–6 次无动画硬跳） + 确认 `visibleCueRange` 视觉意图后精简 viewability 回调（R2 第 3 步） | 中高（涉及用户习惯的视觉跟随位置，**动手前先和用户确认行为预期**） |
| `FontSizeSlider` 拖动仍卡 | 把 `FontSizeSlider` 的 `PanResponder` 预览值放滑块本地组件 state，松手（`onPanResponderRelease`）或每 100ms 节流一次才调 `onChange` → `patchSettings`（低成本补法，可提前到第二批） | 低。滑块视觉跟手实时更新，字幕字号最终值不变 |
| L6 后低端机拖动进度条跟手仍不够丝滑 | 进度条手势升级 RNGH `Gesture.Pan` + Reanimated worklet（UI 线程驱动进度 transform，松手 `runOnJS` seek） | 中高。需 Android/iOS 双端回归横竖屏手势冲突（特别是播放页已有左右滑手势 seek 和双击手势 `PlayerGestureLayer`） |

### 7.3 风险红线（结合项目 AGENTS.md 和你的个人偏好）

1. **不碰未提及的业务逻辑**：特别是字幕断句的语义规则（R1 只做等价增量、不改分组规则）、`settings` 字段的默认值与 WebDAV 同步 stamps 逻辑（L1 引用复用不能改变 `changedSettingKeys` 的深比较结果）、睡眠定时/精听/盲听逻辑。
2. **双端同时验证**：每次改动都在 Android（小米15 Pro）和 iOS（如有条件）检查，尤其是：
   - `useNativeDriver` 改 transform 后 Android/iOS 的锚点与圆角裁剪表现（iOS `overflow` 与 transform 的兼容良好，Android `scaleY` 轨道圆角拉伸若视觉变形，改用 `scaleY` 外层纯色轨道或 `padding` 静态化即可）；
   - `multiSet` 与防抖 persist 在 iOS/Android 文件落盘时机的一致性（切后台 `AppState` 事件 iOS 会先 `inactive` 再 `background`，两个状态都应触发 flush）。
3. **热更新与测试纪律**：真机只测相关页面/功能（遵守你的偏好）；若测试热更新需监控中断至少每分钟检查一次；某项真机测试连续 3 次无效果，整理测试方法与现象记录交给你真人实测，不无限烧时间盲调。
4. **不在 `dev-b` / `dev-c` 动依赖**：上述所有方案**不需要新增或升级任何 npm 依赖**（不装 `react-native-mmkv`、不装新列表库、不装新手势库），因此完全避开 `AGENTS.md` 中“共享 `node_modules` 禁止在副分支 npm install”的硬限制。这点非常关键——低成本方案全部用现有栈完成。

---

## 8. 信息缺失项汇总（信息不够明确列出，不做猜测）

以下是目前**仅靠仓库文件无法确定**的事项，直接决定上面若干 C 类推断在真机上的权重：

| 编号 | 缺失项 | 影响哪部分结论 | 你需要提供的最小内容 |
|---|---|---|---|
| M1 | 你实际体验“整体一直卡”的**设备型号、SoC、系统版本**（Android 哪台、iOS 是否有设备测过） | 决定 WebView 解码/合成权重（Android 中端机 vs 旗舰）、原生 SQLite 写盘耗时、液态玻璃底栏是否启用 | 一句话回复：例如“主要用小米15 Pro（HyperOS X）和红米K50 测的，iPhone XX 也卡/没测 iOS” |
| M2 | 卡顿安装包的**具体来源与构建类型**（CI Release APK / 本地 debug APK / Metro 开发模式；是否挂过 Chrome `chrome://inspect`） | 解释 Debug 更卡中“代码架构问题”与“dev 模式/WebView inspect 调试器开销”的比例 | 说明安装的是哪个包；debug 测试时是否连着浏览器开发者工具 |
| M3 | 你的**实际设置配置**与默认值差异：`provider`（默认 `auto`）、`sentenceMode`（默认 `smart`）、`scrollMode`（默认 `top`）、`karaokeHighlight`（默认 `true`）、双语字幕显示模式、OpenAI profiles 套数 | 决定字幕 effect 依赖触发后缓存键数量、`auto` 模式自动补全与画质策略是否活跃、分段器路径 | 回复“全默认”或列出改过的几项 + OpenAI profile 套数 |
| M4 | **本地数据体量**：`kissmobile.app` 主 store 序列化后大概多大；AsyncStorage 里 `captions:*` / `cues:*` 缓存条目数与总大小；生词/句藏/收藏/订阅大概条数 | 决定 G1 单次 `JSON.stringify` 的真实体积、P2 `loadCache` 一次并发读多少 MB JSON、G4 缓存清理尖峰大小 | 若方便，在 debug 包下用一条临时 console 打印（我可以下轮帮你加临时诊断日志或写一键诊断脚本，不改业务逻辑）输出 `{ storeBytes, captionKeyCount, cueKeyCount, totalCacheBytes }`；或者先用肉眼估算生词/收藏数量 |
| M5 | **典型卡顿场景的视频特征**：视频时长、是人工字幕还是 ASR 自动字幕、句间停顿多不多、画质档位（1080p / 4K）、网络/代理延迟 | 决定 `captionIsComplete` / `fullEnough` 失败概率（是否常触发 5 个额外格式请求与 7 次解析）、`segmentSubtitleCues` 规模（1000 句 vs 5000 句） | 举 1–2 个“一进去就明显卡”的 YouTube 视频链接或 ID（项目本身可以读取公开视频信息分析字幕轨道特征，无需账号） |
| M6 | **真机运行数据**：第 5.2 节 P0 的 3 份 `gfxinfo` 汇总（最好含 Release 对照），如有条件 1 份 20–30 秒 Perfetto trace 或 React DevTools Profiler commit 记录 | 把“JS 线程 React render 慢”“分段/JSON 长任务”“AsyncStorage IO 排队”“WebView 内部 Chromium 忙”“GPU overdraw”各自的真实耗时占比定下来，决定第二、三批做不做 | 上传 `.txt` / `.perfetto-trace` 文件，或贴汇总数字 |
| M7 | **`CueFade` 与 `SwitchPill` 的产品视觉意图**（产品行为确认） | 决定 `CueFade` 的“不可见行 0.7 透明度”能否直接简化掉整套 `visibleCueRange` state；开关行右侧 `SwitchPill` 是否有独立于整行点击的功能 | 回复一句：“屏幕外那一点 0.7 透明度可以去掉”或“保留”；“开关行点左边文字和点右边开关效果是否完全一样” |

---

## 附录 A：已排查并排除或降权的候选假设（避免后续走弯路）

为了不让后续优化花在错误方向上，以下假设在排查中都被提出过并用源码或原生代码证伪/降级：

| 候选假设 | 核实结论 | 证据（文件 / 方法 / 模块） |
|---|---|---|
| `PlayerScreen` 每次 render 都调用 `playerBridgeScript(...)` 生成新字符串，会导致 WebView 每次渲染都重载网页或重注入脚本 | **排除“导致重载”**。Fabric Props diff 对 `newSource` 和 `injectedJavaScript` 均做值相等比较，字符串内容不变就不下发原生 setter；Android setter 只存字段，页面加载完才执行，`loadSource` 在 URL 相同时早退。生成 69KB 字符串本身有少量无谓分配（建议 `useMemo` 顺手固化），但不是重载根因。 | `node_modules/react-native-webview` 的 `RNCWebViewProps.cpp`（`injectedJavaScript != oldProps->injectedJavaScript` 和 `newSource != oldProps->newSource`）、codegen `Props.h`（`RNCWebViewNewSourceStruct` `operator== = default`）、`WebView.android.tsx`（传 `newSource`）、`RNCWebViewManagerImpl.kt`（`setInjectedJavaScript` 仅赋 `view.injectedJS`；`loadSource` 的 `previousUrl == url` return）、`RNCWebView.java`（`callInjectedJavaScript` 在页面加载完成调用）、iOS `RNCWebViewImpl.m`（`setInjectedJavaScript` 调 `resetupScripts`，仅值变化触发） |
| `bridge.cssTimer` 每 3 秒调用 `injectCss` 会重写 `<style>` 文本导致 YouTube 网页频繁样式重算 | **排除**。`injectCss` 先查 `document.getElementById('kiss-watch-css')`，存在就不重建也不改 `textContent`；`ytm-app` 的 `display: none` 也先判断当前值再设置，属于幂等 DOM 查询。 | `src/core/playerWebScript.ts` 的 `injectCss` 与 `bridge.cssTimer` |
| YouTube 网页在正常播放或 seek 时自己请求 timedtext，被桥脚本拦截推送给 RN，导致 RN 不断重新解析字幕并 `setSourceCues` | **排除常态触发**。`handleMessage` 处理 `type === 'caption-payload'` 时第一步就检查 `webCaptionRequestRef.current`，没有主动调用 `requestWebCaptions` 产生的 pending 请求就直接 `return`，不会走到 `parseCaptionPayloadCues` 或后续 setState。 | `app/player.tsx` 的 `handleMessage`（`message.type === 'caption-payload'` 分支开头）与 `requestWebCaptions`、`src/core/playerBridge.ts` 的 `parseCaptionPayloadCues` |
| 用户手指拖动进度条过程中，每一帧 move 都在 seek YouTube 播放器，导致网络反复拉视频而卡 | **排除**。拖动 move 只更新本地预览 state（`setSeekPreviewValue` → `setSeekPreview`），真正的 `seekTo`（调 `window.__kiss.seek`）只在松手 `commitPreviewSeek` 里执行一次。卡顿主因在每帧整页 render + 布局动画，以及松手后字幕会话强制回调与新窗口翻译。 | `app/player.tsx` 的 `moveSeekDrag` / `setSeekPreviewValue` / `commitPreviewSeek` / `seekTo` |
| `wink-nlp` 在每次字幕分段/进度更新时对全片所有字幕重新分词 | **排除“每次都重跑 NLP”**。`segmentSubtitleCues` 内部有 `cueSegmentCache`（LRU Map）缓存单条分段结果；但如 P3 所述，**缓存命中后的外围全量 key 拼接、LRU touch、分组与全量对象重建仍然很重**（全命中桌面参考仍需 362ms），所以优化重点是外围全量流水线与引用复用，而不是删掉 `wink-nlp`。 | `src/ui/sentenceSegmentation.ts` 的 `segmentSubtitleCues`、`cueSegmentCache` 与懒加载 `require('wink-nlp')`；`scripts/test-sentence-segmentation-lazy.mjs` |
| 逐词高亮时钟 `useKaraokeClock` 在竖屏播放时也一直以 10Hz 跑并导致整页卡 | **排除竖屏常态**。`PlayerScreen` 顶层该实例的 `enabled` 是 `immersive && settings.karaokeHighlight`，`immersive = fullscreenLayout`（全屏布局激活），竖屏非全屏时 `enabled=false` 不起 100ms interval。问题精确发生在**横屏全屏且逐词高亮开启（默认开）**时。 | `app/player.tsx` 中 `immersive` 定义与顶层 `useKaraokeClock` 调用；`src/ui/useKaraokeClock.ts` |
| 睡眠定时 hook 在任何情况下都每 500ms setState 重渲染播放页 | **排除常态**。仅当用户设置了睡眠截止时间（`sleepDeadlineAt != null`）才启动 500ms interval。若用户设了睡眠定时，横屏/竖屏下它确实会成为额外的整页 render 源（可在后续顺手做组件隔离），但解释不了未设睡眠定时时的卡顿。 | `src/ui/usePlayerSleepTimer.ts` 的 `usePlayerSleepTimer`（在 `app/player.tsx` 中挂载） |
| 骨架屏 `SkeletonLine` / `CueTranslationSkeleton` 各自用 `setState` 每帧驱动扫光动画 | **排除 JS 动画 setState**。骨架扫光共享一个动画 loop 且用 `useNativeDriver: true`。剩下的只是多行 `LinearGradient` 同时扫动时的少量 GPU 合成开销（字幕未翻译行较多时略有负担，远非 JS 主线程瓶颈）。 | `src/ui/playerChrome.tsx` 的 `CueTranslationSkeleton` / 骨架组件与共享 shimmer 实现 |
| 首页列表滑动在 `onScroll` 里 `setState` 导致 JS 卡顿 | **排除**。`app/(tabs)/index.tsx` 的滚动处理 `handleFeedScroll` 使用 Reanimated `useAnimatedScrollHandler` 只写 `scrollY` shared value（UI 线程 worklet）。首页卡主要来自 G1/G2 状态穿透与 `VideoCard` 未 memo、`AppPressable` 重。 | `app/(tabs)/index.tsx` 的 `handleFeedScroll` 与 FlatList props |
| WebDAV 同步在后台高频上传进度或频繁写库导致全局卡 | **排除常态高频**。WebDAV 进度上传节流 `PROGRESS_MIN_INTERVAL` 为 3 分钟，自动同步 `AUTO_SYNC_INTERVAL` 为 10 分钟，频率很低；除非手动点立即同步或大文件上传时占用网络/解析大 JSON，属于小概率事件。 | `src/core/sync/index.ts` 的 `PROGRESS_MIN_INTERVAL`（3 分钟）与 `AUTO_SYNC_INTERVAL`（10 分钟）常量 |
| i18n 的 `tr()` 函数每次渲染遍历大字典做字符串插值 | **排除主要矛盾**。`src/core/i18n.ts` 中无 `vars` 参数时直接返回源文案字符串（早退），播放页绝大多数 `tr('固定文案')` 开销极小。带变量的 `tr('正在补全全文字幕… {done}/{total}')` 每次做的是小字符串替换，真正的问题是它产生的字符串被放进每次新建的 `captionStatus` 对象里触发整页 render。 | `src/core/i18n.ts` 的 `tr` / `interpolate` |

---

## 附录 B：关键结论与代码位置索引（按方法/组件名定位，不含行号）

| 结论 | 文件 / 方法（组件、常量） |
|---|---|
| 应用主配置、包名、版本、`newArchEnabled`、插件列表 | `app.json`；`app.config.ts` 的 `default` 导出函数（仅覆盖 `name`/`slug`/`version`） |
| 入口、全局 Provider 栈、`Stack` 透明背景与 fade、常驻 `YoutubeLoginProbe`、启动后延迟缓存清理 | `app/_layout.tsx` 的 `RootLayout`；`src/ui/root-background.tsx` 的 `RootBackgroundProvider`；`src/ui/youtube-login-probe.tsx` 的 `YoutubeLoginProbe`；`src/core/storage.ts` 的 `pruneExpiredCaches`；`src/core/cacheExpiry.ts` 的 `shouldPruneCacheEntry` |
| Tabs 配置（4 Tab、fade、透明、`freezeOnBlur` 未设置、iOS 液态玻璃底栏判断） | `app/(tabs)/_layout.tsx` 的默认布局组件与 `renderLiquidGlassTabBar`；`src/core/tabBarGlass.ts` 的 `canUseLiquidGlassTabBar` / `isLiquidGlassTabBarEnabled`；`src/ui/liquid-tab-bar.tsx` 的 `LiquidGlassTabBar` |
| 全局 Zustand persist、全量 `partialize`、`patchSettings` 必建新引用、`recordHistory`、容量上限常量 | `src/core/store.ts` 的 `useAppStore`、`partialize`、`patchSettings`、`recordHistory`、`HISTORY_LIMIT`（120）、`SENTENCE_FAVORITE_LIMIT`（500）；`src/core/vocabulary.ts` 的 `VOCABULARY_LIMIT`（2000） |
| `patchSettings` 每次重建 `openaiProfiles` / `autoFreeOrder` 引用（Node 已验证） | `src/core/settingsNormalize.ts` 的 `normalizeSettings`；`src/core/translate/openaiProfiles.ts` 的 `normalizeOpenAiProfiles` / `cleanProfile`；`src/core/translate/autoOrder.ts` 的 `normalizeAutoFreeOrder` / `normalizeAutoPaidOrder`；`src/core/settingsSync.ts` 的 `changedSettingKeys` |
| Zustand persist 每次 `setState` 无条件写存储 | `node_modules/zustand`（`middleware.js` 中 `persistImpl` 内的 `api.setState` 与 `setItem`） |
| AsyncStorage 串行写队列与 SQLite 容量提升旁证 | `node_modules/@react-native-async-storage/async-storage` Android 原生模块（`AsyncStorageModule` 的 `SerialExecutor`）；`plugins/withAsyncStorageDbSize.js`（`AsyncStorage_db_size_in_MB = 128` 及其 `SQLITE_FULL` 注释） |
| 宽订阅 `state.settings` 与标题翻译 hook 引用重建 | `src/hooks/useTranslatedTitles.ts`；`app/(tabs)/learning.tsx`、`app/(tabs)/me.tsx`、`app/settings/*.tsx` 中对 `useAppStore` 的调用 |
| 通用按压组件重实现与多层嵌套 | `src/ui/app-pressable.tsx` 的 `AppPressable`（`layout` state、`onLayout` `setLayout`、`measureInWindow` 波纹、`styles.clip`）；`src/ui/theme.ts` 的 `useAppTheme`（3 个 store selector）；`src/ui/playerSheets.tsx` 的 `SheetRow` 与 `SwitchPill` |
| 列表卡片未 memo 与 FlatList 配置差异 | `src/ui/VideoCard.tsx` 的 `VideoCard`；`app/(tabs)/index.tsx` 的 FlatList 与 `handleFeedScroll`；`app/(tabs)/podcast.tsx` 的 FlatList 与 `episodes` memo |
| 播放页巨型组件与 hooks 规模、字幕 `cues` memo | `app/player.tsx` 的 `PlayerScreen`、`cues` `useMemo`；`src/ui/subtitleStyle.ts` 的 `sentenceCues`；`src/ui/sentenceSegmentation.ts` 的 `segmentSubtitleCues` |
| 顶层 10Hz 逐词高亮时钟（横屏全屏触发） | `app/player.tsx` 中 `liveTime` / `activeKaraokeStates` 的 `useKaraokeClock` 调用与 `immersive`（`fullscreenLayout`）；`src/ui/useKaraokeClock.ts` 的 `useKaraokeClock` |
| WebView 桥消息类型、900ms `time` 上报、3s `injectCss`、自动画质检查 | `src/core/playerWebScript.ts` 的 `playerBridgeScript` 内 `report` / `bridge.timer` / `injectCss` / `bridge.cssTimer` / `enforceAutoQuality`；`src/core/playerBridge.ts` 的 `applyTimeBridgeMessage` 与 `parseCaptionPayloadCues`；`app/player.tsx` 的 `handleMessage` |
| 字幕加载 effect 依赖 13 项 settings、`load()`、`translate()`、`onProgress` 全量 state 更新 | `app/player.tsx` 字幕加载 `useEffect`（含“The player opens settings on top of itself...”注释）、内部 `load` 与 `translate` 函数、`createSubtitleSession` 的 `onProgress` 回调 |
| 字幕会话 `loadCache` 多键并发读解析、`buildProgress` 全量克隆、`setPlaybackState` 强制 `emitProgress(true)`、`stop()` / `flush` / `saveSnapshot` 双键写库 | `src/core/translate/session.ts` 的 `createSubtitleSession`（内部 `loadCache`、`buildProgress`、`emitProgress`、`setPlaybackState`、`applyWindow`、`saveSnapshot`、`flush`、`stop`）；`src/core/translate/config.ts`（`PROGRESS_THROTTLE_MS` 300、`CACHE_WRITE_THROTTLE_MS` 3000、`TRANSLATE_CONCURRENCY` 2、`AUTO_COMPLETE_ENABLED` true、`AUTO_COMPLETE_COVERAGE` 0.9）；`src/core/translate/autoOrder.ts` 的 `autoCacheProviders`（9 键）与 `buildProviderChain`；`src/core/translate/cacheSelection.ts` 的 `pickBestCueCache` / `cueCacheMatches` |
| 字幕缓存读取/保存与清理 | `src/core/youtube/captionCache.ts` 的 `loadCachedCaptions` / `saveCachedCaptions` / `clearCachedCaptions`；`src/core/translate/session.ts` 的 `loadCache` 候选键逻辑与 `loadCachedEntry` / `saveCached`（`src/core/storage.ts` 的 `saveJson` / `loadJson`） |
| 字幕多格式最多 7 次请求与 JS 多次解析、`captionIsComplete` 严格条件 | `src/core/youtube/innertube.ts` 的 `fetchCaptionCues`、`captionIsComplete`、`captionQualityScore`；`src/core/youtube/parse.ts` 的 `parseCaptionText` / `parseJson3` / `parseSrv3` / `parseVtt`；`app/player.tsx` 字幕 `load` 中的 `for (const track of tracks)` 与 `fullEnough` 判断、`requestWebCaptions` |
| `TranscriptList` 全量 `data`、含 `index` 的 `keyExtractor`、`visibleCueRange`、逐词 `Text` 渲染 | `src/ui/TranscriptList.tsx` 的 `TranscriptList`（`FlatList` 的 `data={cues}`、`keyExtractor`、`extraData`、`windowSize={5}`）、`renderTranscriptCue` 与内部 `OriginalTokens`；`src/core/srs.ts` 的 `cueWordTokens`；`src/core/vocabulary.ts` 的 `normalizeWord` / `vocabularyKey` |
| `CueFade` 根据 `visible` 切换 `View` / `CueFadeAnimated` 组件类型导致重挂 | `src/ui/playerChrome.tsx` 的 `CueFade` 与 `CueFadeAnimated`；`app/player.tsx` 的 `onTranscriptViewableItemsChanged` 与 `visibleCueRange` state |
| 进度条 View responder 拖动、`useNativeDriver: false` 的 `seekGrow` 高度动画、横屏 `keepControlsVisible`、松手 `commitPreviewSeek` | `app/player.tsx` 竖屏/横屏进度轨 JSX、`seekGrow` 动画、`setSeekPreviewValue`、`moveSeekDrag`、`commitPreviewSeek`、`seekTo`；`src/ui/usePlayerControls.ts` 的 `usePlayerControls` 与 `keepControlsVisible` |
| 字幕自动滚动定位与多次 `measureInWindow` 硬跳校正 | `app/player.tsx` 中 `activeIndex` 跟随 effect、`scrollTranscriptToActive`、`runCueScroll`、`measureCueTopOffset`、`verifyTranscriptTarget` |
| “更多设置”按钮与弹层动画门控（`setMounted` + 2 帧 RAF）、7 组约 26 个 `SheetRow`、`FontSizeSlider` JS 手势与 `useNativeDriver: false` | `app/player.tsx` 的 `openMainSettings`、`openSheetPanel`、`sheetOverlay`、`setFontSizeForTarget`、`retranslate`；`src/ui/motion.ts` 的 `useSheetTransition`；`src/ui/playerSheets.tsx` 的 `SheetRow`、`SwitchPill`、`FontSizeSlider` |
| 翻译设置页逐字符/逐点击写 `patchSettings`、受控 `Field` 直连 store、1s `setGateTick` | `app/settings/translation.tsx` 的 `TranslationSettingsScreen`、`selectProvider`、`reorderFree` / `reorderPaid`、`updateActiveProfile`、`Field`（内部 `TextInput` 的 `onChangeText`）、`listProviderHealth` 与 `setGateTick` 定时器 |
| `VideoStage` props 与未 memo | `src/ui/VideoStage.tsx` 的 `VideoStage`（`VideoStageProps`）；`app/player.tsx` 传给 `VideoStage` 的 `injectedJavaScript={playerBridgeScript(...)}` |
| 现有可复用的回归测试脚本（`npm test` 自动全部执行） | `scripts/run-tests.mjs`；相关测试：`scripts/test-settings-normalize.mjs`、`scripts/test-settings-sync.mjs`、`scripts/test-cache-keys.mjs`、`scripts/test-translation-cache-key.mjs`、`scripts/test-session-stop-cache.mjs`、`scripts/test-sentence-segmentation.mjs`、`scripts/test-sentence-segmentation-lazy.mjs`、`scripts/test-caption-fetch.mjs`、`scripts/test-caption-status.mjs`、`scripts/test-player-transcript-windowing.mjs`、`scripts/test-player-bridge.mjs`、`scripts/test-player-auto-quality.mjs`、`scripts/test-cache-expiry.mjs` |

---

### 附：写入后代码自检提示（执行文档内方案前必读）

- 本文所有桌面 Node 耗时（如分段 897ms / 362.5ms）与引用比较结果，均基于当前 `dev` HEAD `f7e7635d7fd796534860642c3511e16227d428f6` 本地执行得到。**引用相等性、函数调用次数、组件类型是否切换属于确定性结论；毫秒数与真机掉帧幅度必须通过第 5.2 节方法实测验证。**
- `app/player.tsx` 在排查期间发生过近期重构（组件迁出到 `src/ui/playerSheets.tsx`、`src/ui/TranscriptList.tsx`、`src/ui/playerChrome.tsx` 等），实施任何修改前先读取当前磁盘文件内容，不要依据旧的行号或旧快照定位。
