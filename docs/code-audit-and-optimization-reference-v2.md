# 代码体检与优化参考文档・Kissly mobile（v2，状态随实施更新）

> 体检日期：2026-12-20　基线：分支
> `dev1219`
> @
> `3cedf887`
> （
> `mobile/`
> 源码与
> `a7d15732`
> 相同；
> `app.json`
> version 1.3.17 / versionCode 24，
> `package.json`
> version 1.3.13）　范围：
> `mobile/app`
> 、
> `mobile/src`
> 、
> `mobile/modules`
> 、
> `mobile/plugins`
> 、
> `mobile/app.json`
> 、
> `mobile/scripts/test-*.mjs`
> （审计基线 69 个，当前 86 个）、
> `.github/workflows/mobile.yml`
> 方式：只读静态阅读 + 交叉验证。
> `npx tsc --noEmit`
> 退出码 0；审计基线 69 个
> `node --no-warnings scripts/test-*.mjs`
> 全部 PASS（Node v22.23.2）。
> 本文保留原始审计证据并同步更新每条实施状态；仍为未实施 / 待确认的条目即当前待办。
> 追加审计（2026-12-20）：第 8 节「开关覆盖（K1–K12）」与「设置信息架构（L1–L10）」为第二轮只读审查结果，
> 已通过 B1–B6 全部实施（见 8.5）。第 2/3 节剩余项通过 B7–B9 实施（B9 按用户确认「主页不用保留横屏功能」修复 P2-3），P2-6 按用户确认方案 C 暂不上架、不修改并保留风险记录，O-3 待另行排期，P2-5 / O-5 按用户指令不修改。第 6 节提案 #4「设置 JSON 导入」由 B10 `d93abb5e` 实施；#1 首次付费兜底确认 B11 `82d8e7e7`、#5 缓存统计增强 B12 `0cbacd53`、#6 `kissly://watch` 深链 B13 `d3d390a1`、#8 字幕样式模板 B14 `7348a2f6`、#7 应用内自检页 B15 `5a6354ef`；B16 `6842baab` 补齐字幕解析格式夹具测试，B18 `90f58683` 修复缓存统计三语文案，B19 `4c1693a4` 补齐 #8 字幕颜色与自定义模板保存，B20 `b138085e` 修复字幕颜色四象限对比度与内置模板配色，B21 `19ac1941` 将默认原文改为中等 600 并把自适应白色选项改名「黑白」（86 个脚本全部通过）。#2 已由 B4 实现，#3 已有旧 F-03 实现。证据基线同为
> `3cedf887`
> 。
> 旧文档
> `code-audit-and-optimization-reference.md`
> （v1.3.16）保持原样未改动，其内容已过期，勿作为现状依据。

## 目录



*

1. 结论摘要与项目地图

*

1. Bug 清单（P1 / P2，状态随实施更新）

*

1. 优化建议（性能 / 安全 / 结构）

*

1. 核心专项（字幕解析 / 翻译限流 / 时间轴同步 / 缓存 / 合规）

*

1. 测试缺口

*

1. 新功能提案

*

1. 待真机实测 / 待确认清单

*

1. 开关覆盖与设置信息架构专项（K / L，B1–B6 已实施，见 8.5）



***

## 1. 结论摘要与项目地图

**摘要**：无确认级 P0；P1 共 2 条已全部修复（B7 `320c7573`：429 冷却期重试、手动兜底缓存复用）。P2 共 13 条：已修复 11 条（P2-2 B5、P2-4 B4、P2-1/P2-11/P2-13 B7、P2-7/P2-8/P2-9/P2-10/P2-12 B8、P2-3 B9 `720f03d0`）；剩余 2 条为 **P2-5**（按用户指令不修改）、**P2-6**（按用户确认方案 C：暂不上架，不修改并保留风险记录）。第 8 节 K 类 12 条 / L 类 10 条已通过 B1–B6 全部实施（见 8.5）；第 6 节提案 #4 设置 JSON 导入已由 B10 `d93abb5e` 实施，#1/#5/#6/#7/#8 已由 B11–B15 全部实施，B16 补齐字幕解析夹具测试，B18 修复缓存统计文案，B19 `4c1693a4` 为 #8 增加字幕颜色与自定义模板保存，B20 `b138085e` 优化浅/深主题 × 竖/横屏字幕配色与预览（86 个测试脚本）。



| 区域                    | 规模             | 关键文件                                                                                                                                                   | 职责                                                                                                                                                                     |
| --------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`                | 16 文件 15,096 行 | `player.tsx` 5,953、`subscriptions.tsx` 1,399、`add-subscription.tsx` 1,141、`index.tsx` 1,076、`youtube-account.tsx` 1,071、`channel.tsx` 791、`me.tsx` 480 | expo-router 路由；`_layout.tsx` hydrate→splash→2.5s `pruneExpiredCaches`→`maybeAutoSync`，挂载 `ErrorBoundary + AppAlertHost + YoutubeLoginProbe(enabled={hydrated})`（166 行） |
| `app/settings/`       | 12 文件 5,504 行  | `translation.tsx` 1,186、`subtitle.tsx` 866、`webdav.tsx` 819、`more.tsx` 580、`cache.tsx`                                                                 | 引擎 / AI 配置、字幕显示、WebDAV、检查更新、缓存清理                                                                                                                                       |
| `src/core/`           | 47 文件 8,915 行  | `playerWebScript.ts` 1,682、`sentenceSegmentation.ts` 1,423、`store.ts` 594、`i18n*` 2,076                                                                | 数据层、zustand 5 persist（AsyncStorage）                                                                                                                                    |
| `src/core/translate/` | 21 文件 4,066 行  | `index.ts` 687、`session.ts` 650、`ai.ts` 500、`aiSegmentation.ts` 269、`requestGate.ts` 230、`autoOrder.ts`                                                | 缓存拉齐、批量翻译、限流闸门、懒翻译会话、AI 断句                                                                                                                                             |
| `src/core/youtube/`   | 16 文件 3,097 行  | `parse.ts` 526、`channelVideos.ts` 465、`innertube.ts` 389                                                                                               | Innertube、字幕解析（srv1/srv2/srv3/ttml/json3/vtt）、频道 / 订阅拉取                                                                                                                |
| `src/core/sync/`      | 8 文件 1,903 行   | `index.ts` 588、`progress.ts` 284、`subscriptions.ts` 213、`webdav.ts` 191                                                                                | WebDAV 双向同步                                                                                                                                                            |
| `src/ui/`             | 53 文件 10,294 行 | `PlayerGestureLayer.tsx`、`playerRuntime.tsx`、`VideoStage.tsx`、`youtube-login-probe.tsx`                                                                | 播放器 WebView 运行时、手势层、登录探测                                                                                                                                               |
| `src/hooks/`          | 3 文件 1,193 行   | —                                                                                                                                                      | 播放 / 字幕 hooks                                                                                                                                                          |
| `modules/`+`plugins/` | 4 文件 340 行     | `withSplitView`、系统翻译模块                                                                                                                                 | 分屏 / 画中画、系统翻译原生桥                                                                                                                                                       |
| `scripts/`            | 80 文件 7,896+ 行  | `test-*.mjs`                                                                                                                                           | CI 跑 `npm run typecheck` + 逐文件 node 测试；本地新增 `npm test` / `npm run lint`                                                                |

技术栈：Expo SDK 58.0.26 / RN 0.88.1 / React 19.3 / TS 6.0 strict /expo-router/zustand 5 /react-native-webview 14 /reanimated 4.7 /gesture-handler 3.3 / AsyncStorage + SecureStore。B1–B9 均已提交于 `dev1219`（B7 `320c7573`，B8 `cc04f767`，B9 `720f03d0` + `1a40228f`），B10 设置 JSON 导入提交为 `d93abb5e`，B11–B16 分别为 `82d8e7e7`、`0cbacd53`、`d3d390a1`、`7348a2f6`、`5a6354ef`、`6842baab`，B17 为 `ddd3d4c9`（`npm test` 86/86）；工作区仅保留用户自有 `mobile/docs/local-debug.md` 修改、`manual-device-test-checklist.md` 删除与未跟踪的本文档。



***

## 2. Bug 清单

状态说明：条目原始审计基线均为**未修复**，各条「状态」已按 B1–B17 实施结果滚动更新（见 8.5）。置信度标注为「确认」（代码路径闭合）或「疑似」（依赖运行环境 / 真机 / 外部口径）。

### P0

**无。**

### P1

#### P1-1｜Provider 内部重试在 429 冷却期重新排队，回退最长延迟 30 秒



* 状态：已修复（B7，commit `320c7573`）　结论：**确认**　置信度：**高**

* 位置：`src/core/translate/google.ts:68-91`、`src/core/translate/microsoft.ts:45-96`、`src/core/translate/requestGate.ts:29, 66-75, 119-155`、`src/core/translate/index.ts:242-254`

* 代码证据：


  * `google.ts:69` `await withProviderGate('google', async () => {...})`；`74-78` 非 2xx 抛 `TranslateError`；`87-89` `if (attempt === 0 && !nonRetryable) { await wait(TRANSLATE_RETRY_DELAY_MS); continue; }`—— 间隔 300ms 后再次进入 `withProviderGate`。

  * `microsoft.ts:45, 93-95` 同构。

  * `requestGate.ts:29` `MAX_COOLDOWN_MS = 30000`；`66-75` pump 在冷却期内挂起 waiters，等到 `cooldownUntil` 才放行；`119-155` 把 429 转为冷却（读 `Retry-After` 或默认 2–5 秒，封顶 30 秒）。

  * `index.ts:242-254` 上层 `planProviderAttempts` + `isProviderCoolingDown`（`requestGate.ts:197-202`）会跳过冷却中的引擎立即切下一家。

* 影响：google /microsoft 返回 429 后，内部第 2 次 attempt 会在闸门排队等满冷却（3–5 秒，带 `Retry-After` 最长 30 秒）再发一次、再 429，才轮到 google2 / 付费引擎。首屏字幕在限流时卡 5–30 秒，与上层设计意图相反。

* 修复方向：provider 内 429 不再重走 gate——429 直接抛出交给 `buildProviderChain`，或 gate 对冷却中的重试快速拒绝而非排队。补 fake timer 测试断言「429 后首个回退请求 ≤1s 发出」。

#### P1-2｜手动免费引擎触发付费兜底后，译文缓存下次打开无法命中，重复付费



* 状态：已修复（B7，commit `320c7573`）　结论：**确认**　置信度：**中高**

* 位置：`src/core/translate/session.ts:249-262, 307-317`、`src/core/translate/autoOrder.ts:86-95`、`src/core/translate/index.ts:451-460`（旧 `translateCueList` 路径同构）

* 代码证据：


  * `autoOrder.ts:91-95`：手动模式（`provider !== 'auto'`）且为免费引擎时返回 `[settings.provider, ...paid]`（`autoFallbackDeepSeek` 开启时含 deepseek 等付费引擎）。

  * `session.ts:259-262` `loadCacheKeys()`：非 auto 模式只读 `[settings.provider]` 一个键。

  * `session.ts:315` `saveSnapshot` 用 `cacheKeyList(actualProvider)`；`249-252` 非 auto 模式只返回 `actualProvider` 键。

* 影响：手动选 google/microsoft，失败后兜底到 deepseek 产生的译文，只保存在 deepseek 键下；下次打开视频起始 `provider = settings.provider = google`，只查 google 键 → 未命中 → 重翻 → google 再失败 → 再次付费。同一集重看每次都花钱。

* 修复方向：手动免费引擎的兜底写缓存时同时写 `settings.provider` 与 `actualProvider` 两个键；或 `loadCacheKeys` 在非 auto 模式也纳入 `buildProviderChain(settings)` 中的付费键（避免污染其它付费引擎键）。补 session 级往返测试。

### P2

#### P2-1｜停止 / 暂停后，冷却等待与排队中的批次仍会走完并发出付费请求



* 状态：已修复（B7，commit `320c7573`）　结论：**确认**　置信度：**高**

* 位置：`src/core/translate/index.ts:242-243`、`src/core/translate/session.ts:411-448`

* 证据：`index.ts:243` `await wait(plan.waitMs)` 无取消检查；`runTask` 调用 `translateTexts` 未传取消信号。`session.ts:442-448` 仅保证结果返回后写回缓存，不能阻止请求发出。

* 影响：拖进度条、退出播放页时，已排队的批次在 1–30 秒后仍会真实请求引擎，产生无用的外部调用 / 付费 token。

* 修复方向：`translateTexts` 增加 `shouldStop` 或 `AbortSignal`，在 `wait` 前后与 `translateBatch` 前检查；`session.stop()` 清空队列并中断等待。

#### P2-2｜「清除全部缓存」不清内存缓存，旧标题缓存会被节流写回



* 状态：已修复（B5，commit `cb768b7f`）　结论：**确认**　置信度：**高**

* 位置：`app/settings/cache.tsx:56, 79`、`src/core/cacheStats.ts:84-115`、`src/core/appCache.ts:11-17`、`src/core/translate/index.ts:94, 123, 672`

* 证据：`cacheStats.ts:84-115` 的 `clearAllCacheCategories` / `clearCacheCategory` 只做 `AsyncStorage.multiRemove`；对照 `appCache.ts:11-17` 的 `clearGlobalCaches` 会调 `resetTranslationCacheMemory()`、`clearChannelVideoCache()`、`clearFeedMemoryCache()`。`translate/index.ts:94` 的节流保存会把内存 `titleCache` 写回磁盘，123 行才重置内存。

* 影响：点清除后内存中的 `titleCache`、频道视频缓存、Feed 缓存仍在；下一次 flush 把旧标题缓存重新写回，用户感觉清不干净。

* 修复方向：抽 `resetMemoryCaches()` 供 `cacheStats.ts` 两个清理函数复用；`GLOBAL_CACHE_PREFIXES` 与 `CACHE_CATEGORIES` 合并为单一来源。

#### P2-3｜Android 退出播放页调用 `unlockAsync()`，配合 `orientation:"default"` 主页可横屏



* 状态：已修复（B9，commit `720f03d0` + `1a40228f`；用户确认「主页不用保留横屏功能」）　结论：**确认**　置信度：**高**

* 位置：`app/player.tsx:1926-1938, 2007-2017`、`app.json:6`

* 证据：卸载 cleanup 中 iOS 锁 `PORTRAIT_UP`，Android 分支 `ScreenOrientation.unlockAsync()`（1934-1936）；`leavePlayer`（2007-2017）只处理 iOS；`app.json:6` `"orientation": "default"`。

* 影响：Android 从播放页返回后，开启系统自动旋转时首页 / 订阅 / 频道页会跟着横屏。

* 修复方向：需先与用户确认 Android 是否要保留横屏能力（旧用户反馈曾要求 Android 保持现状）；若要修，Android 分支同样锁 `PORTRAIT_UP`，或 `app.json` 改 `portrait` 再仅在播放页 `unlockAsync`。**同步修改** `scripts/test-player-orientation.mjs:15-23` 中固化「Android unlockAsync 且全文件仅 1 处」的正则断言。

* 实施说明（B9）：用户确认主页不保留横屏，采用「播放页内仍可锁横屏、其余页面全局竖屏」方案；`player.tsx` 卸载 cleanup 与 `leavePlayer` 移除 `Platform.OS === 'ios'` 分支并删除 Android `unlockAsync()`；`_layout.tsx` 启动时非 web 平台即 `lockAsync(PORTRAIT_UP)`，覆盖冷启动/主页；`app.json` 保持 `orientation: "default"` 以保留 iOS 播放页横屏能力。`test-player-orientation.mjs` 已改为断言双端锁竖屏、无 `unlockAsync`、返回按钮走 `leavePlayer`、根布局启动锁竖屏。

#### P2-4｜启用 AI 断句后，打开视频即自动调用已保存的付费 AI Key，无确认



* 状态：已修复（B4，commit `8a268889`）　结论：**确认**　置信度：**高**

* 位置：`src/core/translate/aiSegmentation.ts:53-106, 214-237, 271-288`、`app/player.tsx:651-678`

* 证据：`availableAiConfigs` 按 `settings.provider → autoPaidOrder → 其余有 key 的 AI 引擎`（deepseek/siliconflow/openrouter/openai）自动挑选；`player.tsx:651-678` 当 `sentenceMode === 'ai'` 直接调用，无提示；按批（≤12 句 / 请求）并写 `ai-seg:v1` 缓存。

* 影响：只为翻译配了 Key 的用户，在字幕设置试一次 AI 断句后，每个新视频都会后台产生付费调用，账单难归因。

* 修复方向：AI 断句仅用用户明确选择的 provider；首次开启弹一次确认（含预计请求数）；或复用同一个「付费引擎」总开关。

#### P2-5｜账号登录 WebView 边界过宽：`originWhitelist=['*']`、消息不验源、非白名单 URL 任意 scheme 直接外跳



* 状态：不修改（按用户明确指令「P2-5 不修改」）　结论：**确认**　置信度：**高**

* 位置：`app/youtube-account.tsx:734, 743, 788-795, 631-681`；对照已收紧的播放器 `src/ui/playerRuntime.tsx:44-62`、`app/player.tsx:3220-3234`

* 证据：


  * `734` `originWhitelist={['*']}`；`743` `javaScriptCanOpenWindowsAutomatically` 开启；

  * `631-681` `onMessage` 未校验 `nativeEvent.url` 主机（播放器侧 `player.tsx:2546` 有校验）；

  * `788-795` 对非白名单 URL 直接 `Linking.openURL(url)`，未限制 scheme（`intent://`、`javascript:`、自定义 scheme 均可触发外跳）；

  * 探测白名单 `src/ui/youtube-login-probe-url.ts:1-8` 含 `googleusercontent.com`、`ggpht.com`、`google.com` 等整域。

* 影响：登录过程中重定向 / 页面脚本可让 App 打开任意外部链接（钓鱼、深链唤起），消息通道可被任意来源页面冒充。

* 修复方向：登录 WebView 复用播放器 `WATCH_ALLOWED_HOSTS + allowedWatchHost`；`onMessage` 校验来源；外跳仅放行 `https:` 且命中白名单。

#### P2-6｜隐藏登录探测 WebView（opacity 0 离屏加载），无用户告知



* 状态：不修改（用户确认方案 C：暂不上架 APP，保留现状并记录审核风险）　结论：**疑似**（代码路径确认；商店审核口径未查证）　置信度：**中**

* 位置：`src/ui/youtube-login-probe.tsx:68-156`、`app/_layout.tsx:166`、`src/ui/youtube-login-probe-url.ts:1-8`

* 证据：`opacity: 0` 离屏加载 `m.youtube.com/feed/channels`，共享 cookie 判断登录态，挂载于根布局；无用户告知或开关。

* 影响：隐私合规属「未告知的后台网页请求」；App Store 对离屏 / 透明 WebView 的静态扫描口径存在拒审风险（未核实规则原文，标疑似）。

* 修复方向：在隐私说明与首次启动中披露；或改为用户点「检测登录状态」时显式加载。

#### P2-7｜更新包校验 fail-open，文件名清洗不拦 `..` 与空名



* 状态：已修复（B8，commit `cc04f767`）　结论：**确认**　置信度：**高**

* 位置：`app/settings/more.tsx:280-297`、`src/core/updateCache.ts:30-33`、`src/core/updateIntegrity.ts:16-74`

* 证据：`more.tsx:280-297` 仅当 `release.sha256` 存在时校验，缺失直接安装；`updateCache.ts:30-33` `safeUpdateFileName` 只替换斜杠，未拦 `..`、`../`、空名。

* 影响：Release 被篡改或漏发 `sha256` 资产时，App 无校验安装任意 APK。

* 修复方向：`sha256` 缺失默认拒绝并提示（或至少 HTTPS + 官方域名 + 大小校验 + 明确警告）；文件名用 `basename` 语义并拒绝 `.`、`..`、空串、不可见字符。**需先确认当前 GitHub Release 是否都带&#x20;**`sha256`**&#x20;资产**。

#### P2-8｜`getVideoMeta` 顺序尝试 4 个客户端、每个 15 秒超时，最坏 60 秒才报错



* 状态：已修复（B8，commit `cc04f767`）　结论：**确认**　置信度：**高**

* 位置：`src/core/youtube/innertube.ts:148-151, 170, 184-188`

* 证据：`for (const client of CLIENTS)` 逐个 `await httpJson(..., { timeoutMs: 15000 })`，无总 deadline。

* 影响：地区受限 / 网络被拦时，播放页要等约 60 秒骨架屏才变错误态，叠加 P1-1 更久。

* 修复方向：总 deadline 25–30 秒；或前两个客户端并发、后两个兜底；单项超时降到 8–10 秒。

#### P2-9｜手势层「先点左右区，再点中间区」触发两次 `onTap`，控件闪一下



* 状态：已修复（B8，commit `cc04f767`）　结论：**确认**（代码路径）／真机视觉表现待确认　置信度：**高**

* 位置：`src/ui/PlayerGestureLayer.tsx:104-129`

* 证据：左 / 右区单击走 `124 clearTap(); 125 tapTimerRef.current = setTimeout(() => onTap(...), 260)`；260ms 内再点中间区，`120-122` 行 `if (!gestureEnabled || side === 'center') { onTap(...); return; }` 未调用 `clearTap()`，旧定时器到期再触发一次 `onTap`。左→右已走 124 行清理（正常），同侧 320ms 内为双击 seek（正常）。

* 修复方向：`handleEnd` 开头或 120 行分支前统一 `clearTap()`，仅非 center 延迟分支再设新定时器。

#### P2-10｜`package.json` 与 `app.json` 版本号不一致



* 状态：已修复（B8，commit `cc04f767`）　结论：**确认**　置信度：**高**

* 位置：`mobile/package.json:3`（`1.3.13`） vs `mobile/app.json:5`（`1.3.17`）

* 修复方向：`app.config.ts` 从 `package.json` 读取版本号，单一来源。

#### P2-11｜OpenAI 兼容 `baseUrl` 无协议校验，可填明文 `http://`



* 状态：已修复（B7，commit `320c7573`）　结论：**确认**（代码路径）／实际可达性受 iOS ATS 与 Android 9+ 明文策略限制　置信度：**高**

* 位置：`app/settings/translation.tsx:688`、`src/core/translate/ai.ts:379-388`

* 影响：填 `http://` 时 API Key 与内容明文发出（多数环境会直接失败且难排查）。

* 修复方向：保存时校验 `https://`（回环豁免 + 明确警告）。

#### P2-12｜生词导出 CSV/Anki 残留于 `cacheDirectory` 不清理



* 状态：已修复（B8，commit `cc04f767`；覆盖生词本/订阅/导出设置页）　结论：**确认**　置信度：**高**

* 位置：`app/vocabulary.tsx:130-136`

* 影响：含生词与例句的导出文件留在缓存目录，隐私最小化不彻底。

* 修复方向：分享完成后删除临时文件。

#### P2-13｜死代码与一致性：`updateSubscription` 无调用方



* 状态：已修复（B7，commit `320c7573`）　结论：**确认**　置信度：**高**

* 位置：`src/core/store.ts:247-252`

* 说明：`updateSubscription` 无调用方且不更新 `subscriptionOrderUpdatedAt`，后续若复用会踩订阅排序同步坑，建议删除；另 `package.json` 无 lint 脚本。



***

## 3. 优化建议（性能 / 安全 / 结构）



| #    | 方向 | 内容                                                                                                                                                      | 收益                               | 成本       | 风险 / 改动面                                           |
| ---- | -- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | -------- | -------------------------------------------------- |
| O-1  | 性能 | 按 P1-1 改造：429 不排队、交上层换引擎                                                                                                                                | 限流时首屏译文 5–30s → <1s              | 低（3 文件）  | 低；同步 `test-request-gate.mjs` / `test-ai-retry.mjs` |
| O-2  | 性能 | 按 P2-8 加总超时 + 前两客户端并发                                                                                                                                   | 弱网报错 60s → \~25s                 | 低        | 低；注意各客户端返回结构差异已由 `extractPlaybackContext` 兜底       |
| O-3  | 性能 | 拆分 `player.tsx`（5,953 行）：字幕进度（`onProgress` 每 300ms 新对象）下放到独立 Context / 子组件 + `React.memo`，抽 `useSubtitleSession`、`usePlayerOrientation`、`useSleepTimer` | 减少 40+ `useMemo` 随进度重算，大字幕列表更少掉帧 | 中（1–2 天） | 中；播放页回归面大，分批搬不改逻辑，双端真机验收；**暂缓未实施**：`test-player-orientation.mjs` 依赖 `player.tsx` 源码正则断言，且自动连续开发无法完成双端真机回归，保留为单独排期 |
| O-4  | 性能 | `flushTitleCacheSave` 只写 dirty 项，不全量 `titleCache`                                                                                                       | 减少 AsyncStorage 大 JSON 写入        | 低        | 低                                                  |
| O-5  | 安全 | 按 P2-5 收紧账号登录 WebView（白名单 + 验源 + scheme 限制）                                                                                                             | 消除任意外跳与消息冒充                      | 低        | 中；登录流程需真机回归                                        |
| O-6  | 安全 | 按 P2-7 更新校验 fail-closed + 文件名白名单                                                                                                                        | 关闭无校验安装路径                        | 低        | 需先确认 Release 资产含 `sha256`                          |
| O-7  | 安全 | 按 P2-11 校验 `baseUrl` https                                                                                                                              | 消除明文与吊销风险                        | 低 / 中    | 低                                                  |
| O-8  | 结构 | 抽 `resetMemoryCaches()` 单一入口（P2-2）；`GLOBAL_CACHE_PREFIXES` 与 `CACHE_CATEGORIES` 合并一份带分类标签的表                                                             | 清缓存行为一致，消除双表漂移                   | 低        | 低                                                  |
| O-9  | 结构 | 按 P1-2 手动兜底双键写缓存 + 往返测试                                                                                                                                 | 消除重复付费                           | 低        | 低                                                  |
| O-10 | 结构 | 清理死代码 `updateSubscription`；删除 `LAZY_TRANSLATION_ENABLED=false` 旧播放器 `translateCueList` 分支                                          | 减少两套并存逻辑                         | 低        | 低；B17 已移除播放器死分支与配置常量，`translateCueList` helper 保留供既有调度测试 |
| O-11 | 结构 | `app.config.ts` 从 `package.json` 读版本号（P2-10）；`package.json` 增加 `"test"` 与 `"lint"` 脚本                                                                   | 版本可追溯、本地可一键跑                     | 低        | 低                                                  |

**实施状态（2026-12-20）**：O-1 / O-2 / O-4 / O-6 / O-7 / O-8 / O-9 / O-10 / O-11 已实施（O-1/O-4/O-7/O-9 B7 `320c7573`；O-2/O-6/O-11 B8 `cc04f767`；O-8 B5 `cb768b7f`；O-10 的 `updateSubscription` B7 删除、旧播放器 `LAZY_TRANSLATION_ENABLED=false` 回退分支与配置常量 B17 `ddd3d4c9` 删除，`translateCueList` helper 保留供既有调度测试）。O-3（拆分 `player.tsx`）未实施，按用户要求留到最后单独排期并双端真机回归。O-5 按用户指令随 P2-5 不修改。



***

## 4. 核心专项

### 4.1 字幕解析



* 链路：`innertube.ts` 取 captionTracks → 注入脚本 `playerWebScript.ts` 拉 `timedtext` → `parse.ts` 解析（srv1/srv2/srv3/ttml/json3/vtt）→ cues。

* 现状：纯函数实现，行为测试覆盖较好；未发现确定解析 Bug。

* 待改进：① 缺真实样本 fixture（普通英文、自动生成滚动英文、中日双语、带序号 / BOM/CRLF 的 VTT、TTML），建议真机抓取固化；**B16 已补代表性格式夹具单测（`test-subtitle-parser-fixtures.mjs`），仍缺 YouTube 真机抓包样本**；② 合并重叠 cue 会把滚动字幕拉成长块、丢失逐行推进节奏（已知取舍，建议实测确认是否需要按行保留）；③ cue 位置 / 样式在解析阶段被丢弃，字幕固定底部，与 YouTube 原位置不一致。

### 4.2 翻译限流



* 机制：`requestGate.ts` 每 provider 独立闸门 `maxInFlight=2`、默认冷却 2–5s、`MAX_COOLDOWN_MS=30000`、读 `Retry-After`；上层 `planProviderAttempts`（`index.ts:242-254`）建计划时跳过已冷却引擎；AI 引擎不走 gate，靠自身重试（`ai.ts:105`）。B7 后 google/microsoft 遇到 4xx（含 429）只请求 1 次即抛出，不再在冷却期内部二次排队；等待冷却与重试均支持 `shouldStop` 中断。

* 常量（`translate/config.ts`）：免费前 / 后台批 6/12、AI 12/18、`TRANSLATE_CONCURRENCY=2`、`TRANSLATE_RETRY_DELAY_MS=2000`、`AUTO_COMPLETE_ENABLED=true`；B17 已移除 `LAZY_TRANSLATION_ENABLED`。

* 已解决：**P1-1**、**P2-1**、**P1-2**（均为 B7 `320c7573`）；回归：`test-rate-limit-fallback.mjs`、`test-translate-cooldown-skip.mjs`、`test-session-stop-cache.mjs` 通过。

### 4.3 时间轴同步



* 机制：注入脚本上报进度 → `onProgress` 节流 300ms（`PROGRESS_THROTTLE_MS`）→ `player.tsx:1960-1980` 同步播放状态；anchor 每 1000ms 落盘（`ANCHOR_THROTTLE_MS`）；翻译窗口 `WINDOW_BEFORE_SEC=15 / WINDOW_AHEAD_SEC=120 / WINDOW_MAX_CUES=40`，`SEEK_JUMP_SEC=10` 触发重排；广告状态切换重置锚点；退后台由 `_layout.tsx:110-123` flush 标题 / 进度；`player.tsx:1431-1467` 每 15s `recordHistory`。

* 现状：时间基准单一，节流合理，未发现确认级错位 Bug。

* 风险：① 进程被杀最多丢约 15s 进度（可接受）；② 横屏手势、横屏字幕位置控件为新增 UI，无自动化覆盖，需真机回归。

### 4.4 缓存



* 结构：AsyncStorage 前缀命名空间（`cacheKeys.ts`）+ `cacheStats.ts` 分类统计 + `appCache.ts` 全局清理 + 翻译层节流写（3000ms）+ 字幕缓存 TTL 30 天（`CUE_CACHE_TTL_MS`）+ 启动后 2.5s `pruneExpiredCaches`。

* 已解决：**P2-2 / O-8**（B5 `cb768b7f`：统一内存缓存清理、前缀表单一来源）、**P1-2 / O-9**（B7：手动兜底双键写缓存与读链统一）、**O-4**（B7：标题缓存逐项 key 存储并只写 dirty 项，旧 `title-cache` 单表首次加载自动迁移后删除）。回归：`test-b5-cache-memory.mjs`、`test-cache-keys.mjs`、`test-title-cache-debounce.mjs`、`test-storage-write-failure.mjs` 通过。

### 4.5 合规



| 项           | 状态   | 说明                                                                                      |
| ----------- | ---- | --------------------------------------------------------------------------------------- |
| API Key 存储  | 合规   | 各引擎 Key 走 `expo-secure-store`（`credentials.ts`）                                         |
| 隐藏 WebView  | 不修改  | P2-6 登录探测 `opacity: 0` 无告知；用户确认暂不上架、按方案 C 保留现状并记录审核风险                                       |
| WebView 边界  | 不修改  | P2-5 账号登录页全放开；按用户明确指令不修改                                                                            |
| 更新完整性       | 已修复  | P2-7 / O-6 B8 `cc04f767`：缺失/非法 SHA256 fail-closed + 文件名防穿越；`.github/workflows/mobile.yml` 发布说明含 SHA256 校验值 |
| 临时文件        | 已修复  | P2-12 B8 `cc04f767`：生词本 / 订阅 / 导出设置页分享后删除 `cacheDirectory` 临时文件                                         |
| 权限          | 最小   | `app.json` plugins 仅 `expo-secure-store` + `withSplitView`，未见相机 / 麦克风权限；scheme `kissly` |
| WebDAV 回环豁免 | 有意设计 | `webdavProfileModel.ts:23-48` 允许 [localhost](https://localhost) 回环，建议文档说明并保留            |



***

## 5. 测试缺口

现状：86 个 `scripts/test-*.mjs`，其中部分仍用 `readFileSync` 读源码做正则 / 切片断言，只能证明源码文本，不能证明运行行为；B9 已把 `test-player-orientation.mjs` 中固化旧 Android `unlockAsync()` 行为的断言更新为「双端锁竖屏 + 无 unlockAsync + 返回走 leavePlayer」。B7–B8 新增 6 个测试文件（`test-rate-limit-fallback.mjs`、`test-video-meta-timeout.mjs`、`test-player-gesture-tap.mjs`、`test-version-config.mjs`、`test-export-cleanup.mjs`、`run-tests.mjs` 聚合入口），并扩充了 AI 重试、会话停止缓存、标题缓存、更新校验、存储写入失败、OpenAI 配置等行为断言；B10 新增 `test-settings-import.mjs`（9 条断言，覆盖过滤未知键、清空 WebDAV 密码、非法/超大文件、原型污染、归一化与导出页接线）；B11–B15 新增 `test-paid-fallback-confirm.mjs`、`test-cache-stats.mjs`、`test-deep-link-watch.mjs`、`test-subtitle-templates.mjs`、`test-self-check.mjs`；B16 新增 `test-subtitle-parser-fixtures.mjs`（BOM/CRLF、序号、双语、滚动 VTT、TTML、自动识别）。



| 模块                | 现有覆盖                        | 缺口                                                                                |
| ----------------- | --------------------------- | --------------------------------------------------------------------------------- |
| 字幕解析              | 行为测试（纯函数）+ B16 格式夹具                   | 已补 BOM/CRLF、序号行、双语、滚动 VTT、TTML 与自动识别（`test-subtitle-parser-fixtures.mjs`）；仍缺真机抓包真实 YouTube 样本 |
| requestGate / 限流  | 单门测试、冷却跳过、AI 重试、429 快速回退  | 已补 P1-1 组合用例（`test-rate-limit-fallback.mjs`）与 P2-1 取消语义（`test-translate-cooldown-skip.mjs`）；缺真实代理限流端到端 |
| translate session | 停止后缓存写回、停止中断重试、手动兜底往返缓存 | 已补 P1-2 / P2-1（`test-session-stop-cache.mjs`）；缺真实付费引擎账单核对                                        |
| 缓存清理              | 过期清理、统一内存清理、标题缓存逐项迁移       | 已补 P2-2 / O-4 / O-8（`test-b5-cache-memory.mjs`、`test-title-cache-debounce.mjs`、`test-storage-write-failure.mjs`） |
| 更新校验              | 哈希纯函数、文件名清洗、fail-closed 源码断言 | 已补 P2-7 / O-6（`test-update-integrity.mjs`）；缺真实 Release APK 下载安装端到端（需真机）                         |
| 账号登录 WebView      | 无                           | P2-5 按用户指令不修改；`onMessage` 来源校验、外跳 scheme 白名单纯函数测试仍缺                               |
| 播放器手势             | 点击决策纯函数（`test-player-gesture-tap.mjs`） | 已补 P2-9 逻辑测试；缺真机手感 / 闪烁视觉验证                                         |
| 播放器方向             | 源码断言（B9 已更新）                 | 双端退出播放页锁竖屏断言已补；仍缺设备旋转真机回归 |
| 组件 /hooks/e2e     | 0                           | 无 React 组件测试、无 Detox/Maestro 真机自动化                                                |
| 第 8 节 K/L 项（新增）   | 已有对应批次纯函数测试（B1–B6）           | 部分仍依赖源码断言；缺双端真机 / 组件级覆盖 |
| CI                | typecheck + 86 脚本           | 本地新增 `npm run lint` / `npm test`；CI 仍缺依赖审计、双端构建烟测                                                              |

建议优先级：① 补字幕解析真实样本 fixture；② 补 React 组件 / 真机自动化冒烟；③ 为更新下载安装、导出分享补 Android 真机手工回归清单；④ P2-6 决策后补对应告知/交互测试。



***

## 6. 新功能提案（按重要程度）

状态：按条滚动更新。**已实施全部 8 项**：#1 首次付费兜底确认（B11 `82d8e7e7`，新增 `paidFallbackConfirmed` 设置与 `confirmPaidFallback` 回调，会话内取消不重复弹窗）；#2 已由 B4/K7 的 `resolveSegmentationProvider` 实现；#3 已由旧 F-03（`src/core/subtitleExport.ts` + player 导出面板）实现；#4 设置 JSON 导入（B10 `d93abb5e`，`app/settings/export.tsx` 新增导入入口，`src/core/settingsImport.ts` 校验格式、过滤未知键并强制清空 WebDAV 密码，API Key 与当前 WebDAV 密码保持不变）；#5 缓存统计增强（B12 `0cbacd53`，`cacheStats.ts` 统计已缓存字幕行数与预估节省调用次数并在缓存页展示）；#6 `kissly://watch?v=` 深链（B13 `d3d390a1`，`app/watch.tsx` 转发 `/player`，兼容 `videoId` / `title` / `startAt`）；#7 应用内自检页（B15 `5a6354ef`，方向锁、登录探测白名单、存储读写、WebDAV 连通性、更新源检查，入口在更多设置）；#8 字幕样式模板（B14 `7348a2f6`，`subtitleTemplates.ts` 四套模板与字幕设置页卡片，覆盖字号 / 背景 / 模式 / 字体 / 字重 / 横屏位置；B19 `4c1693a4` 扩展：`SubtitlePrefs` 新增原文/译文颜色 `auto`+五色，四套内置模板带颜色，player 横屏叠加/逐句稿/精听接入颜色；新增最多 8 个自定义模板的保存、套用、删除与三语文案；B20 `b138085e` 修正配色：五色按浅色竖屏/深色竖屏/视频叠加三档解析并校验对比度，精简/影院/专注模板重排，设置页预览按主题与横屏视频真实场景渲染并自适应大字号高度）。

**P1（直接解决已发现的成本 / 合规问题，成本低）**



1. **付费引擎兜底总开关 + 首次付费确认**：设置项「允许免费引擎失败时使用付费引擎」，首次兜底弹确认；同时覆盖 P1-2 与 P2-4。改动：设置项 + `buildProviderChain` + 提示层。

2. **AI 断句 Provider 绑定**：断句固定使用用户明确选择的 AI 引擎，不再按 `availableAiConfigs` 顺序自动挑选。

**P2（体验 / 迁移价值）**

3\. **字幕导出（双语 SRT / 纯译文 SRT）**：复用本地 cues 与译文缓存，不额外请求；可离线保存，作为重复付费的兜底。

4\. **设置导出 / 导入 JSON**：便于换机与 WebDAV 同步排障（API Key 不导出或仅导出脱敏占位）。

5\. **缓存统计增强**：在现有分类大小面板上增加「已缓存字幕条数 / 预估节省调用次数」。

6\. **Deep Link 打开视频**：`kissly://watch?v=<id>` 直达播放页（分享与自动化测试用）。

**P3（长期）**

7\. **应用内真机自检页**：一键跑方向锁、登录探测、WebDAV 连通性、更新源校验，降低发版人工回归成本。

8\. **字幕样式模板**：横屏字幕位置控件已存在，扩展为字号 / 背景 / 颜色模板保存（纯样式，用户自测）。



***

## 7. 待真机实测 / 待确认清单



| 项                            | 原因                            | 验证方式                                   |
| ---------------------------- | ----------------------------- | -------------------------------------- |
| P1-1 429 回退时延                | 代码已修复（B7），未接真实限流                 | 代理返回 429，真机观察回退耗时                      |
| P2-3 Android 主页横屏            | 用户确认不保留主页横屏，代码已修复（B9），Android 真机已验证（2410DPN6CC / `b12d7be2`） | 冷启动主页竖屏；强制横屏主页保持竖屏；播放页全屏退出后主页恢复竖屏 |
| P2-9 手势单击控件闪烁                | 代码已修复（B8），视觉需手感                  | 真机快速点左区再点中间区                           |
| P1-2 重看同集是否重复付费              | 代码已修复（B7），需真实付费引擎与失败场景                  | 手动 google + 断网 / 限流 → 兜底 → 重开同视频看日志    |
| P2-6 隐藏探测 WebView | 用户确认方案 C：暂不上架，不修改 | 无需真机验证；未来若准备上架再核对当时商店政策 |
| P2-7 Release 是否带 `sha256` 资产 | 代码已按 fail-closed 实施（B8），发布流程需持续保证 | 查看 GitHub Release 资产；缺校验值时下载应被取消        |
| P2-8 弱网视频信息超时                 | 代码已修复（B8），需真实弱网/受限网络            | 弱网打开播放页，确认约 25s 内报错而非 60s             |
| P2-10 版本号与 Debug 包重打            | `app.config.ts` 已接管版本（B8），属原生配置改动 | 重打 Debug 包确认版本显示一致                     |
| P2-11 OpenAI Base URL            | 代码已修复（B7），需双端输入非法/回环地址        | 设置页填 http 非回环应拒绝保存，https 与 127.0.0.1 可保存 |
| P2-12 导出临时文件清理                | 代码已修复（B8），需系统分享面板真机回归          | 生词/订阅/设置导出后检查 cache 目录不再残留              |
| K1 非简体界面错误态                  | 需切界面语言确认真实渲染                  | 界面语言切 English → 打开播放页看骨架、无字幕、断网失败提示    |
| K4 横屏位置与设置页冲突                | 需真机确认当前表现                     | 横屏滑杆调到中间 → 回设置页看选中态 → 再点顶部确认是否重置       |
| P2-5 登录 WebView                | 按用户指令不修改，不做真机验证                | —                                      |
| B10 设置 JSON 导入入口 | Android 真机已核对导出与导入页展示「导入应用设置」入口；实际系统文件选择流程未走完 | 后续可在真机选 `kissly-settings.json` 验证确认弹窗与恢复 |
| B11 首次付费兜底确认 | 需真实付费引擎失败场景，本机无对应网络/引擎条件 | 断网/限流触发付费兜底时观察首次确认弹窗，取消不重复弹、确认后持久化 |
| B12 缓存统计 | Android 真机已通过（2410DPN6CC）：缓存页显示「已缓存字幕 0 条，预计节省 0 次翻译调用」；验收时发现并修复 `cache.cueUsage` 缺三语文案（B18） | 产生真实字幕缓存后复核条数与预计节省数 |
| B13 `kissly://watch?v=` 深链 | Android 真机已通过路由：深链打开播放页（视频号 dQw4w9WgXcQ），页面无崩溃；因本机连不上 YouTube 字幕加载失败 | 有可用网络/VPN 时确认视频信息与字幕正常加载 |
| B14 字幕样式模板 | Android 真机已核对：样式模板 4 张卡片显示正常，点击「精简」后选中态与 18px 字体生效，已恢复「默认」20px；纯视觉主观效果用户自测 | 用户按偏好确认视觉 |
| B15 应用内自检页 | Android 真机已通过（2410DPN6CC）：自检页自动运行，方向锁、登录探测白名单、本地存储读写、更新源 4 项通过；WebDAV 未启用按预期跳过 | 启用 WebDAV 后复核连通性项 |
| B17 旧翻译回退分支移除 | 代码静态验证与全部测试通过；Android 真机打开播放页未崩溃，但当前网络无法加载 YouTube 字幕，翻译链路未实际跑通 | 有可用网络/VPN 时加载带字幕视频确认翻译与缓存正常 |
| B19 字幕颜色与自定义模板 | Android 真机已通过（2410DPN6CC）：原文选暖黄、译文选天蓝后预览即时变色；保存「我的模板 1」出现选中卡片与双色圆点；切换「默认」恢复白色后点自定义模板恢复双色；删除模板弹确认框，确认后列表清空且当前样式不变；已恢复默认样式 | iOS 未真机验证 |
| B19 播放器实际字幕 | Android 真机有网复核通过（2410DPN6CC，YouTube 视频 UF8uR6Z6KLc 含在线字幕与翻译）：浅色/深色竖屏逐句稿与横屏叠加字幕颜色清晰，播放器已恢复默认模板与浅色竖屏 | iOS 未真机验证 |
| B20 字幕四象限配色与模板重做 | Android 真机已通过（2410DPN6CC）：浅色/深色 × 竖屏/横屏设置预览与真实播放器均验证；影院模板浅色竖屏原文深墨+译文深琥珀、深色白+暖黄，横屏视频白+暖黄均清晰；暖黄/天蓝自定义在浅色竖屏分别为深琥珀/深蓝；已恢复默认模板、浅色与竖屏（截图 `kissly-b20-*.png`） | iOS 未真机验证 |



***

## 8. 开关覆盖与设置信息架构专项（K / L，优化方案，B1–B6 已实施）

说明：本节来自 2026-12-20 第二轮只读审计，基线 `3cedf887`，**原始状态均为「未实施」**，仅给出优化方案与收益 / 成本 / 风险；各条「状态」随批次实施滚动更新（见 8.5）。等级为建议优先级（高→P1、中→P2、低→P3）。「确认」表示代码路径闭合；涉及真机手感 / 多语言运行时的另注「待真机」。

### 8.1 开关覆盖（K 类：有开关，但管不到后加功能或彼此不同步）

#### K1｜界面语言切到 English / 繁體中文后，播放器状态判定全部失效（建议 P1）



* 状态：已实施（B1，commit `30308a9c`）　结论：**确认**　置信度：**高**

* 位置：`app/player.tsx:680, 684-695, 1120, 1136, 1158, 1177, 1224, 1286, 1367, 1393, 6150`、`src/ui/playerHelpers.ts:86-99`、`src/core/i18n-source-en.ts:288, 296, 298`、`src/core/i18n-source-tw.ts:288`

* 证据：状态写入统一是 `setStatus(tr("正在读取字幕…"))` 这类已翻译文案（`setStatus(tr(...))` 共 18 处）；判断端却用中文正则匹配 `status`：`player.tsx:680` `/^正在/` 控制字幕加载骨架，`684-695` `/没有可用/`、`/^(翻译失败|字幕读取失败|重新加载失败|部分字幕翻译失败)/`、`/翻译失败/` 控制错误标签与翻译占位，`playerHelpers.ts:86-99` 同法映射 toast。英文词典把「翻译失败」译作 `Translation failed`，繁体作「翻譯失敗」，正则全部失配。

* 影响：界面语言为 English 或繁體中文时，字幕加载骨架不显示、错误标签（无字幕 / 翻译失败）不显示、错误 toast 不弹、`translationPlaceholder` 的失败抑制判断失真；简体中文正常。Android /iOS 同源同受影响。

* 优化方案：把「状态机」与「展示文案」拆开 —— 新增纯模块 `src/core/captionStatus.ts`：`type CaptionStatusCode = 'idle' | 'loading' | 'translating' | 'noCaption' | 'readFailed' | 'translateFailed' | 'partialFailed' | 'reloading' | 'info'`，`toCaptionStatus(code, message?)` 生成对象；`player.tsx` 所有 setStatus 改为写 `captionStatus`（渲染文案仍走 `tr()`，字典 key 不变）；`captionErrorLabel` / `captionLoading` / `translationPlaceholder` 改读 `code`；`playerHelpers.captionStatusToast(code)` 只认 code。补三语无关的纯函数单测（各 code → 标签 /toast/ 骨架）。

* 收益 / 成本 / 风险：修复非简体界面全部加载 / 错误反馈（高）；成本中（player.tsx 约 18 处调用点 + 新模块 + 测试）；风险中（播放器主文件改动面较大，逐段替换、不合并其它改动，真机覆盖简体 / 英文两种语言）。

* 验证：`npx tsc --noEmit` + 新单测；真机切 English 后打开播放页看骨架 / 无字幕 / 断网失败提示；iOS 若无法真机则代码走查并标注。

#### K2｜生词本发音绕过「发音与朗读」设置（建议 P2）



* 状态：已实施（B2，commit `85004535`）　结论：**确认**　置信度：**高**

* 位置：`app/vocabulary.tsx:76-83`；对照 `app/player.tsx:3055-3066`、`app/settings/voice.tsx:73-77`

* 证据：`vocabulary.tsx` 的 `speak()` 写死 `Speech.speak(word, { language: 'en-US', rate: 0.9 })`，不读 `settings.speechAccent / speechRate / speechPitch`；全项目仅 3 处 `Speech.speak`，其余两处均读设置。

* 影响：用户在「发音与朗读」改口音 / 语速 / 音高（或词句念读设置）后，生词本点读不变化，与播放页 / 试听页不一致；双端一致。

* 优化方案：在 `src/core` 抽 `resolveSpeechOptions(settings, options?)` 纯函数（复用播放器现有的 `speechAccent` → language 映射与 `settingsNormalize` 的 0.5–2 速率范围，pitch 默认值一致）；`vocabulary.tsx`、`player.tsx:3055-3066`、`voice.tsx:73-77` 三处共用。补默认值 / 边界 / 口音映射单测。

* 收益 / 成本 / 风险：设置真正覆盖全部发音入口（中）；成本低（1 纯函数 + 3 处替换）；风险低（不改调用时机与 UI）。

#### K3｜横屏字幕「生词高亮」被「逐词高亮」开关绑死（建议 P2）



* 状态：已实施（B2，commit `85004535`）　结论：**确认**　置信度：**高**

* 位置：`app/player.tsx:3893-3895, 3985-4022`、`src/ui/TranscriptList.tsx:37-40, 94-97`

* 证据：横屏只有 `settings.karaokeHighlight && activeKaraokeStates.length > 0` 才调用 `renderOverlayOriginalTokens(activeCue)`，否则直接渲染纯文本；`vocabularyHighlight` 判定只在 token 渲染内部生效。竖屏 `TranscriptList` 两个开关互不依赖。

* 影响：关闭「逐词高亮」后，横屏字幕层的「生词高亮」下划线同时消失，竖屏逐句稿仍生效，两开关语义不一致。

* 优化方案：横屏渲染分支条件改为「`karaokeHighlight` 且有词级时间」或「`vocabularyHighlight` 且当前句命中生词」即进入 token 渲染；`renderOverlayOriginalTokens` 无 karaoke 状态时按静态 token 显示（保持原字体 / 颜色，仅叠生词标记）；抽 `shouldRenderRichOverlay({ karaokeHighlight, hasWordTiming, hasVocabularyHit })` 纯函数补测。

* 收益 / 成本 / 风险：两个显示开关正交，横竖屏一致（中）；成本低；风险低（仅横屏字幕渲染条件与样式分支）。

#### K4｜字幕「位置」设置页与横屏滑杆共用同一字段，语义冲突（建议 P2）



* 状态：已实施（B3，commit `546a802f`）　结论：**确认**　置信度：**高**

* 位置：`app/settings/subtitle.tsx:401-430`、`src/ui/LandscapeSubtitlePositionControl.tsx:97-106`、`app/player.tsx:539, 547-554, 3964-3979, 5133-5141`

* 证据：设置页只有顶部 / 底部两个按钮，选中判定 `Math.abs(settings.subtitle.position - option) < 0.02`（405 行）；横屏滑杆把 0\~1 连续值写入同一个 `settings.subtitle.position`；设置页没有横屏位置入口。

* 影响：用滑杆调到中间值后设置页两个选项都不高亮；再点顶部 / 底部会把横屏位置重置为 0 或 1；横屏位置只能进播放器才能调。

* 优化方案（兼容旧存档）：新增 `subtitle.landscapePosition: number`（0\~1，默认 1），`subtitle.position` 收敛为二值（0 顶部 / 1 底部，归一化仍接受 `'top'/'bottom'`）；`settingsNormalize`/`settingsMigration` 迁移旧存档：旧 `position` 落在 (0.02, 0.98) 时写入 `landscapePosition = 旧值`，`position = 旧值 < 0.5 ? 0 : 1`；横屏组件改读写 `landscapePosition` 并保留「恢复默认」；`app/settings/subtitle.tsx`「字幕位置」改为竖屏顶部 / 底部 + 横屏位置滑杆（可复用 `LandscapeSubtitlePositionControl`）。补迁移单测（旧存档 0 / 1 / 0.42 三种）。

* 实施说明（B3 实际落地与上方方案的差异）：核查竖屏播放没有画面字幕浮层，`subtitle.position` 除设置页预览外无任何运行时消费，保留二值字段会变成死设置。故最终只保留单字段 `subtitle.landscapePosition`：删除 `subtitle.position` 与 `SubtitlePosition` 类型；`settingsNormalize` 在 `deepMerge` 会先注入默认 `landscapePosition` 的前提下仍优先读取旧 `position`（连续值或 `'top'/'bottom'`）迁移到 `landscapePosition`，并从归一化结果剥离旧键；`settingsNormalize.ts` 导出改为 `normalizeLandscapePosition`。设置页拆成「字幕位置」（新增横向连续滑杆 `src/ui/SubtitlePositionSlider.tsx` + 顶部 / 底部快捷 + 恢复默认；横屏 / 全屏预览按连续位置比例排版）与「字幕背景」；`app/player.tsx` 横屏位置浮层与面板百分比改读写 `landscapePosition`；三语字典补新文案；`scripts/test-settings-normalize.mjs` 覆盖越界、`top/bottom`、旧存档 0.42 迁移、`deepMerge` 后旧键优先与旧键剥离。真机（Android 小米 `b12d7be2`）验证设置页滑杆点击 50%、重启后持久化、恢复默认回 100%；iOS 未真机验证。

* 收益 / 成本 / 风险：消除字段冲突，设置页可管理横屏位置（中）；成本中（类型 + 默认值 + 归一化 / 迁移 + 设置页 + 横屏组件 + 测试）；风险中（`4d9d00c7` 刚引入连续横屏位置，需双端真机复核滑杆、恢复默认与旧存档升级）。

#### K5｜「标题翻译」两套入口互不同步（建议 P2）



* 状态：已实施（B4，commit `8a268889`）　结论：**确认**　置信度：**高**

* 位置：`app/(tabs)/me.tsx:144-148, 202-205, 300-305, 398-401`、`app/settings/translation.tsx:919-925`、`src/core/feedPolicy.ts:8-13`

* 证据：`me.tsx` 弹窗只改 `titleTranslationMode`（`none/bilingual/translation`），展示值只看 `titleTranslationMode`；`translation.tsx` 另有独立开关 `translateTitles`（默认 true）；`feedPolicy.ts:8-13` 要求 `translateTitles && titleTranslationMode !== 'none'` 才生效。

* 影响：关掉总开关 `translateTitles` 后「我的」页仍显示「双语对照」；在「我的」页选模式不会打开总开关；两处显示的同一能力状态相反。

* 优化方案：抽纯函数 `resolveTitleTranslationState({ translateTitles, titleTranslationMode })` → `{ effective: boolean, labelKey, mode }`；`me.tsx` 展示与弹窗选中项改为读派生结果（总开关关闭时显示「不翻译 / 已关闭」）；在「我的」弹窗选择非「不翻译」时同步 `patchSettings({ translateTitles: true, titleTranslationMode: mode })`；选择「不翻译」只改 mode。补 4 组合单测（开 / 关 × none / 非 none）。

* 收益 / 成本 / 风险：消除 “界面显示已开但实际不翻”（中）；成本低；风险低。

#### K6｜`requestTimeoutMs` 无设置入口，且两处实现不遵循（建议 P2）



* 状态：已实施（B4，commit `8a268889`）　结论：**确认**　置信度：**高**

* 位置：`src/core/settingsNormalize.ts:156-161`、`src/core/wordDetail.ts:62, 65, 68, 76`、`src/core/translate/aiSegmentation.ts:55`；正常消费：`src/core/translate/index.ts:232`、`app/player.tsx:2945-3001`

* 证据：所有设置页均无该字段 UI（归一化范围 5000–120000，默认 20000）；`wordDetail` 4 个请求写死 20000；`aiSegmentation` 用 `Math.max(settings.requestTimeoutMs, 20000)` 把小于 20s 的值抬回 20s。

* 影响：用户无法调超时；查词与 AI 断句的超时行为与翻译主链不一致。

* 优化方案（**二选一，待确认**）：A（推荐）保留字段并在「翻译设置 → 高级 / 接口配置」加「请求超时」选项（10/20/30/60 秒），`wordDetail` 与 `aiSegmentation` 统一读同一 getter（下限降为 5000ms，默认不变）；B 删除该字段，三处统一读常量。两种方案都抽 `resolveRequestTimeoutMs(settings)` 纯函数 + 边界测试。

* 收益 / 成本 / 风险：行为一致、可配置（中）；成本低；风险低（超时缩短会略增失败率，默认 20000 不变）。

#### K7｜AI 断句 / 词句 AI 详解不遵循「免费失败自动用付费」开关（建议 P2，与 P2-4 合并处理）



* 状态：已实施（B4，commit `8a268889`）　结论：**确认**　置信度：**高**

* 位置：`src/core/translate/aiSegmentation.ts:53-106`、`src/core/wordDetail.ts:55-85`、`src/core/translate/autoOrder.ts:86-101`；关联 P2-4

* 证据：`availableAiConfigs` 按 `settings.provider → autoPaidOrder → 其余存过 key 的 AI 引擎` 自动挑付费引擎，不检查 `settings.autoFallbackDeepSeek`；`wordDetail` 无条件按 `autoPaidOrder` 遍历，同样不看该开关。

* 影响：总开关关闭时，AI 断句仍可能在后台发付费请求；与 P2-4 同源，单独修 P2-4 时若漏掉这两处会残留绕过路径。

* 优化方案：与 P2-4 一并处理 ——AI 断句只用用户明确选择 / 确认过的引擎；`wordDetail` 是否受总开关约束见 8.4 待确认项；抽 `resolveAiEngine(settings, purpose: 'segmentation' | 'wordDetail')` 纯函数 + 单测，禁止再直接遍历 `autoPaidOrder`。

* 收益 / 成本 / 风险：关闭付费兜底时不再产生意外付费（中）；成本低 - 中；风险低 - 中（需保留用户明确选择引擎的正常路径，防回归）。

#### K8｜死字段 `subtitle.originalTiming`（建议 P3）



* 状态：已实施（B6，commit `93f24f72`）　结论：**确认**　置信度：**高**

* 位置：`src/core/types.ts:96`、`src/core/defaults.ts:57`、`src/core/settingsNormalize.ts:262-265`

* 证据：仅类型 / 默认值 / 归一化出现，`app/` 与 `src/ui` 无任何读取、无任何 UI（已被 `listeningOriginalMode` 等取代）。

* 优化方案：从类型、默认值、归一化中删除；在 `settingsMigration` 的清理逻辑中丢弃旧存档字段（若无引用可直接删）；`tsc` + 设置归一化测试兜底。

* 收益 / 成本 / 风险：减少误导字段；成本极低；风险极低。

#### K9｜「每日学习目标」覆盖面有限、与学习页 / 统计页脱节（建议 P3）



* 状态：已实施（B6，commit `93f24f72`）　结论：**确认**　置信度：**高**

* 位置：`app/settings/study-plan.tsx:80-85, 155-175`、`src/core/reminder.ts:39-58`、`src/core/notifications.ts:70-71`；未引用：`app/(tabs)/learning.tsx`、`app/learning-stats.tsx`

* 证据：`dailyWordGoal / dailySentenceGoal` 只在学习计划设置页用于进度条；学习页与统计页没有目标 / 进度；提醒文案是通用文案不含目标；`computeDailyProgress` 按 “今日新增生词数 / 今日新增句子收藏数” 统计，不是复习到期数。

* 影响：设置后只有进设置页才看得到进度，学习页不体现，设置存在感弱；口径可能与用户理解的 “每日目标 = 复习” 不一致。

* 优化方案：学习页 / 统计页头部增加「今日目标进度」卡片（复用 `computeDailyProgress`，抽展示纯函数）；通知文案加入剩余量（如 “今日还差 N 个词”）；**口径待确认**（新增 vs 复习），确认后统一文案与统计。

* 收益 / 成本 / 风险：让设置可见可反馈（低 - 中）；成本低 - 中；风险低（不改调度时机，仅展示与文案）。

#### K10｜WebDAV 同步说明漏写生词本（建议 P3）



* 状态：已实施（B5 `cb768b7f` 补 WebDAV 页说明；B6 `93f24f72` 补我的页摘要与 README）　结论：**确认**　置信度：**高**

* 位置：`app/settings/webdav.tsx:798`、`app/(tabs)/me.tsx:333`；实际同步：`src/core/sync/index.ts:294-346`

* 证据：两处说明只写 “订阅、视频收藏、句子收藏和播放进度”，实际同步集合还包含 `vocabulary.json`（生词本）。

* 优化方案：两处文案补「生词本」；只改 `zh-CN` / `zh-TW` / `en-US` 三套字典与引用，不改同步逻辑。

* 收益 / 成本 / 风险：说明与行为一致；成本极低；风险极低。

#### K11｜播放器面板「字体」行恒显示「默认」（建议 P3）



* 状态：已实施（B2，commit `85004535`）　结论：**确认**　置信度：**高**

* 位置：`app/player.tsx:4927-4932`

* 证据：`value={tr("默认")}` 写死，不取 `settings.subtitle.originalFont`；设置页字体列表为 `ORIGINAL_FONT_OPTIONS`（`app/settings/subtitle.tsx:362-367`）。

* 影响：改过原文字体后播放器面板仍显示「默认」，显示与生效值不符。

* 优化方案：按字体 id 在 `ORIGINAL_FONT_OPTIONS` 查找 label/description，找不到时回退 `tr("默认")`；抽 `fontOptionLabel(id)` 或在现有选项表加辅助函数并补测试；纯 UI 小修，双端共用。

* 收益 / 成本 / 风险：面板显示准确；成本极低；风险极低。

#### K12｜切换界面语言后已排程的每日提醒不刷新（建议 P3）



* 状态：已实施（B6，commit `93f24f72`）　结论：**确认**　置信度：**中高**

* 位置：`src/core/notifications.ts:67-72`、`app/settings/language.tsx:125`、`app/_layout.tsx:96-102`

* 证据：每日提醒标题 / 正文在 `syncDailyReminder` 排程时用当时 `tr()` 固化；`language.tsx:125` 切语言只 `patchSettings({ interfaceLang })`，不重排；只有下次启动 `_layout.tsx:99-102` 才按新语言重排。

* 影响：切语言后通知仍为旧语言，直到下次冷启动；影响小。

* 优化方案：在 `language.tsx` 选中语言后，若 `settings.dailyReminderEnabled` 为真则异步调用 `syncDailyReminder(true, dailyReminderTime)`（沿用现有 catch 不阻塞切换）；或抽 `refreshReminderIfEnabled(settings)` 纯调度封装 + 测试（mock schedule 断言被调用且带新语言文案）。

* 收益 / 成本 / 风险：语言一致；成本低；风险低（iOS/Android 通知调度 API 一致，失败不阻塞切换）。

### 8.2 设置信息架构 / 布局（L 类：放错分区、入口分散或重复）

#### L1｜「更多设置 → 存储与维护」混入学习类入口（建议 P2）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/settings/more.tsx:509-556`

* 证据：同一张「存储与维护」卡片内依次为：学习计划（511-516）、生词本（517-522）、学习统计（523-528）、缓存管理（529-534）、清理缓存（535-541）、导出、恢复默认设置。

* 影响：学习功能与存储维护是两类东西混在一组；学习入口被埋进 “更多设置”，用户找不到；恢复默认设置也不属于 “存储”。

* 优化方案：拆卡 —— 卡片 A「学习」：学习计划 / 生词本 / 学习统计；卡片 B「存储与数据」：缓存管理、导出；卡片 C「重置」：恢复默认设置（或并入 “数据与重置”）。若后续想更符合心智，可把学习三入口移入「学习」Tab /「我的」页（见 8.4 决策点）。只调分组与导航，不改功能。

* 收益 / 成本 / 风险：分区语义清晰、学习入口可发现（中）；成本低（more.tsx 结构 + 文案三语）；风险低（纯导航 / 样式，用户自测）。

#### L2｜同一页两个缓存入口，且行为不一致（建议 P2，关联 P2-2 / O-8）



* 状态：已实施（B5，commit `cb768b7f`；含 P2-2 统一内存清理）　结论：**确认**

* 位置：`app/settings/more.tsx:529-541`、`app/settings/cache.tsx:42-86`、`src/core/appCache.ts:11-17`、`src/core/cacheStats.ts:84-115`

* 证据：「缓存管理」进入 `cache.tsx`，走 `cacheStats` 的分类清理（只删 AsyncStorage，内存缓存不清，见 P2-2）；「清理缓存」直接调用 `clearGlobalCaches`（会重置内存缓存）。两个相似入口并排。

* 影响：用户点哪个都合理，但结果不同；“清不干净” 体感来自 P2-2。

* 优化方案：先完成 O-8/P2-2（抽 `resetMemoryCaches()` 统一内存清理），随后只保留一个入口：把「清理缓存」并入「缓存管理」页底部的「清除全部缓存」（带确认与结果 toast），删除 `more.tsx` 的独立行；若要保留快捷入口则让它调用同一个函数。收益：入口唯一、结果一致；成本低（依赖 O-8）；风险低。

#### L3｜「更多设置」副标题与页面内容不符（建议 P3）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/(tabs)/me.tsx:338-344`、`app/settings/more.tsx:509`

* 证据：副标题写 “导出、缓存、重置与检查更新”，未提学习计划 / 生词本 / 学习统计。

* 优化方案：随 L1 重排后改写副标题覆盖实际分区（如 “学习、缓存、导出与维护”），同步三语字典。收益：预期准确；成本极低；风险极低。

#### L4｜字幕 / 播放开关缺少设置页入口，播放器各面板覆盖面不一致（建议 P2）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/player.tsx:4864-5021, 5151, 5718-5740`；设置页：`app/settings/subtitle.tsx`、`app/settings/playback.tsx:95-155`

* 证据：`karaokeHighlight`、`vocabularyHighlight`、`playerGestures`、`hideVideo`、`hideTitle`、`autoNext`、`repeatCount`、`repeatInterval`、`listeningOriginalMode` 等仅在播放器快捷面板（`player.tsx:4864-5021`、`5718-5740`）；`subtitle.tsx` 的分区为显示模式 / 滚动与断句 / 字号 / 字体与粗细 / 位置与背景 / 显示内容，无逐词高亮、生词高亮；`playback.tsx` 只有画质；`player.tsx:5151` 的面板只有常亮等部分开关，另两面各覆盖不同子集。

* 影响：用户想在设置里改逐词高亮 / 生词高亮 / 手势 / 常亮 / 隐藏视频 / 自动下一句找不到入口；横屏时改不到只在另一面板出现的开关。

* 优化方案：设置页收口 ——「字幕样式」在「显示内容」区增加「逐词高亮」「生词高亮」；`app/settings/playback.tsx` 扩展 / 更名为「播放设置」（路由可保留 `/settings/playback`），分组：画质（现有）+ 播放行为（播放手势、播放时屏幕常亮、隐藏视频、隐藏标题、自动下一句、重复次数 / 间隔）；播放器面板保留快捷开关，复用同一 settings 字段与同一行组件（不新增第二套状态 / 组件）。收益：设置可见、双端与横竖屏一致；成本中（若干 UI 行 + 文案）；风险低 - 中（纯读写 settings，注意 iOS/Android 样式一致）。

* 验证：`tsc`；新抽纯函数测试；真机播放页与设置页各改一项看是否即时生效；纯样式由用户自测。

#### L5｜「标题翻译」设置拆两处（建议 P3，与 K5 合并）



* 状态：已实施（B4，commit `8a268889`）　结论：**确认**

* 位置：`app/(tabs)/me.tsx:300-305`、`app/settings/translation.tsx:919-925`

* 优化方案：与 K5 同批处理，只保留一个事实来源。推荐：「翻译设置」页内做「翻译视频标题」开关 + 模式选择（不翻译 / 双语对照 / 仅显示译文）；`me.tsx` 弹窗改为只读摘要并跳转该页（或删除弹窗）。若保留弹窗则读写同一派生逻辑。收益：入口唯一；成本低；风险低。

#### L6｜「我的」页第一组混入设置类入口（建议 P3）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/(tabs)/me.tsx:241-280`（账号、历史记录、翻译引擎、发音与朗读）与第二组（语言、外观、标题翻译、字幕样式、视频画质、默认打开页）

* 证据：第一组是 “账号 / 数据” 但混入「翻译引擎」「发音与朗读」两个设置项；第二组才是设置类。

* 优化方案：第一组保留账号 / 历史 / 同步等个人数据入口；「翻译引擎」「发音与朗读」移入第二组设置类（或第二组独立成「设置」卡片）；仅调整分组与顺序。收益：分组一致、易找；成本极低；风险极低。

#### L7｜导出入口分散、覆盖不全（建议 P3）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/settings/export.tsx:187-216`、`app/vocabulary.tsx:130` 附近、`app/player.tsx:4943-4949, 5048-5064`

* 证据：设置 → 导出只有历史记录、视频收藏、订阅、应用设置四项；生词本导出（CSV/Anki）在生词本页；字幕导出（SRT/VTT/PDF）在播放器面板；句子收藏没有导出入口。导出入口共三处。

* 优化方案：在「导出」设置页补齐「生词本」「句子收藏」两项（复用现有 exporter / 分享逻辑，生词本页快捷导出保留）；字幕导出保留在播放页（依赖当前视频上下文）；临时导出文件按 P2-12 一并清理。收益：数据可迁出、入口一致；成本低 - 中；风险低（需双端真机验证系统分享面板）。

#### L8｜WebDAV 页「同步行为」信息与操作混排 + 文案漏项（建议 P3）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/settings/webdav.tsx:742-794, 798`

* 证据：「上次同步时间 / 同步状态」只读展示与「启用自动同步」开关同在一张「同步行为」卡片；说明文案漏生词本（同 K10）。

* 优化方案：把只读状态拆成顶部信息区或 “上次同步” 独立只读行，设置开关单独成卡；文案补生词本（三语）。收益：可读性；成本极低；风险极低。

#### L9｜字幕「位置与背景」两类不同性质设置混排（建议 P3，随 K4 一起做）



* 状态：已实施（B3，commit `546a802f`）　结论：**确认**

* 位置：`app/settings/subtitle.tsx:401-472`

* 证据：「位置与背景」一节里同时放二值位置按钮（401-430）与 4 档背景不透明度（443-448）。

* 优化方案：拆为「字幕位置（顶部 / 底部快捷 + 横屏位置连续滑杆 + 恢复默认）」与「字幕背景（不透明度）」两节；若 K4 做字段拆分，直接按新结构排。收益：同类归并；成本低；风险低。

* 实施说明：已拆为「字幕位置」与「字幕背景」两张卡片；因 K4 收敛为单字段，位置卡只呈现横屏字幕位置（连续滑杆 + 顶部 / 底部快捷按钮 + 恢复默认），不再保留无效的竖屏位置按钮。

#### L10｜「视频画质」页路由 / 命名与内容不匹配（建议 P3，随 L4 一起做）



* 状态：已实施（B5，commit `cb768b7f`）　结论：**确认**

* 位置：`app/(tabs)/me.tsx:315-318`、`app/settings/playback.tsx:95-155`

* 证据：页面标题 “视频画质”，路由 `/settings/playback`，页内只有画质选项与 4 个高级复选，没有其它播放项。

* 优化方案：按 L4 扩充为「播放设置」时保留 `/settings/playback` 路由、标题改「播放设置」并分「画质 / 播放行为」；若不扩充则对齐标题与路由命名。收益：名实相符；成本低；风险低。

### 8.3 分批实施计划（每批独立可编译、可回退）

每批完成：`npx tsc --noEmit` + 全部 `scripts/test-*.mjs` + 新增纯逻辑单测；真机只进相关页面；纯样式部分由用户自测；每批单独 commit（格式 `fix/refactor(settings): <编号> <中文摘要>`），不推送，回退 `git revert <hash>`。



| 批次 | 内容                                                          | 涉及文件                                                                                                                                                                              | 成本    | 风险                | 验证重点                              |
| -- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ----------------- | --------------------------------- |
| B1 | **K1** 播放器状态机改状态码（建议 P1，优先）                                 | `app/player.tsx`、`src/ui/playerHelpers.ts`、新增 `src/core/captionStatus.ts` + `scripts/test-caption-status.mjs`                                                                     | 中     | 中（player.tsx 主文件） | 新单测；英文 / 繁體界面真机看骨架、无字幕、失败 toast   |
| B2 | **K2** 发音设置复用、**K3** 横屏生词高亮解耦、**K11** 面板字体显示                | `app/vocabulary.tsx`、`app/player.tsx`、`app/settings/voice.tsx`、新纯函数 + 测试                                                                                                          | 低     | 低                 | 开关对照；单测；真机只进生词本 / 播放页             |
| B3 | **K4 + L9** 字幕位置字段拆分、迁移与设置页重排                               | `src/core/types.ts`、`defaults.ts`、`settingsNormalize.ts`、`settingsMigration.ts`、`app/settings/subtitle.tsx`、`src/ui/LandscapeSubtitlePositionControl.tsx`、`app/player.tsx` + 迁移测试 | 中     | 中（旧存档迁移）          | 迁移测试 0/1/0.42；双端横屏滑杆 + 设置页 + 恢复默认 |
| B4 | **K5 + L5** 标题翻译统一；**K6** 超时字段；**K7**（与 P2-4 合并）            | `app/(tabs)/me.tsx`、`app/settings/translation.tsx`、`src/core/feedPolicy.ts`、`wordDetail.ts`、`aiSegmentation.ts`、`autoOrder.ts` + 测试                                               | 低 - 中 | 低                 | 4 组合单测；超时读取单测；真机标题翻译开关联动          |
| B5 | **L1 / L2 / L3 / L8**（依赖 P2-2/O-8）、**L4 / L10**、**L6 / L7** | `app/settings/more.tsx`、`cache.tsx`、`app/(tabs)/me.tsx`、`subtitle.tsx`、`playback.tsx`、`export.tsx`、`webdav.tsx`、三语字典                                                              | 中     | 低 - 中（导航 / UI）    | 真机逐页核对入口；样式用户自测；每项可独立 revert      |
| B6 | **K8** 死字段、**K9** 学习目标联动、**K12** 提醒语言刷新、**K10** 文案          | 对应设置 / 通知 / 学习页 / 字典                                                                                                                                                              | 低     | 低                 | `tsc` + 单测；通知与学习页真机抽查             |

通用约束（来自项目开发规范）：



* 新增 / 改名设置字段必须走 `settingsNormalize` + 迁移，并补兼容旧存档单测（规范「数据、翻译与同步」第 5 条）。

* 所有用户可见文案走 `tr()`，同步补 `zh-CN` / `zh-TW` / `en-US` 三套字典，不硬编码中文。

* Android /iOS 双端走查；本机只能验 Android 时，iOS 在交付中标注「iOS 未真机验证」。

* 不顺手改其它页面、文案或依赖；未确认项先不动。

### 8.4 决策记录（2026-12-20 用户确认：按推荐执行）

1. **K6**：采用 A——保留 `requestTimeoutMs`，在翻译设置「高级/接口配置」暴露为选项（10/20/30/60 秒），`wordDetail` / `aiSegmentation` / 翻译主链统一读取同一 getter。
2. **K7**：AI 断句按 P2-4 只用用户明确选择的引擎，不再自动遍历 `autoPaidOrder`；「AI 详解」保留用户主动触发并增加首次付费确认。
3. **K9**：「每日学习目标」沿用现有口径「今日新增生词数 / 今日新增句子收藏数」，界面与通知文案统一写明「今日新增」，不改为复习到期。
4. **K5 / L5**：标题翻译只保留「翻译设置」一处入口；「我的」页不再提供模式弹窗（改为跳转或只读摘要）。
5. **L4 / L10**：`/settings/playback` 扩展为「播放设置」页，分组「画质 / 播放行为」，标题同步改为「播放设置」。
6. **L1**：学习三类入口（学习计划 / 生词本 / 学习统计）在「更多设置」内独立成「学习」分组。
7. **P2-3**（后续用户确认）：主页不保留横屏功能；播放页内横屏/全屏能力保留，根布局启动锁竖屏，双端离开播放页统一锁回竖屏（B9 `720f03d0` + `1a40228f`）。
8. **P2-6**（后续用户确认）：暂不上架 APP，按方案 C 不修改隐藏登录探测 WebView，保留现状并在文档记录潜在审核风险；未来准备上架前再评估改为首次告知或用户手动触发检测。

### 8.5 实施记录（滚动更新）

| 批次 | 项 | commit | 验证结果 |
| -- | -- | -- | -- |
| B1 | K1 播放器字幕状态机改状态码 | `30308a9c` | `npx tsc --noEmit` 通过；全部测试脚本通过（当时 70 个，新增 `test-caption-status.mjs` 后 71 个）；Android 真机首页加载正常 |
| B2 | K2 / K3 / K11 发音设置复用、横屏生词高亮解耦、面板字体显示 | `85004535` | `npx tsc --noEmit` 通过；71 个测试脚本通过（新增 `test-switch-coverage-b2.mjs`） |
| B3 | K4 / L9 字幕位置字段收敛与设置页重排 | `546a802f` | `npx tsc --noEmit` 通过；71 个测试脚本通过；Android 真机（小米 `b12d7be2`）字幕样式页滑杆点击 50%、重启持久化、恢复默认回 100% 通过；iOS 未真机验证 |
| B4 | K5+L5 标题翻译统一、K6 超时、K7/P2-4 AI 引擎 | `8a268889` | `npx tsc --noEmit` 通过；72 个测试脚本通过（新增 `test-b4-settings-ai.mjs`）；Android 真机验证翻译设置页超时 30 秒高亮与恢复 20 秒、标题显示方式双语对照切换与恢复不翻译、我的页「标题翻译」显示「不翻译」且点击跳转 `/settings/translation` 通过；AI 首次付费确认弹窗与断句实际请求未真机验证，iOS 未真机验证 |
| B5 | L1–L4、L6–L8、L10 设置信息架构重排 + P2-2/O-8 前置（统一内存缓存清理） | `cb768b7f` | `npx tsc --noEmit` 通过；73 个测试脚本通过（新增 `test-b5-cache-memory.mjs`、`test-cache-keys.mjs` 增补）；Android 真机核对更多设置/播放设置/字幕样式/导出/WebDAV/缓存管理页面显示，缓存管理点击「清理全部缓存」确认后内存动态 import 正常加载（Metro 正常 bundle `translate/index.ts`、`channelVideos.ts`、`rss.ts`）、占用清空为 0 B；生词本/句子收藏导出分享因设备数据为空未真机验证，iOS 未真机验证 |
| B6 | K8 删除 `subtitle.originalTiming` 死字段、K9 学习目标统一「今日新增」口径并补学习/统计页目标卡、K10 同步说明补生词本、K12 切换界面语言刷新每日提醒 | `93f24f72` | `npx tsc --noEmit` 通过；74 个测试脚本通过（新增 `test-b6-consistency.mjs`）；Android 真机核对学习计划页（今日新增目标与文案）、学习页（今日新增目标卡）、学习统计页（今日新增目标卡与进度条）显示正常；切换语言后提醒重排仅做源码与 vm 单测验证（设备每日提醒未开启，未实际触发通知），iOS 未真机验证 |
| B7 | P1-1/O-1 429 快速抛出、P1-2/O-9 手动兜底双键缓存、P2-1 取消语义、P2-11/O-7 Base URL https 校验、P2-13/O-10 删除死代码、O-4 标题缓存逐项 key 只写 dirty | `320c7573` | `npx tsc --noEmit` 通过；`npm test` 79/79 通过（新增 `test-rate-limit-fallback.mjs`，扩充 `test-ai-retry.mjs`、`test-openai-profiles.mjs`、`test-session-stop-cache.mjs`、`test-translate-cooldown-skip.mjs`、`test-title-cache-debounce.mjs`、`test-storage-write-failure.mjs`、`test-auto-complete.mjs`、`test-f-export-full.mjs`、`test-deepseek-thinking.mjs`）；Android / iOS 真机均未验证 |
| B8 | P2-7/O-6 更新校验 fail-closed、P2-8/O-2 video meta 总超时并发、P2-9 手势单击清理、P2-10/O-11 版本单一来源与 npm 脚本、P2-12 导出临时文件清理 | `cc04f767` | `npx tsc --noEmit` 通过；`npm test` 79/79 通过（新增 `test-export-cleanup.mjs`、`test-player-gesture-tap.mjs`、`test-version-config.mjs`、`test-video-meta-timeout.mjs`、`test-update-integrity.mjs` 扩充、`run-tests.mjs`）；Android / iOS 真机均未验证；`app.json`/`app.config.ts` 改动后需重打 Debug 包 |
| B9 | P2-3 双端离开播放页统一锁回竖屏，Android 主页不保留横屏 | `720f03d0` + `1a40228f` | `npx tsc --noEmit` 通过；`npm test` 79/79 通过（`test-player-orientation.mjs` 改为断言双端锁竖屏、无 `unlockAsync`、返回按钮走 `leavePlayer`、根布局启动锁竖屏）；Android 真机（小米 2410DPN6CC `b12d7be2`）重打 Debug 包验证：冷启动主页竖屏；强制 `user_rotation=1` 后主页仍保持 ROTATION_0；播放页全屏进入横屏 ROTATION_90；系统返回退出全屏恢复 ROTATION_0，再返回主页保持竖屏；测试后已恢复自动旋转；iOS 未真机验证 |
| B10 | 第 6 节提案 #4 设置 JSON 导入（导出页新增导入入口） | `d93abb5e` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 80/80 通过（新增 `test-settings-import.mjs` 9 条断言）；Android / iOS 真机导入流程未验证 |
| B11 | 第 6 节提案 #1 首次付费兜底确认 + 旧播放器链路接入 | `82d8e7e7` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 81/81 通过（新增 `test-paid-fallback-confirm.mjs`）；首次弹窗与真实付费兜底链路待真机验证 |
| B12 | 第 6 节提案 #5 缓存统计增强（已缓存字幕行数 / 预估节省调用） | `0cbacd53` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 82/82 通过（新增 `test-cache-stats.mjs`）；缓存页展示待真机核对 |
| B13 | 第 6 节提案 #6 `kissly://watch?v=` 深链别名 | `d3d390a1` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 83/83 通过（新增 `test-deep-link-watch.mjs`）；深链唤起待真机验证 |
| B14 | 第 6 节提案 #8 字幕样式模板（默认 / 精简 / 影院 / 专注原文） | `7348a2f6` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 84/84 通过（新增 `test-subtitle-templates.mjs`）；纯样式视觉由用户自测 |
| B15 | 第 6 节提案 #7 应用内自检页（方向锁 / 登录探测 / 存储 / WebDAV / 更新源） | `5a6354ef` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 85/85 通过（新增 `test-self-check.mjs`）；自检页入口与各项结果待真机验证 |
| B16 | 第 5 节测试缺口 ① 字幕解析格式夹具回归 | `6842baab` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 86/86 通过（新增 `test-subtitle-parser-fixtures.mjs`）；仅新增测试，无运行时代码改动 |
| B17 | O-10 移除播放器旧整片翻译回退分支与 `LAZY_TRANSLATION_ENABLED` 常量 | `ddd3d4c9` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 86/86 通过；Android 真机打开播放页无崩溃，YouTube 网络不可达导致字幕翻译链路未跑通，iOS 未真机验证 |
| B18 | 真机验收发现 B12 缓存页 `cache.cueUsage` 原始键，补齐三语翻译 | `90f58683` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 86/86 通过；Android 真机（2410DPN6CC）缓存页显示「已缓存字幕 0 条，预计节省 0 次翻译调用」（`kissly-cache-fixed.png`）；iOS 未真机验证 |
| B19 | #8 扩展：字幕原文/译文颜色（auto+五色）、内置模板配色、自定义模板保存/套用/删除 | `4c1693a4` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 86/86 通过（扩充 `test-subtitle-templates.mjs`、`test-settings-normalize.mjs`、`test-f-batch2.mjs`）；Android 真机（2410DPN6CC）颜色预览、保存/套用/删除自定义模板与恢复默认通过（`kissly-color-6.png`、`kissly-color-7.png`、`kissly-color-9.png`、`kissly-color-12.png`）；有网后 B20 同步复核播放器实际字幕颜色；iOS 未真机验证 |
| B20 | 字幕五色按浅色竖屏/深色竖屏/视频叠加三档自适应，重排精简/影院/专注模板，设置页预览按真实表面渲染并修复大字号卡片溢出 | `b138085e` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 86/86 通过（新增三档色值 WCAG 对比度断言与模板配色断言）；Android 真机（2410DPN6CC）浅/深 × 竖/横预览与真实播放器字幕验证通过（`kissly-b20-*.png`）；iOS 未真机验证 |
| B21 | 默认原文字重从 700 改中等 600（design v13 迁移旧默认 700），自适应中性色选项「白色」改名「黑白」 | `19ac1941` | `npx tsc --noEmit`、`npm run lint` 通过；`npm test` 86/86 通过（补充 v13 迁移与默认模板字重断言）；Android 真机（2410DPN6CC）套用默认模板后原文粗细显示「中等 600」、颜色选项显示「黑白」（`kissly-b21-default-applied.png`、`kissly-b21-weight300.png`）；iOS 未真机验证 |

* 实施状态：B1–B21 已全部提交（`dev1219`，未 push；B7 的 `test-ai-retry.mjs` 补充断言单独提交为 `ba464e07`，不改变运行时代码）。第 8 节 K/L 无待实施项；第 2/3 节剩余项：**P2-5 / O-5**（按用户指令不修改）、**P2-6**（用户确认方案 C：暂不上架，不修改，保留风险记录）、**O-3**（`player.tsx` 大重构，按用户要求留到最后单独排期）。第 6 节 #1–#8 均已有实现，其中 #8 已在 B19 补齐颜色与自定义保存、B20 完成四象限配色与预览优化；第 5 节测试缺口①已补代表性夹具，仍缺真机抓包样本、组件/端到端自动化与真机回归。B12/B13/B14/B15/B19/B20 已在 Android 真机完成可自动化验收部分（见第 7 节）；B10 实际文件选择、B11 真实付费兜底仍待条件具备后复核，B17/B19 的在线字幕翻译链路已在 B20 有网复核通过，iOS 均未真机验证。