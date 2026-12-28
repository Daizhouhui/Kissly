# 收口清理计划（波次3 预备 · KISA-15）

- 状态：2026-12-27 产出（KISA-15，instabox-knny-linux）。本文件是 `refactor/main → dev` 收口前的清理与兼容性核对依据；**只读分析，未改 `src/**`**。
- 分析基线：`refactor/main` @ `8a6df3b`（波次1 全部模块已合入；波次2 的 `refactor/player` 与 `refactor/app-shell` 尚未合入）。
- 依据：KISA-5《重构规格》§3/§5/§7/§9/§10；KISA-8《player 真机验证清单》；KISA-9《app-shell 真机走查清单》与《app-shell 实施规格》§2.2 路由映射；KISA-10/11 模块 handoff；仓库 `docs/architecture/*.md`。
- 方法：对 `app/**`、`src/**`、`test/**`、`scripts/**` 做静态 import 图分析（相对路径 + `@/` 别名），区分「新模块」与「遗留文件」。结论：**新模块（foundation/settings/youtube-data/captions-store/translation/learning/library/sync）对遗留文件 0 引用**；遗留文件共 **256** 个（30 路由 + 96 `src/ui` + 9 `src/hooks` + 67 `src/core/*.ts` + 1 `src/core/feed` + 2 `src/core/subscriptions` + 8 旧 sync + 23 旧 translate + 17 旧 youtube + 3 `src/theme*`），全部只被旧 `app/**`、旧 `src/ui/**`、旧 `src/hooks/**` 与旧 core 互相引用。
- 重要前提：新 `app/**`（30 路由 + 2 壳内部路由）、`src/app/**`、`src/ui/**`、`src/player/**` 由波次2 的 `refactor/app-shell`（KISA-13）与 `refactor/player`（KISA-12）交付。**本文件列出的「删除前提」以这两个分支合入 `refactor/main` 并通过对应真机清单为前提**；在它们合入前，旧文件仍是当前可编译 App 的一部分，不能删。

## 1. 遗留代码死代码地图

### 1.1 总览（按分组）

| 分组                                                     |                                                                                                    文件数 | 替代者                                                                                    | 删除前提（对应新页面已合入并走查通过）                                                                                  | 清理动作                                              |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------: | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 旧 `app/**` 30 路由                                      |                                                                                                        30 | 新 `app/**` 30 路由 + 2 壳内部路由 + `src/app/screens/**` + `src/player/PlayerScreen.tsx` | app-shell + player 合入；走查 A0–A8、B1–B12、C0–C13、D1–D4、E1–E6、F1–F6 通过；播放器清单 A–J 通过                      | 删除旧路由文件；保留新路由同名路径与参数契约          |
| 旧 `src/ui/**`                                           |                                                                                                        96 | 新 `src/ui/**` + `src/app/**` + `src/player/ui/**`                                        | app-shell + player 合入；走查 A–F 与播放器清单 A–J 通过                                                                 | 整目录删除（含 `src/ui/player/**` 14 个）             |
| 旧 `src/hooks/**`                                        |                                                                                                         9 | `src/app/**` hooks + `src/player/state/**`                                                | 同上                                                                                                                    | 整目录删除                                            |
| `src/theme.ts` / `src/themePalette.ts` / `src/tokens.ts` |                                                                                                         3 | `foundation/tokens.ts` + `foundation/theme-base.ts` + `src/ui/theme`（新）                | app-shell 合入；走查 C4/F1/F3 通过                                                                                      | 删除；确认无新代码引用                                |
| `src/core/feed/**`                                       |                                                                                                         1 | `library/feedSelectors.ts`                                                                | library 已合入；app-shell feed 页（A1/A2）走查通过                                                                      | 删除目录                                              |
| `src/core/subscriptions/**`                              |                                                                                                         2 | `library/subscriptions.ts` + `library/recommendations.ts`                                 | library 已合入；app-shell B5/B6 走查通过                                                                                | 删除目录                                              |
| `src/core/*.ts`                                          |                                                                                                        67 | 见 §1.4 逐文件映射                                                                        | 各文件对应模块/页面合入并走查通过（见逐行）                                                                             | 按 §1.4 逐文件删除                                    |
| `src/core/translate` 遗留                                |                                                                                                        23 | 新 `translate/translation.ts` + `engines/**` + `session/**` + `cache/**`（见 §1.5）       | player + app-shell 翻译设置/查词接入；走查 C2/C10 与播放器清单 G/I 通过                                                 | 删除 23 个遗留文件；保留新文件                        |
| `src/core/youtube` 遗留                                  |                                                                                                        17 | 新 `youtube-data`（见 §1.6）                                                              | app-shell feed/channel/podcast/add-subscription/youtube-account + player 字幕链路接入；走查 A/B/D 与播放器清单 G/I 通过 | 删除 17 个遗留文件；先补 4 个缺口（见 §1.10）         |
| `src/core/sync` 遗留                                     |                                                                                                         8 | 新 `sync/facade.ts` 等（见 §1.7）                                                         | app-shell WebDAV 设置与同步接线（C7）走查通过；新旧 WebDAV 互通验证通过                                                 | 删除 8 个遗留文件；保留新文件                         |
| 遗留测试与工具                                           |                                      110 个 `scripts/test-*.mjs` + 4 个 runner/loader + 若干 inspect 脚本 | jest 套件（`src/core/**/__tests__`、`test/**`）                                           | 所有行为断言已迁入 jest；`npm run test:legacy` 退役；`build.yml` 不再跑旧测试循环                                       | 删除旧测试与 runner；更新 `package.json`、`build.yml` |
| 质量基线豁免                                             | `config/quality/legacy-baseline.json`、`.prettierignore`、`jest.config.js`、`test/architecture/*.test.ts` | 新模块全量受 ESLint/Prettier/覆盖率执法                                                   | 对应遗留文件已删除                                                                                                      | 清空豁免条目；更新架构测试白名单                      |

> 注：简报写「`src/core/translate` 的 22 个遗留文件」，按 `git ls-tree 6ecd5eb src/core/translate/` 与 `config/quality/legacy-baseline.json` 实际为 **23** 个（见 §1.5 全表）；`src/core/youtube` 17 个、`src/core/sync` 8 个与简报一致。

### 1.2 旧 `app/**` 30 路由 → 新路由/页面映射

删除前提统一为：**`refactor/app-shell`（及 `refactor/player`）合入 `refactor/main`，且下表「走查依据」对应项在 KISA-9《app-shell 真机走查清单》/ KISA-8《player 真机验证清单》双机通过**。路由路径与参数名保持不变（`kissly://watch?v=`、`/player?videoId=` 等深链契约）。

|   # | 旧路由文件                     | 新路由                | 新页面组合组件                                                                     | 走查依据               |
| --: | ------------------------------ | --------------------- | ---------------------------------------------------------------------------------- | ---------------------- |
|   1 | `app/_layout.tsx`              | 根布局（非页面）      | `src/app/root/RootProviders.tsx`                                                   | A0/E1/E5               |
|   2 | `app/(tabs)/_layout.tsx`       | Tab 布局              | `src/app/nav/TabsLayout.tsx` + `tabConfig.ts`                                      | A0/F4                  |
|   3 | `app/(tabs)/index.tsx`         | /                     | `src/app/screens/feed/FeedScreen.tsx`                                              | A0–A2                  |
|   4 | `app/(tabs)/podcast.tsx`       | /podcast              | `src/app/screens/podcast/PodcastScreen.tsx`                                        | B1                     |
|   5 | `app/(tabs)/learning.tsx`      | /learning             | `src/app/screens/learning/LearningHomeScreen.tsx`                                  | B2                     |
|   6 | `app/(tabs)/me.tsx`            | /me                   | `src/app/screens/me/MeScreen.tsx`                                                  | B3                     |
|   7 | `app/+not-found.tsx`           | 未匹配路由            | `src/app/screens/not-found/NotFoundScreen.tsx`                                     | B12                    |
|   8 | `app/player.tsx`               | /player               | `src/player/PlayerScreen.tsx`（T5）                                                | A3/A4 + 播放器清单 A–J |
|   9 | `app/watch.tsx`                | /watch                | `src/app/screens/watch/WatchRedirectScreen.tsx` + `deeplink/parseWatchDeepLink.ts` | D1–D3                  |
|  10 | `app/channel.tsx`              | /channel              | `src/app/screens/channel/ChannelScreen.tsx`                                        | B4                     |
|  11 | `app/subscriptions.tsx`        | /subscriptions        | `src/app/screens/subscriptions/SubscriptionsScreen.tsx`                            | B5                     |
|  12 | `app/add-subscription.tsx`     | /add-subscription     | `src/app/screens/subscriptions/AddSubscriptionScreen.tsx`                          | B6                     |
|  13 | `app/favorites.tsx`            | /favorites            | `src/app/screens/learning/FavoritesScreen.tsx`                                     | A8/B8                  |
|  14 | `app/history.tsx`              | /history              | `src/app/screens/learning/HistoryScreen.tsx`                                       | B9                     |
|  15 | `app/learning-stats.tsx`       | /learning-stats       | `src/app/screens/learning/LearningStatsScreen.tsx`                                 | B10                    |
|  16 | `app/vocabulary.tsx`           | /vocabulary           | `src/app/screens/learning/VocabularyScreen.tsx`                                    | A6/A7/B11              |
|  17 | `app/settings/language.tsx`    | /settings/language    | `src/app/screens/settings/LanguageSettingsScreen.tsx`                              | C1                     |
|  18 | `app/settings/translation.tsx` | /settings/translation | `src/app/screens/settings/TranslationSettingsScreen.tsx`                           | C2                     |
|  19 | `app/settings/voice.tsx`       | /settings/voice       | `src/app/screens/settings/VoiceSettingsScreen.tsx`                                 | C3                     |
|  20 | `app/settings/appearance.tsx`  | /settings/appearance  | `src/app/screens/settings/AppearanceSettingsScreen.tsx`                            | C4/F1                  |
|  21 | `app/settings/subtitle.tsx`    | /settings/subtitle    | `src/app/screens/settings/SubtitleSettingsScreen.tsx`                              | C5                     |
|  22 | `app/settings/playback.tsx`    | /settings/playback    | `src/app/screens/settings/PlaybackSettingsScreen.tsx`                              | C6                     |
|  23 | `app/settings/webdav.tsx`      | /settings/webdav      | `src/app/screens/settings/WebdavSettingsScreen.tsx`                                | C7                     |
|  24 | `app/settings/more.tsx`        | /settings/more        | `src/app/screens/settings/MoreSettingsScreen.tsx`                                  | C8                     |
|  25 | `app/settings/cache.tsx`       | /settings/cache       | `src/app/screens/settings/CacheSettingsScreen.tsx`                                 | C9                     |
|  26 | `app/settings/export.tsx`      | /settings/export      | `src/app/screens/settings/ExportSettingsScreen.tsx`                                | C10                    |
|  27 | `app/settings/about.tsx`       | /settings/about       | `src/app/screens/settings/AboutSettingsScreen.tsx`                                 | C11                    |
|  28 | `app/settings/self-check.tsx`  | /settings/self-check  | `src/app/screens/settings/SelfCheckScreen.tsx`                                     | C12                    |
|  29 | `app/settings/study-plan.tsx`  | /settings/study-plan  | `src/app/screens/settings/StudyPlanSettingsScreen.tsx`                             | C13                    |
|  30 | `app/youtube-account.tsx`      | /youtube-account      | `src/app/screens/settings/YoutubeAccountScreen.tsx`                                | B7                     |

新增壳内部路由（不属于 30 个旧路由，删除旧路由时保留）：`app/settings/_layout.tsx`（设置子栈）、`app/settings/search.tsx`（设置搜索，走查 C0）。

### 1.3 旧 `src/ui/**`（96）、`src/hooks/**`（9）、`src/theme*`（3）

删除前提统一为：**app-shell + player 合入；KISA-9 走查 A–F 与 KISA-8 播放器清单 A–J 双机通过；`rg` 确认新代码无引用**。

**A. 播放器专用（`src/ui/player/**` 14 个 + 根目录播放器相关，共 41 个）→ `src/player/ui/**` + `src/player/state/**`**

```text
src/ui/FollowReadRecorder.tsx
src/ui/LandscapeSubtitlePositionControl.tsx
src/ui/PlayerGestureLayer.tsx
src/ui/PlayerSkeletons.tsx
src/ui/PopIcon.tsx
src/ui/SubtitlePositionSlider.tsx
src/ui/TranscriptCueRow.tsx
src/ui/TranscriptList.tsx
src/ui/VideoStage.tsx
src/ui/WordLookupSheet.tsx
src/ui/player-icons.tsx
src/ui/player/LandscapeSubtitleOverlay.tsx
src/ui/player/OverlayCueTokens.tsx
src/ui/player/PlayerBottomActions.tsx
src/ui/player/PlayerGestureBridge.tsx
src/ui/player/PlayerHeader.tsx
src/ui/player/PlayerLandscapeChrome.tsx
src/ui/player/PlayerLandscapeLayer.tsx
src/ui/player/PlayerMainSettingsPanel.tsx
src/ui/player/PlayerMoreSettingsSheet.tsx
src/ui/player/PlayerPrecisionCard.tsx
src/ui/player/PlayerProgressRail.tsx
src/ui/player/PlayerQualitySheet.tsx
src/ui/player/PlayerRateSheet.tsx
src/ui/player/usePlayerSettings.ts
src/ui/playerChrome.tsx
src/ui/playerHelpers.ts
src/ui/playerRuntime.tsx
src/ui/playerSheets.tsx
src/ui/playerStyles.ts
src/ui/playerTapDecision.ts
src/ui/precisionRange.ts
src/ui/sentenceSegmentation.ts
src/ui/useCueSearch.ts
src/ui/useKaraokeClock.ts
src/ui/usePlaybackClockValue.ts
src/ui/usePlayerBuffering.ts
src/ui/usePlayerControls.ts
src/ui/usePlayerSleepTimer.ts
src/ui/useSubtitleExport.ts
src/ui/useWordLookup.ts
```

**B. 壳/页面通用组件（55 个）→ 新 `src/ui/**` + `src/app/screens/**`**

```text
src/ui/ChannelAvatar.tsx
src/ui/ContentSkeletons.tsx
src/ui/ContinueWatchingDeck.tsx
src/ui/FeedRowView.tsx
src/ui/LoadTimeoutNotice.tsx
src/ui/NetworkErrorState.tsx
src/ui/Skeleton.tsx
src/ui/VideoActionMenu.tsx
src/ui/VideoCard.tsx
src/ui/VideoListCard.tsx
src/ui/app-alert.tsx
src/ui/app-pressable.tsx
src/ui/app-toast.tsx
src/ui/channel/ChannelEmpty.tsx
src/ui/channel/PlaylistRow.tsx
src/ui/components.tsx
src/ui/error-boundary.tsx
src/ui/explainer-copy.ts
src/ui/feed/FeedHeader.tsx
src/ui/feed/LayoutSettleView.tsx
src/ui/feed/layoutSettle.ts
src/ui/image-load-priority.ts
src/ui/me/MeRow.tsx
src/ui/motion.ts
src/ui/motionSystem.ts
src/ui/paid-fallback.ts
src/ui/ripple-pressable.tsx
src/ui/rippleGeometry.ts
src/ui/root-background.tsx
src/ui/settings-entrance.tsx
src/ui/settings-shell-nav.ts
src/ui/settings-shell.tsx
src/ui/settings/FormField.tsx
src/ui/settings/SettingSwitchRow.tsx
src/ui/settings/SortableEngineList.tsx
src/ui/settings/SubtitlePreviewControls.tsx
src/ui/sheet-entrance.tsx
src/ui/squircle.tsx
src/ui/subscriptions/ChannelSearchRow.tsx
src/ui/subscriptions/SortableSubscriptionRow.tsx
src/ui/subtitleOptions.ts
src/ui/subtitleStyle.ts
src/ui/subtitleTypography.ts
src/ui/theme.ts
src/ui/transcriptScroll.ts
src/ui/use-i18n.ts
src/ui/use-popover-transition.ts
src/ui/usePressRippleGate.ts
src/ui/useSheetPanelTransition.ts
src/ui/weight-picker.tsx
src/ui/youtube-avatar-url.ts
src/ui/youtube-login-probe-path.ts
src/ui/youtube-login-probe-url.ts
src/ui/youtube-login-probe.tsx
src/ui/youtube/YoutubeAvatar.tsx
```

**C. 旧 `src/hooks/**`（9 个）→ `src/app/**` hooks + `src/player/state/**`**

```text
src/hooks/useCaptionNetworkDiagnostics.ts
src/hooks/useChannelFeed.ts
src/hooks/useChannelPlaylists.ts
src/hooks/useFeed.ts
src/hooks/useLandscapeSubtitleLayout.ts
src/hooks/usePlayerQuality.ts
src/hooks/useTranslatedTitles.ts
src/hooks/useWebdavForm.ts
src/hooks/useYoutubeLoginFlow.ts
```

**D. 旧主题/令牌（3 个）→ `foundation/tokens.ts` + `foundation/theme-base.ts` + 新 `src/ui/theme`**

```text
src/theme.ts
src/themePalette.ts
src/tokens.ts
```

> 已无任何 import 的旧文件（可随对应组一起删，或提前在清理 PR 删除）：`src/ui/squircle.tsx`、`src/ui/transcriptScroll.ts`、`src/core/appCache.ts`（`rg` 复核：0 引用）。

### 1.4 `src/core/*.ts`（67 个）逐文件映射

删除前提：**该行「替代者」所在模块已合入，且对应新页面/消费方已接入并走查通过**（见「删除前提」列）；删除前用 `rg` 确认无遗留引用。

| 文件                             | 替代者（新模块/页面）                                                                     | 删除前提                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `src/core/appCache.ts`           | app-shell 缓存管理页 + `library/cacheKeys`（`GLOBAL_CACHE_PREFIXES`）+ 各模块缓存清理     | app-shell 合入 + 走查 C9 通过                                                                             |
| `src/core/appUpdate.ts`          | app-shell 更新检查服务（G8）                                                              | app-shell 合入 + 走查 C8/C11 通过                                                                         |
| `src/core/cacheExpiry.ts`        | `captions/cache`（TTL 清理）+ `library/titleTranslation`（30 天/3000 条）                 | captions-store/library 已合入 + app-shell 启动任务接入                                                    |
| `src/core/cacheKeys.ts`          | `library/cacheKeys.ts`                                                                    | library 已合入 + app-shell 走查 C9 通过                                                                   |
| `src/core/cacheStats.ts`         | app-shell 缓存管理页 + 各模块缓存统计                                                     | app-shell 合入 + 走查 C9 通过                                                                             |
| `src/core/captionStatus.ts`      | `youtube-data`（CaptionProvider 状态）+ player 错误三态                                   | player 合入 + 播放器清单 A3/A4/I6 通过                                                                    |
| `src/core/cueIndex.ts`           | `captions/cueIndex.ts`                                                                    | captions-store 已合入 + player 接入                                                                       |
| `src/core/cueSearch.ts`          | `captions/search.ts`                                                                      | captions-store 已合入 + 播放器清单 G7 通过                                                                |
| `src/core/deepLink.ts`           | app-shell `deeplink/parseWatchDeepLink.ts`                                                | app-shell 合入 + 走查 D1–D3 通过                                                                          |
| `src/core/defaults.ts`           | `settings/defaults.ts`                                                                    | settings 已合入 + app-shell 设置页接入                                                                    |
| `src/core/exportCleanup.ts`      | app-shell 导出页 + learning 导出                                                          | app-shell 合入 + 走查 C10 通过                                                                            |
| `src/core/feedBatches.ts`        | `library/feedBatches.ts`                                                                  | library 已合入 + app-shell 走查 A1/A2 通过                                                                |
| `src/core/feedFooter.ts`         | `library/feedPolicy.ts`                                                                   | library 已合入 + app-shell 走查 A1/A2 通过                                                                |
| `src/core/feedPolicy.ts`         | `library/feedPolicy.ts`                                                                   | library 已合入 + app-shell 走查 A1/A2 通过                                                                |
| `src/core/http.ts`               | `foundation/http.ts`                                                                      | foundation 已合入 + 调用方迁移                                                                            |
| `src/core/i18n-source-en.ts`     | `foundation/i18n.ts`（CORE_MESSAGES / app-shell 字典）                                    | app-shell i18n 接入 + 走查 C1 通过                                                                        |
| `src/core/i18n-source-tw.ts`     | `foundation/i18n.ts`（CORE_MESSAGES / app-shell 字典）                                    | app-shell i18n 接入 + 走查 C1 通过                                                                        |
| `src/core/i18n.ts`               | `foundation/i18n.ts`                                                                      | app-shell i18n 接入 + 走查 C1 通过                                                                        |
| `src/core/learningStats.ts`      | `learning/stats.ts`                                                                       | learning 已合入 + app-shell 走查 B10 通过                                                                 |
| `src/core/loadIssueCopy.ts`      | app-shell 错误文案（i18n）+ `foundation/result`                                           | app-shell 合入 + 走查 E1–E3 通过                                                                          |
| `src/core/lruMap.ts`             | `foundation` 或模块内 LRU（captions/library/translate 各自缓存）                          | 对应模块合入 + 无 legacy 引用                                                                             |
| `src/core/memoryCaches.ts`       | 模块内缓存（captions/library/translate）+ app-shell                                       | 对应模块合入 + 无 legacy 引用                                                                             |
| `src/core/netError.ts`           | `foundation/http`（错误分类）+ app-shell 错误文案                                         | app-shell 合入 + 走查 E1/E3 通过                                                                          |
| `src/core/networkDiagnose.ts`    | app-shell 自检页（C12）+ `foundation/http`                                                | app-shell 合入 + 走查 C12 通过                                                                            |
| `src/core/notifications.ts`      | `learning/plan.ts`（纯编排）+ app-shell notifications 适配器                              | app-shell 合入 + 走查 C13/D4 通过                                                                         |
| `src/core/persistStorage.ts`     | `foundation/kv`（防抖落盘）+ app-shell 持久化                                             | app-shell 合入 + 设置/仓库接入                                                                            |
| `src/core/playbackClock.ts`      | `player/state/clock`                                                                      | player 合入 + 播放器清单 A–J 通过                                                                         |
| `src/core/playerBridge.ts`       | `player/bridge`                                                                           | player 合入 + 播放器清单 I 段通过                                                                         |
| `src/core/playerFullscreen.ts`   | `player/state/fullscreen`                                                                 | player 合入 + 播放器清单 C 段通过                                                                         |
| `src/core/playerQuality.ts`      | `player/state/quality` + settings（画质偏好）                                             | player 合入 + 播放器清单 D 段通过                                                                         |
| `src/core/playerWebScript.ts`    | `player/bridge/script`                                                                    | player 合入 + 播放器清单 I 段通过 + 更新 `test/architecture/single-webview.test.ts`                       |
| `src/core/podcastPolicy.ts`      | `library/podcastPolicy.ts`                                                                | library 已合入 + app-shell 走查 B1 通过                                                                   |
| `src/core/reminder.ts`           | `learning/plan.ts`                                                                        | learning 已合入 + app-shell 走查 C13/D4 通过                                                              |
| `src/core/requestTimeout.ts`     | `foundation/http`（timeoutMs）+ `translate/constants`（normalizeRequestTimeoutMs）        | foundation/translate 已合入 + 调用方迁移                                                                  |
| `src/core/responsive.ts`         | app-shell / `src/ui` 响应式工具                                                           | app-shell 合入 + 走查 F2 通过                                                                             |
| `src/core/secrets.ts`            | `foundation/secrets.ts`                                                                   | foundation 已合入 + app-shell/translate/sync 接入 + 更新 `secrets-outside-secure-store.test.ts` allowlist |
| `src/core/selfCheck.ts`          | app-shell 自检页 + `foundation/log`                                                       | app-shell 合入 + 走查 C12 通过                                                                            |
| `src/core/settingsImport.ts`     | `sync/settingsImport.ts`                                                                  | sync 已合入 + app-shell 走查 C10 通过                                                                     |
| `src/core/settingsMigration.ts`  | `settings/migrate.ts`                                                                     | settings 已合入 + app-shell 首次启动迁移                                                                  |
| `src/core/settingsNormalize.ts`  | `settings/normalize.ts`                                                                   | settings 已合入                                                                                           |
| `src/core/settingsStabilize.ts`  | `settings/stabilize.ts`                                                                   | settings 已合入                                                                                           |
| `src/core/settingsSync.ts`       | `sync/settingsMerge.ts`                                                                   | sync 已合入 + app-shell 走查 C7 通过                                                                      |
| `src/core/sha256.ts`             | `foundation`（hash）/ `translate/hash.ts`                                                 | 对应模块合入 + 调用方迁移                                                                                 |
| `src/core/sleepTimer.ts`         | `player/state/sleepTimer`                                                                 | player 合入 + 播放器清单 H5/H6 通过                                                                       |
| `src/core/speechOptions.ts`      | `learning/speech.ts`                                                                      | learning 已合入 + app-shell 走查 C3 通过                                                                  |
| `src/core/srs.ts`                | `learning/srs.ts`                                                                         | learning 已合入 + app-shell 走查 A7/B11 通过                                                              |
| `src/core/startupTasks.ts`       | app-shell `StartupTasks`                                                                  | app-shell 合入 + 走查 A0 通过                                                                             |
| `src/core/storage.ts`            | `foundation/kv.ts`                                                                        | foundation 已合入 + 所有调用方迁移                                                                        |
| `src/core/store.ts`              | `learning`/`library`/`settings` 仓库 + app-shell 状态                                     | 全部模块合入 + app-shell 走查 A–F 通过 + 老数据迁移验证                                                   |
| `src/core/subtitleExport.ts`     | `captions/export.ts`                                                                      | captions-store 已合入 + 播放器清单 G8 通过                                                                |
| `src/core/subtitleTemplates.ts`  | `settings`（字幕模板）+ `src/ui` 字幕样式                                                 | settings 已合入 + app-shell 走查 C5 通过                                                                  |
| `src/core/subtitleWeights.ts`    | `src/ui` 字幕排版（app-shell）+ settings                                                  | app-shell 合入 + 走查 C5 通过                                                                             |
| `src/core/titleTranslation.ts`   | `library/titleTranslation.ts`                                                             | library 已合入 + app-shell feed 标题翻译走查通过                                                          |
| `src/core/transcriptLayout.ts`   | `player/ui` 逐句稿布局 + captions                                                         | player 合入 + 播放器清单 G 段通过                                                                         |
| `src/core/types.ts`              | 各模块 `types.ts`（settings/learning/library/youtube/sync）                               | 全部模块合入 + 无 legacy 引用                                                                             |
| `src/core/updateCache.ts`        | app-shell 更新检查服务                                                                    | app-shell 合入 + 走查 C8/C11 通过                                                                         |
| `src/core/updateIntegrity.ts`    | app-shell 更新检查服务                                                                    | app-shell 合入 + 走查 C8/C11 通过                                                                         |
| `src/core/utils.ts`              | `foundation` 纯函数 / 各模块纯函数                                                        | 调用方迁移完成                                                                                            |
| `src/core/videoAdapters.ts`      | `library/videoAdapters.ts`                                                                | library 已合入 + app-shell 走查 A6/B8/B9 通过                                                             |
| `src/core/videoThumbnails.ts`    | `library/videoThumbnails.ts`                                                              | library 已合入 + app-shell 走查 A1 通过                                                                   |
| `src/core/vocabulary.ts`         | `learning/vocabulary.ts`                                                                  | learning 已合入 + app-shell 走查 A5/A6/B11 通过                                                           |
| `src/core/watchProgress.ts`      | `learning/history.ts`                                                                     | learning 已合入 + app-shell 走查 A6/B9 通过                                                               |
| `src/core/webdavProfileModel.ts` | `sync/profiles.ts`                                                                        | sync 已合入 + app-shell 走查 C7 通过                                                                      |
| `src/core/webdavProfiles.ts`     | `sync/profiles.ts`                                                                        | sync 已合入 + app-shell 走查 C7 通过                                                                      |
| `src/core/webdavProviders.ts`    | `sync/profiles.ts`                                                                        | sync 已合入 + app-shell 走查 C7 通过                                                                      |
| `src/core/wordDetail.ts`         | **缺口**：translation 明确不在范围（KISA-10 handoff），归 learning/app-shell 查词/AI 详解 | 波次2/3 确认归属并接入后再删                                                                              |
| `src/core/wordLookup.ts`         | **缺口**：同上（查词缓存 `words:v1:`）                                                    | 波次2/3 确认归属并接入后再删                                                                              |

### 1.5 `src/core/translate` 遗留 23 个文件

删除前提：**player + app-shell 的翻译设置页（C2）、导出/导入（C10）、查词（A5）与播放器字幕/翻译链路（播放器清单 G/I）已切到新 `translate/translation.ts` 门面并走查通过**；新文件（`translation.ts`、`constants.ts`、`errors.ts`、`routing.ts`、`engineDragLayout.ts`、`openaiEndpoints.ts`、`systemLanguage.ts`、`apiKeys.ts`、`providerGate.ts`、`health.ts`、`hash.ts`、`types.ts`、`engines/**`、`session/**`、`cache/**`）保留。

| 遗留文件                                | 替代者                                                                | 备注           |
| --------------------------------------- | --------------------------------------------------------------------- | -------------- |
| `src/core/translate/ai.ts`              | `translate/engines/ai.ts`                                             |                |
| `src/core/translate/aiSegmentation.ts`  | **缺口**：AI 断句归学习/断句模块（KISA-10 明确不在 translation 范围） | 缺口，先补归属 |
| `src/core/translate/autoOrder.ts`       | `translate/routing.ts`                                                |                |
| `src/core/translate/batching.ts`        | `translate/session/batching.ts`                                       |                |
| `src/core/translate/cacheKey.ts`        | `translate/cache/cacheKey.ts`                                         |                |
| `src/core/translate/cacheSelection.ts`  | `translate/cache/cacheSelection.ts`                                   |                |
| `src/core/translate/config.ts`          | `translate/translation.ts` + `translate/engines/*`                    |                |
| `src/core/translate/credentials.ts`     | `translate/apiKeys.ts` + `foundation/secrets`                         |                |
| `src/core/translate/dragLayout.ts`      | `translate/engineDragLayout.ts`                                       |                |
| `src/core/translate/engineHealth.ts`    | `translate/health.ts` + `translate/providerGate.ts`                   |                |
| `src/core/translate/google.ts`          | `translate/engines/google.ts`                                         |                |
| `src/core/translate/google2.ts`         | `translate/engines/google2.ts`                                        |                |
| `src/core/translate/googleBatch.ts`     | `translate/engines/googleBatch.ts`                                    |                |
| `src/core/translate/index.ts`           | `translate/translation.ts`（新门面）                                  |                |
| `src/core/translate/language.ts`        | `translate/systemLanguage.ts` + `translate/routing.ts`                |                |
| `src/core/translate/microsoft.ts`       | `translate/engines/microsoft.ts`                                      |                |
| `src/core/translate/openaiProfiles.ts`  | `translate/openaiEndpoints.ts` + `settings/normalize.ts`              |                |
| `src/core/translate/requestGate.ts`     | `translate/providerGate.ts`                                           |                |
| `src/core/translate/schedule.ts`        | `translate/session/schedule.ts`                                       |                |
| `src/core/translate/session.ts`         | `translate/session/session.ts`                                        |                |
| `src/core/translate/settingsSecrets.ts` | `translate/apiKeys.ts` + `translate/credentials.ts`                   |                |
| `src/core/translate/system.ts`          | `translate/engines/system.ts`                                         |                |
| `src/core/translate/window.ts`          | `translate/session/window.ts`                                         |                |

### 1.6 `src/core/youtube` 遗留 17 个文件

删除前提：**app-shell 的 feed/channel/podcast/add-subscription/youtube-account 与 player 字幕链路已切到新 `youtube-data` 门面并走查通过**；新文件（`types.ts`、`guards.ts`、`html.ts`、`budget.ts`、`client.ts`、`captionProvider.ts`、`sources.ts`、`rssParse.ts`、`parsers/**`、`index.ts`）保留。

| 遗留文件                                  | 替代者                                                                                            | 备注           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------- |
| `src/core/youtube/audioTrackSelection.ts` | **缺口**：新 youtube-data 未含音轨选择（播放器清单 H8 需要；归 youtube-data 或 player/state）     | 缺口，先补归属 |
| `src/core/youtube/captionCache.ts`        | `captions/cache.ts`（新键 `subtitle-cache:v1:`）                                                  |                |
| `src/core/youtube/channel.ts`             | `youtube/sources.ts` + `youtube/client.ts`                                                        |                |
| `src/core/youtube/channelFeed.ts`         | `youtube/sources.ts`                                                                              |                |
| `src/core/youtube/channelMetadata.ts`     | `youtube/sources.ts`                                                                              |                |
| `src/core/youtube/channelVideos.ts`       | `youtube/sources.ts`                                                                              |                |
| `src/core/youtube/constants.ts`           | `library/feedConstants.ts` + `youtube/budget.ts`                                                  |                |
| `src/core/youtube/continuation.ts`        | `youtube/sources.ts`（无 continuation 游标：重拉去重、无新增即耗尽）                              |                |
| `src/core/youtube/homeFeed.ts`            | `library/feedRepository.ts`                                                                       |                |
| `src/core/youtube/innertube.ts`           | `youtube/client.ts` + `youtube/sources.ts`                                                        |                |
| `src/core/youtube/loginProbeScript.ts`    | **缺口**：登录探测脚本/白名单（KISA-9 依赖 Y；归 youtube-data 或 app-shell）                      | 缺口，先补归属 |
| `src/core/youtube/parse.ts`               | `youtube/parsers/**`                                                                              |                |
| `src/core/youtube/rss.ts`                 | `youtube/rssParse.ts`                                                                             |                |
| `src/core/youtube/search.ts`              | **缺口**：频道搜索（`searchChannels`）新 youtube-data 未暴露；归 youtube-data 或 app-shell 适配层 | 缺口，先补归属 |
| `src/core/youtube/takeout.ts`             | `library/subscriptions.ts`（`parseTakeoutCsv`）                                                   |                |
| `src/core/youtube/videoInfo.ts`           | `youtube/client.ts` + `youtube/sources.ts`                                                        |                |
| `src/core/youtube/videoInfoCache.ts`      | **缺口**：视频信息缓存（`video-meta:`）新 youtube-data 未含；归 youtube-data 或 library 缓存层    | 缺口，先补归属 |

### 1.7 `src/core/sync` 遗留 8 个文件

删除前提：**app-shell 的 WebDAV 设置页（C7）与同步接线已切到 `sync/facade.ts`；新旧 App 对同一 WebDAV 账户互通验证通过（见 §2.6）**；新文件（`autoSync.ts`、`config.ts`、`facade.ts`、`favoritesMerge.ts`、`merge.ts`、`profiles.ts`、`progressMerge.ts`、`progressThrottle.ts`、`sentencesMerge.ts`、`service.ts`、`settingsImport.ts`、`settingsMerge.ts`、`subscriptionsMerge.ts`、`transport.ts`、`types.ts`、`vocabularyMerge.ts`）保留。

| 遗留文件                         | 替代者                               |
| -------------------------------- | ------------------------------------ |
| `src/core/sync/collection.ts`    | `sync/merge.ts`                      |
| `src/core/sync/favorites.ts`     | `sync/favoritesMerge.ts`             |
| `src/core/sync/index.ts`         | `sync/facade.ts` + `sync/service.ts` |
| `src/core/sync/progress.ts`      | `sync/progressMerge.ts`              |
| `src/core/sync/sentences.ts`     | `sync/sentencesMerge.ts`             |
| `src/core/sync/subscriptions.ts` | `sync/subscriptionsMerge.ts`         |
| `src/core/sync/vocabulary.ts`    | `sync/vocabularyMerge.ts`            |
| `src/core/sync/webdav.ts`        | `sync/transport.ts`                  |

### 1.8 遗留测试与工具脚本

- `scripts/test-*.mjs`：**110 个**（旧 `npm run test:legacy` 的断言 oracle）。迁移去向见 KISA-11《legacy 测试迁移清单》与各模块 `__tests__`；未迁移的 UI/播放器断言由 app-shell/player 线程迁入 jest。删除前提：**所有断言已迁入 jest 且 `npm test` 全绿**。
- `scripts/run-tests.mjs`、`scripts/ts-module-loader.mjs`、`scripts/ts-resolve.mjs`：旧测试 runner 与 TS loader；删除前提同上，并移除 `package.json` 的 `test:legacy` 脚本。
- `.github/workflows/build.yml`：Android 与 iOS 两个 job 里都有 `for test in scripts/test-*.mjs; do node --no-warnings "$test"; done` 循环；删除旧测试时必须同步改为 `npm test`（jest）或移除该步骤，否则发版构建会因找不到测试文件失败。
- 一次性排查脚本（`scripts/inspect_*.mjs`、`scripts/inspect_*.py`、`scripts/export-seg-input.py`、`scripts/export_caption.py`、`scripts/list_caption_keys.py`）：开发期排查工具，非运行时依赖；可在收口清理 PR 中一并删除或移到 `.artifacts/` 归档（不入库）。
- 保留：`scripts/release-preview.mjs`（发版）、`scripts/quality/**`（质量门与性能采集）、`scripts/dev/device.sh`、`scripts/dev/cdp.mjs`、`scripts/dev/smoke.sh`、`scripts/gen-ios-tab-icons.mjs`（若 iOS 图标流程仍用）、`scripts/generate-icons.*`（图标生成）。

### 1.9 质量基线 / 架构测试清理

| 文件                                                     | 现状                                                                                                                                                                                                                                               | 清理动作                                                                                                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/quality/legacy-baseline.json`                    | `eslintIgnores` 列了 `app/**`、`src/ui/**`、`src/hooks/**`、`src/app/**`、`src/theme*`、`src/core/*.ts`、`src/core/feed/**`、`src/core/subscriptions/**`、旧 sync 8、旧 translate 23、旧 youtube 17 等；`prettierIgnores` 含 `app/**`、`src/**` 等 | 遗留文件删除后逐项移除；最终只保留真正需要豁免的生成物/配置（如 `modules/**`、`plugins/**`、`docs/**`、`assets/**`、`coverage/**`、`.artifacts/**`） |
| `.prettierignore`                                        | 与 baseline 对齐的旧路径清单                                                                                                                                                                                                                       | 同步移除旧路径；新代码全部纳入 Prettier                                                                                                              |
| `jest.config.js`                                         | `collectCoverageFrom` 已显式列新文件；`!src/core/sync/webdav.ts` 等排除项为旧文件                                                                                                                                                                  | 旧文件删除后移除对应排除项；新增 `src/player/**`、`src/app/**`、`src/ui/**` 的覆盖率登记（按波次2 交付）                                             |
| `test/architecture/single-webview.test.ts`               | `LEGACY_WEBVIEW_FILES` 硬编码 `app/player.tsx`、`app/youtube-account.tsx`、`src/hooks/useYoutubeLoginFlow.ts`、`src/ui/VideoStage.tsx`、`src/ui/playerRuntime.tsx`、`src/ui/youtube-login-probe.tsx`；并读取 `src/core/playerWebScript.ts`         | player 合入后改为断言新 `src/player/**` 唯一 WebView 文件与桥脚本；删除旧文件清单                                                                    |
| `test/architecture/secrets-outside-secure-store.test.ts` | `allowedLegacyImporters = new Set(['src/core/secrets.ts'])`                                                                                                                                                                                        | 删除 `src/core/secrets.ts` 后移除该 allowlist，只允许 `src/core/foundation/secure-store-adapter.ts`                                                  |
| `test/architecture/import-boundaries.test.ts`            | sync 检查里跳过 8 个旧 sync 文件                                                                                                                                                                                                                   | 旧 sync 删除后移除 skip 集合                                                                                                                         |
| `docs/player-perf-open-items.md`                         | 旧播放器性能待办（交接文档）                                                                                                                                                                                                                       | 收口时归档或删除（按文档政策，不作为依据）                                                                                                           |

### 1.10 缺口清单（收口前必须闭环，否则对应旧文件不能删）

|   # | 缺口                                                                                                                                           | 影响                                                   | 建议归属                                                            | 闭环判据                      |
| --: | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------- |
|  G1 | `src/core/youtube/search.ts`（频道搜索 `searchChannels`）新 `youtube-data` 未暴露                                                              | 旧 `add-subscription` 搜索频道依赖；删除旧文件会断功能 | youtube-data 扩展 `ChannelSource` 或 app-shell 适配层               | 新搜索链路走查 B6 通过        |
|  G2 | `src/core/youtube/audioTrackSelection.ts`（音轨选择）新 `youtube-data` 未含                                                                    | 播放器清单 H8 多音轨切换                               | youtube-data 或 player/state                                        | 播放器清单 H8 通过            |
|  G3 | `src/core/youtube/loginProbeScript.ts`（登录探测脚本/白名单）新模块未含                                                                        | YouTube 账户页（B7）与自检 C12 依赖                    | youtube-data 或 app-shell                                           | 走查 B7/C12 通过              |
|  G4 | `src/core/youtube/videoInfoCache.ts`（`video-meta:` 缓存）新模块未含                                                                           | 视频信息缓存/离线体验                                  | youtube-data 或 library 缓存层                                      | 对应缓存测试 + 走查通过       |
|  G5 | `src/core/translate/aiSegmentation.ts`（AI 断句）KISA-10 明确不在 translation 范围                                                             | 字幕 AI 断句（设置 C5 开关）                           | learning 或独立断句模块                                             | 归属确认并接入后走查 C5 通过  |
|  G6 | `src/core/wordDetail.ts` / `wordLookup.ts`（查词/AI 详解，`words:v1:`、`word-ai:v1:`）KISA-10 明确不在 translation 范围                        | 播放页点词查词（A5）                                   | learning 或 app-shell（依赖 translation）                           | 归属确认并接入后走查 A5 通过  |
|  G7 | 旧 `kissmobile:playerQualityPref` 画质偏好：新 `settings` 模型无 `playerQualityPref` 字段                                                      | 老用户画质偏好丢失（默认回 auto）                      | settings 注册表加字段或 player 配置接口迁移                         | 迁移方案确认 + 走查 C6/D 通过 |
|  G8 | 旧 `kissmobile.app` 设置/集合数据 → 新 `kissmobile:settings`、`kissmobile:learning.*.v1`、`kissmobile:library.subscriptions.v1` 的首次启动迁移 | 老用户升级后数据丢失                                   | app-shell 首次启动迁移（调用各仓库 `importLegacy` + settings 迁移） | 见 §2.6 老数据装载核对通过    |
|  G9 | 旧 `title-cache:` 键格式（`providerCacheScope\|target\|hash`）与新 `library/titleTranslation` 的 `titleScopeOf` JSON 数组格式不同              | 旧标题翻译缓存不命中（派生缓存，安全但浪费一次请求）   | 接受 miss 或首启清 `title-cache:` 前缀                              | 记录在 §2.4；不阻塞           |
| G10 | 旧 `search-history`、`diag:self-check` 键新壳未声明复用                                                                                        | 添加订阅搜索历史/自检记录丢失                          | app-shell 复用同名键或迁移                                          | 走查 B6/C12 通过              |

### 1.11 建议清理顺序（每个清理 PR 独立验证）

1. **PR-C1（player 遗留）**：`refactor/player` 合入 + 播放器清单 A–J 双机通过后，删除 `app/player.tsx` 旧实现、`src/ui/player/**`、`src/ui/player*.tsx`、`src/ui/Player*.tsx`、`src/ui/VideoStage.tsx`、`src/ui/WordLookupSheet.tsx`、`src/ui/Transcript*.tsx`、`src/ui/LandscapeSubtitlePositionControl.tsx`、`src/ui/SubtitlePositionSlider.tsx`、`src/ui/useKaraokeClock.ts`、`src/ui/usePlaybackClockValue.ts`、`src/ui/usePlayer*.ts`、`src/ui/useSubtitleExport.ts`、`src/ui/useWordLookup.ts`、`src/ui/useCueSearch.ts`、`src/ui/playerTapDecision.ts`、`src/ui/precisionRange.ts`、`src/ui/player-icons.tsx`、`src/ui/playerChrome.tsx`、`src/ui/playerHelpers.ts`、`src/ui/playerRuntime.tsx`、`src/ui/playerSheets.tsx`、`src/ui/playerStyles.ts`、`src/ui/FollowReadRecorder.tsx`、`src/ui/PopIcon.tsx`、`src/ui/PlayerSkeletons.tsx`、`src/ui/PlayerGestureLayer.tsx`；以及 `src/core/player*.ts`、`src/core/playbackClock.ts`、`src/core/sleepTimer.ts`、`src/core/playerWebScript.ts`、`src/core/playerBridge.ts`、`src/core/playerFullscreen.ts`、`src/core/playerQuality.ts`、`src/core/transcriptLayout.ts`、`src/core/subtitleExport.ts`、`src/core/cueIndex.ts`、`src/core/cueSearch.ts`、`src/core/captionStatus.ts`；同步更新 `single-webview.test.ts`。注意：`src/ui/subtitleOptions.ts`、`subtitleStyle.ts`、`subtitleTypography.ts`、`weight-picker.tsx`、`sentenceSegmentation.ts`、`transcriptScroll.ts` 与 `src/core/subtitleWeights.ts` 同时被旧 `app/settings/subtitle.tsx` 使用，留到 PR-C2（app-shell 合入后）再删。
2. **PR-C2（app-shell 遗留）**：`refactor/app-shell` 合入 + 走查 A–F 双机通过后，删除旧 `app/**` 30 路由（新路由同名替换）、旧 `src/ui/**` 剩余、旧 `src/hooks/**`、`src/theme.ts`/`src/themePalette.ts`/`src/tokens.ts`，以及 `src/core/*.ts` 中归 app-shell 的文件（`deepLink.ts`、`responsive.ts`、`selfCheck.ts`、`startupTasks.ts`、`appUpdate.ts`、`updateCache.ts`、`updateIntegrity.ts`、`cacheStats.ts`、`appCache.ts`、`exportCleanup.ts`、`loadIssueCopy.ts`、`netError.ts`、`networkDiagnose.ts`、`notifications.ts`、`persistStorage.ts`、`subtitleTemplates.ts`、`memoryCaches.ts`、`lruMap.ts`、`sha256.ts`、`utils.ts`、`i18n*.ts`、`types.ts`、`store.ts`、`storage.ts`、`secrets.ts`、`defaults.ts`、`settings*.ts`、`feed*.ts`、`podcastPolicy.ts`、`videoAdapters.ts`、`videoThumbnails.ts`、`titleTranslation.ts`、`vocabulary.ts`、`srs.ts`、`learningStats.ts`、`watchProgress.ts`、`reminder.ts`、`speechOptions.ts`、`webdav*.ts`、`http.ts`、`requestTimeout.ts`、`cacheKeys.ts`、`cacheExpiry.ts` 等——按 §1.4 逐行前提执行，不满足前提的留到后续 PR）。
3. **PR-C3（core 遗留收尾）**：按 §1.4–§1.7 删除旧 translate 23、旧 youtube 17、旧 sync 8、`src/core/feed/**`、`src/core/subscriptions/**` 及剩余 `src/core/*.ts`；先闭环 §1.10 缺口 G1–G6。
4. **PR-C4（测试与基线收尾）**：删除 `scripts/test-*.mjs`（110）、`scripts/run-tests.mjs`、`scripts/ts-module-loader.mjs`、`scripts/ts-resolve.mjs`；更新 `package.json`（移除 `test:legacy`）、`.github/workflows/build.yml`（旧测试循环改 `npm test`）、`config/quality/legacy-baseline.json`、`.prettierignore`、`jest.config.js`、`test/architecture/*.test.ts`；删除/归档 `docs/player-perf-open-items.md`。
5. **收尾验证门**（每个清理 PR 都跑）：`rg` 确认无旧路径引用；`npx tsc --noEmit`；`npm run lint`；`npm test`；`npm run test:coverage`；`npm run check:arch`；`bash scripts/dev/smoke.sh --help`；CI 5 项全绿。

复核命令（清理前可重跑）：

```bash
# 列出仍被引用的旧路径（应随清理逐步归零）
rg -n "from ['\"](@/)?(src/core/(feed|subscriptions|translate/(ai|aiSegmentation|autoOrder|batching|cacheKey|cacheSelection|config|credentials|dragLayout|engineHealth|google|google2|googleBatch|index|language|microsoft|openaiProfiles|requestGate|schedule|session|settingsSecrets|system|window)|youtube/(audioTrackSelection|captionCache|channel|channelFeed|channelMetadata|channelVideos|constants|continuation|homeFeed|innertube|loginProbeScript|parse|rss|search|takeout|videoInfo|videoInfoCache)|sync/(collection|favorites|index|progress|sentences|subscriptions|vocabulary|webdav))|src/ui/|src/hooks/|src/theme|src/tokens)" app src test
```

## 2. WebDAV 文件格式与存储键兼容性核对清单

核对基线：旧实现（`dev@6ecd5eb` 的 `src/core/sync/*`、`src/core/storage.ts`、`src/core/store.ts`、`src/core/secrets.ts`、`src/core/translate/*`、`src/core/youtube/*`）对照新实现（`refactor/main@8a6df3b` 的 `src/core/sync/*`、`src/core/foundation/*`、`src/core/learning/*`、`src/core/library/*`、`src/core/translate/*`、`src/core/captions/*`）。

### 2.1 WebDAV 文件格式（6 个文件，逐字节兼容）

| 文件                 | 版本 | 形状                                                                                                                                                         | 合并语义                                                                                                       | 旧实现                                        | 新实现                                        | 兼容判定                                                            |
| -------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- |
| `subscriptions.json` | 2    | `{ version:2, updatedAt, orderUpdatedAt, items, deleted }`                                                                                                   | 并集 + tombstone；顺序按 `orderUpdatedAt` 较新一方；新增项按 `addedAt` 倒序置顶；频道统计字段互补              | `src/core/sync/index.ts` + `subscriptions.ts` | `sync/service.ts` + `subscriptionsMerge.ts`   | ✅ 一致（`docs/architecture/sync.md` + golden fixtures）            |
| `favorites.json`     | 2    | `{ version:2, updatedAt, items: SyncedFavorite[], deleted }`；`SyncedFavorite` 仅 `videoId/title/author/thumbnail?/savedAt`                                  | 并集 + tombstone；本地非空字段优先；进度只走 `progress.json`                                                   | `sync/favorites.ts`                           | `sync/favoritesMerge.ts`                      | ✅ 一致（旧 `favorites.ts` 同形状）                                 |
| `sentences.json`     | 2    | `{ version:2, updatedAt, items: SentenceFavorite[], deleted }`；上限 500                                                                                     | 并集 + tombstone；按 `savedAt` 新者优先                                                                        | `sync/sentences.ts`                           | `sync/sentencesMerge.ts`                      | ✅ 一致                                                             |
| `vocabulary.json`    | 2    | `{ version:2, updatedAt, items: WordEntry[], deleted }`；上限 2000                                                                                           | 并集 + tombstone；时间取 `max(updatedAt, createdAt)`                                                           | `sync/vocabulary.ts`                          | `sync/vocabularyMerge.ts`                     | ✅ 一致                                                             |
| `progress.json`      | 1    | `{ version:1, updatedAt, items: ProgressItem[], deleted }`；`ProgressItem` 含 `videoId/title?/author?/thumbnail?/resumeAt?/duration?/progress/lastWatchedAt` | 并集 + tombstone；`lastWatchedAt` 新者决定 `resumeAt`（含 0）；`progress` 单调取大；只上传最近 30 天最新 60 条 | `sync/progress.ts`                            | `sync/progressMerge.ts`                       | ✅ 一致                                                             |
| `settings.json`      | 1/2  | `{ version:2, updatedAt, stamps, settings: { sourceLang, targetLang, learningLang } }`；v1 无 `stamps`                                                       | 字段级 last-writer-wins：v2 按 `stamps` 逐键比较；v1 用整文件 `updatedAt`；只写三个语言键                      | `sync/index.ts` + `settingsSync.ts`           | `sync/settingsMerge.ts` + `settingsImport.ts` | ✅ 一致（`SYNCED_SETTING_KEYS` 与 `SETTINGS_SYNCED_KEYS` 均为三键） |

传输与目录约定（旧 `sync/webdav.ts` vs 新 `sync/transport.ts`）：

| 项       | 旧实现                                                                                                       | 新实现                                                          | 兼容判定 |
| -------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | -------- |
| 默认目录 | `Kissly`，支持多级目录（逐级 MKCOL）                                                                         | 同左（`ensureFolder` 逐级 MKCOL，201/200/204/301/405 视为成功） | ✅       |
| 路径编码 | 逐段 `encodeURIComponent`，base 末尾斜杠归一化                                                               | 同左（`buildWebdavUrl` / `encodeWebdavPath`）                   | ✅       |
| 请求头   | `GET` `Accept: application/json`；`PUT` `Content-Type: application/json; charset=utf-8`；`If-Match` 412 冲突 | 同左；`PROPFIND Depth: 0` 测试连接                              | ✅       |
| 鉴权     | `Basic base64(utf8(username:password))`                                                                      | 同左                                                            | ✅       |
| 错误映射 | 401/403 鉴权失败；超时/网络错误；200 非 JSON 报错不覆盖                                                      | `AppError(kind: auth/network/parse)`；坏 JSON 不覆盖远端        | ✅       |
| 文件集合 | 6 个 json（不新增文件）                                                                                      | 同左（`SYNC_FILES` 6 项）                                       | ✅       |
| 同步流程 | 单飞；412 重读重合并重试；progress best-effort；settings 最后写                                              | 同左（`service.ts` / `facade.ts`）                              | ✅       |

### 2.2 本地存储键（AsyncStorage）

| 键（逻辑键 / 实际 AsyncStorage 键） | 旧实现                                                                                        | 新实现                                                                                                                      | 兼容判定  | 收口动作                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------- |
| 命名空间                            | `src/core/storage.ts` `NS = 'kissmobile:'`                                                    | `foundation/kv.ts` `LEGACY_STORAGE_NAMESPACE = 'kissmobile:'`                                                               | ✅ 一致   | 无                                                                              |
| 主状态快照                          | `kissmobile.app`（zustand persist `name: 'kissmobile.app'`，**点号、无 `kissmobile:` 前缀**） | 新模块不直接读；app-shell 首次启动迁移需 `AsyncStorage.getItem('kissmobile.app')`                                           | ⚠️ 需迁移 | app-shell 首启读取并分发到新键（见 §2.5）                                       |
| 设置                                | 旧：`kissmobile.app` 的 `settings` 切片（含 `webdav.password` 置空）                          | 新：`kissmobile:settings`（`createKvSettingsRepository(kv, 'settings')`）                                                   | ⚠️ 需迁移 | 首启读 `kissmobile.app.settings` → `resolveSettings` → 写 `kissmobile:settings` |
| 生词                                | 旧：`kissmobile.app.vocabulary` + `vocabularyTombstones`                                      | 新：`kissmobile:learning.vocabulary.v1`（`{version:1,items,deleted}`）                                                      | ⚠️ 需迁移 | `VocabularyRepository.importLegacy(raw)`（幂等并集）                            |
| 句子收藏                            | 旧：`kissmobile.app.sentenceFavorites` + `sentenceTombstones`                                 | 新：`kissmobile:learning.sentences.v1`                                                                                      | ⚠️ 需迁移 | `SentenceFavoritesRepository.importLegacy(raw)`                                 |
| 视频收藏                            | 旧：`kissmobile.app.favorites` + `favoriteTombstones`                                         | 新：`kissmobile:learning.favorites.v1`                                                                                      | ⚠️ 需迁移 | `FavoritesRepository.importLegacy(raw)`                                         |
| 历史                                | 旧：`kissmobile.app.history` + `historyTombstones`                                            | 新：`kissmobile:learning.history.v1`                                                                                        | ⚠️ 需迁移 | `HistoryRepository.importLegacy(raw)`                                           |
| 订阅                                | 旧：`kissmobile.app.subscriptions` + `subscriptionTombstones` + `subscriptionOrderUpdatedAt`  | 新：`kissmobile:library.subscriptions.v1`（`{version:1,items,deleted,orderUpdatedAt}`）                                     | ⚠️ 需迁移 | `SubscriptionRepository.importLegacy(raw)`                                      |
| 设置同步时间戳                      | 旧：`kissmobile.app.settingsStamps` / `settingsUpdatedAt`                                     | 新：由 sync `SettingsSource` 维护（`load()` → `{settings, stamps, updatedAt}`）                                             | ⚠️ 需迁移 | app-shell 首启从 `kissmobile.app` 读出并交给 sync `SettingsSource`              |
| 上次同步时间                        | 旧：`kissmobile.app.lastSyncAt`                                                               | 新：sync `onStatus` / app-shell 状态（未持久化到 core）                                                                     | ⚠️ 需迁移 | app-shell 首启读 `lastSyncAt` 初始化「上次同步」显示                            |
| YouTube 登录状态/头像               | 旧：`kissmobile.app.youtubeLoginStatus` / `youtubeLoginCheckedAt` / `youtubeAvatar`           | 新：app-shell 状态（core 无对应键）                                                                                         | ⚠️ 需迁移 | app-shell 首启读入或重新探测（B7）                                              |
| WebDAV 多配置                       | 旧：`kissmobile:webdavProfiles:v1`（`loadJson('webdavProfiles:v1')`）                         | 新：`kissmobile:webdavProfiles:v1`（`sync/profiles.ts` `WEBDAV_PROFILES_STORAGE_KEY = 'webdavProfiles:v1'` 经 kv 命名空间） | ✅ 一致   | 无（密码在 SecureStore，见 §2.3）                                               |
| 画质偏好                            | 旧：`kissmobile:playerQualityPref`（`auto` / `highres` / `hd2160` / …）                       | 新：settings 无 `playerQualityPref` 字段（缺口 G7）                                                                         | ❌ 缺口   | 确认迁移方案（settings 加字段或 player 配置接口）                               |
| 添加订阅搜索历史                    | 旧：`kissmobile:search-history`（`string[]`）                                                 | 新：app-shell 未声明（缺口 G10）                                                                                            | ⚠️ 待确认 | app-shell 复用同名键或迁移                                                      |
| 自检记录                            | 旧：`kissmobile:diag:self-check`                                                              | 新：app-shell 未声明（缺口 G10）                                                                                            | ⚠️ 待确认 | app-shell 复用同名键或改为不持久化                                              |

### 2.3 SecureStore 密钥键（`kissmobile.secret.*`）

| 键           | 旧实现                                                           | 新实现                                                                         | 兼容判定 |
| ------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------- |
| 前缀         | `src/core/secrets.ts` `PREFIX = 'kissmobile.secret.'`            | `foundation/secrets.ts` `SECRET_KEY_PREFIX = 'kissmobile.secret.'`             | ✅ 一致  |
| 翻译引擎 Key | `deepseek`、`siliconflow`、`openrouter`、`openaiProfile-<id>`    | 同左（`SecretName` 联合类型 + `normalizeOpenAiProfiles` 规范化 id）            | ✅ 一致  |
| WebDAV 密码  | `webdavPassword`、`webdavProfile-<id>`                           | 同左（`resolveWebdavConfig` 回退 `webdavPassword`）                            | ✅ 一致  |
| 安全约束     | 密钥不进 `kissmobile.app`（`partialize` 置空 `webdav.password`） | `settings.json` 只含三语言键；`redactSettingsForExport` 置空密码；架构测试执法 | ✅ 一致  |

### 2.4 缓存键（派生数据，非用户数据）

| 键前缀                       | 旧实现                                                                                                                       | 新实现                                                                                                                                             | 兼容判定              | 说明                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `cues:v4:`                   | `translate/cacheKey.ts`：`cues:v4:<videoId>:<trackKey>:<source>:<target>:<providerCacheScope>`；载荷 `{at,value}`；TTL 30 天 | `translate/cache/cacheKey.ts` 同格式；`translate/cache/cache.ts` 同 `{at,value}` 载荷 + 30 天 TTL                                                  | ✅ 逐字节一致         | 老用户已有译文直接命中（KISA-10 handoff 已确认）                                                                                   |
| `title-cache:`               | `translate/index.ts` + `translate/cacheKey.ts`：键 `${providerCacheScope}\|${target}\|${hash}`，值为原始字符串               | `translate/cache/cacheKey.ts` 同格式；`library/titleTranslation.ts` 用 `titleScopeOf` JSON 数组格式 `${scope}\|${target}\|${hash}`，值为原始字符串 | ⚠️ 部分兼容           | 新 translate 服务命中旧键；新 library 标题翻译不命中旧键（派生缓存，安全 miss）；建议首启或清理时清 `title-cache:` 前缀（缺口 G9） |
| `captions:v3:` / `captions:` | `youtube/captionCache.ts`：`captions:v3:<videoId>:<learningLang>`                                                            | `captions/cache.ts`：`subtitle-cache:v1:<videoId>:<lang>`（元数据 KV + NDJSON 文件）                                                               | ❌ 不迁移（派生缓存） | 旧字幕缓存不命中；`GLOBAL_CACHE_PREFIXES` 仍含 `captions:`，清理缓存可清旧键                                                       |
| `feed:home-pool`             | `youtube/homeFeed.ts`：`{at, updatedAt, items, cursors?}`                                                                    | `library/feedRepository.ts`：`{updatedAt, items}`；`readCache` 容忍额外字段                                                                        | ✅ 兼容读取           | 旧缓存可被新仓库读取（`updatedAt`/`items` 均在）；写回时丢弃 `at`/`cursors`                                                        |
| `channel:first:`             | `youtube/channelVideos.ts`：`{updatedAt, items, ...}`                                                                        | `library/feedRepository.ts`：`{updatedAt, items, exhausted}`                                                                                       | ✅ 兼容读取           | 同上                                                                                                                               |
| `video-meta:`                | `youtube/videoInfoCache.ts`                                                                                                  | 新模块未含（缺口 G4）                                                                                                                              | ⚠️ 缺口               | 保留旧键或由 youtube-data 补缓存层                                                                                                 |
| `words:v1:` / `word-ai:v1:`  | `wordLookup.ts` / `wordDetail.ts`                                                                                            | 新模块未含（缺口 G6）                                                                                                                              | ⚠️ 缺口               | 归属确认后迁移或清理                                                                                                               |
| `ai-seg:v1:`                 | `translate/aiSegmentation.ts`                                                                                                | 新模块未含（缺口 G5）                                                                                                                              | ⚠️ 缺口               | 同上                                                                                                                               |
| `playerQualityPref`          | `playerQuality.ts`                                                                                                           | settings 无字段（缺口 G7）                                                                                                                         | ❌ 缺口               | 见 §2.2                                                                                                                            |

### 2.5 老数据迁移路径（app-shell 首次启动必须实现）

1. 读取 `AsyncStorage.getItem('kissmobile.app')`（注意是点号键，不是 `kissmobile:` 命名空间），`JSON.parse` 后取 `state` 字段（zustand persist 信封 `{state, version}`）。
2. **设置**：`state.settings` → `resolveSettings`（migrate → normalize → stabilize）→ 写入 `kissmobile:settings`；`state.settingsStamps` / `state.settingsUpdatedAt` 交给 sync `SettingsSource`。
3. **学习数据**：`createLearningRepositories({ kv }).importLegacy(state)`（幂等并集：`vocabulary/vocabularyTombstones/sentenceFavorites/sentenceTombstones/favorites/favoriteTombstones/history/historyTombstones`）。
4. **订阅**：`createSubscriptionRepository({ kv }).importLegacy(state)`（`subscriptions/subscriptionTombstones/subscriptionOrderUpdatedAt`）。
5. **WebDAV 多配置**：`kissmobile:webdavProfiles:v1` 键名不变，直接可读；密码在 SecureStore `kissmobile.secret.webdavPassword` / `webdavProfile-<id>`，键名不变。
6. **其余状态**：`lastSyncAt`、`youtubeLoginStatus`、`youtubeLoginCheckedAt`、`youtubeAvatar` 由 app-shell 读入或重新探测；`playerQualityPref`、`search-history`、`diag:self-check` 按 §1.10 缺口处理。
7. **幂等与保留**：迁移完成后保留 `kissmobile.app` 原键（不删除，便于回滚/旧版回退），新键写入后以新键为准；重复启动不重复导入（`importLegacy` 幂等）。

### 2.6 波次3 核对步骤（真机执行，待波次3）

**A. 老数据装载（旧 → 新）**

1. 在 knny 安装旧版 `dev` 调试包（或旧 release APK），登录/配置并造数据：改 3 项设置（语言/主题/字幕样式）、订阅 ≥2 频道、收藏 1 视频 + 1 句子、生词本 2 词、历史 2 条、WebDAV 配置 1 套（可指向测试 WebDAV）。
2. 用 `adb -s <serial> shell run-as com.kissly.app` 或 `adb exec-out run-as com.kissly.app cat databases/RKStorage` 导出/记录 AsyncStorage 键（debug 包可 `run-as`；release 包不可，需用 debug 包验证数据层）。
3. 覆盖安装新版（`adb -s <serial> install -r <new-app-debug.apk>`，保留数据），启动后逐项核对：设置值、订阅列表与顺序、收藏、句子收藏、生词本、历史、WebDAV 配置与上次同步时间、画质偏好（若已迁移）。
4. 核对 AsyncStorage 新键：`kissmobile:settings`、`kissmobile:learning.vocabulary.v1`、`kissmobile:learning.sentences.v1`、`kissmobile:learning.favorites.v1`、`kissmobile:learning.history.v1`、`kissmobile:library.subscriptions.v1`、`kissmobile:webdavProfiles:v1`；旧键 `kissmobile.app` 仍在。
5. 核对 SecureStore：`kissmobile.secret.deepseek` 等 Key 仍可用（设置页显示已保存/掩码，不出现明文）。

**B. 跨版本 WebDAV 互通（旧 ↔ 新）**

1. 旧 App 配置 WebDAV → 同步（生成/更新 6 个 json）→ 记录远端文件内容（`curl`/WebDAV 客户端下载 `Kissly/*.json`）。
2. 新 App 配置同一 WebDAV 账户 → 同步 → 核对 6 个文件版本号/字段/条目与旧 App 一致；新 App 新增/删除一条订阅、收藏、生词、历史、改语言，再同步。
3. 旧 App 再同步 → 核对新 App 的改动被旧 App 正确合并（并集 + tombstone；顺序/进度语义正确）。
4. 冲突场景：两台设备同时改同一文件触发 412 → 新 App 重读重合并重试成功，不丢编辑。
5. 坏文件场景：远端写入非 JSON → 新 App 报 `parse` 错误且不覆盖远端。

**C. 缓存键核对**

1. 旧 App 播放带字幕视频并翻译 → 产生 `kissmobile:cues:v4:*`；覆盖安装新 App 后打开同一视频同一语言/引擎 → 译文直接命中（不重新请求）。
2. 旧 App 产生 `kissmobile:title-cache:*` → 新 App 标题翻译：新 translate 服务可命中旧格式；新 library 标题翻译 miss 属预期（记录）。
3. 旧 App 产生 `kissmobile:feed:home-pool` / `channel:first:*` → 新 App feed 首屏可读旧缓存（或按 TTL 刷新）。

**D. 核对记录表（放 `.artifacts/wave3-compat-<YYYYMMDD>/`）**

| 编号 | 核对项                                       | 设备                 | 结果（通过/失败/阻塞） | 证据 | 备注           |
| ---- | -------------------------------------------- | -------------------- | ---------------------- | ---- | -------------- |
| C1   | 老设置迁移到 `kissmobile:settings`           | 小米15 Pro / 红米K50 | 待波次3                |      |                |
| C2   | 老学习数据迁移（生词/句子/收藏/历史）        | 双机                 | 待波次3                |      |                |
| C3   | 老订阅迁移（含顺序/tombstone）               | 双机                 | 待波次3                |      |                |
| C4   | WebDAV 多配置与 SecureStore 密码             | 双机                 | 待波次3                |      |                |
| C5   | 旧→新 WebDAV 同步互通                        | 双机                 | 待波次3                |      |                |
| C6   | 新→旧 WebDAV 同步互通                        | 双机                 | 待波次3                |      |                |
| C7   | 412 冲突重试                                 | 双机                 | 待波次3                |      |                |
| C8   | 坏 JSON 不覆盖远端                           | 双机                 | 待波次3                |      |                |
| C9   | `cues:v4:` 译文命中                          | 双机                 | 待波次3                |      |                |
| C10  | `feed:home-pool` / `channel:first:` 兼容读取 | 双机                 | 待波次3                |      |                |
| C11  | 画质偏好/搜索历史/自检键（缺口 G7/G10）      | 双机                 | 待波次3                |      | 按拍板方案核对 |

### 2.7 兼容性结论与风险

- **WebDAV 文件格式与传输协议：完全兼容**（6 个文件、版本号、字段、合并语义、目录/编码/鉴权/412 均与旧实现一致，已有 golden fixtures 与 fake 传输层互通测试）。
- **SecureStore 密钥键：完全兼容**（`kissmobile.secret.*` 前缀与全部键名一致）。
- **AsyncStorage：命名空间一致，但用户数据键发生迁移**（旧 `kissmobile.app` 单快照 → 新 `kissmobile:settings` + `kissmobile:learning.*.v1` + `kissmobile:library.subscriptions.v1`）。**这是收口前最高优先级的兼容项**：app-shell 必须实现 §2.5 的首次启动迁移，并在波次3 按 §2.6 核对；否则老用户升级后设置/收藏/生词/历史/订阅会「消失」。
- **缓存键**：`cues:v4:` 完全兼容；`feed:home-pool`/`channel:first:` 兼容读取；`title-cache:` 部分兼容（派生缓存 miss 可接受）；`captions:v3:` → `subtitle-cache:v1:` 不迁移（派生缓存，可清旧键）。
- **缺口**：`playerQualityPref`（G7）、`search-history`/`diag:self-check`（G10）、`video-meta:`（G4）、`words:v1:`/`word-ai:v1:`（G6）、`ai-seg:v1:`（G5）需在收口前确认归属与迁移方案。

## 3. `refactor/main → dev` 收口步骤

### 3.1 合并前门禁（全部满足才可合并）

|   # | 门禁                               | 判据                                                                                                                             | 证据                                                   |
| --: | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
|   1 | 波次2 全部 PR 合入 `refactor/main` | `refactor/player`（KISA-12）、`refactor/app-shell`（KISA-13）等已合并；`refactor/main` CI 5 项全绿                               | GitHub Actions / PR 列表                               |
|   2 | 双真机冒烟                         | `bash scripts/dev/smoke.sh --device all --tag wave3-final` 两台真机全部 pass（启动、无崩溃、8 路由截图/前台检查）                | `.artifacts/smoke/<ts>-wave3-final/results.csv` + 截图 |
|   3 | 播放器真机清单                     | KISA-8《player 真机验证清单》A–J 两台真机通过（或跳过项经 Captain 确认）                                                         | `handoffs/KISA-8/player-真机验证结果-<日期>.md`        |
|   4 | app-shell 真机走查                 | KISA-9《app-shell 真机走查清单》A 段双机全过（含读屏）；B/C 无 P0/P1；D/E/F 有结论                                               | 走查记录 + `.artifacts/walk-*`                         |
|   5 | 老数据装载                         | §2.6 A 通过（设置/学习/订阅/WebDAV 配置迁移）                                                                                    | `.artifacts/wave3-compat-*/`                           |
|   6 | 跨版本 WebDAV 互通                 | §2.6 B 通过（旧→新、新→旧、412、坏 JSON）                                                                                        | `.artifacts/wave3-compat-*/`                           |
|   7 | 性能预算                           | `docs/architecture/performance.md` P1–P6 在两台真机实测并冻结数值（未达标项有根因记录与 Captain 裁定）                           | `.artifacts/perf/*` + performance.md 回填              |
|   8 | i18n / a11y 审计                   | 三语字典键一致；UI 无未包裹 CJK；读屏核心路径（F4）通过；对比度/字号（F2/F3）通过                                                | 审计清单 + 走查记录                                    |
|   9 | 清理完成或明确延期                 | §1 清理 PR 已合并，或 Captain 明确同意把剩余清理作为收口后首个 PR（需列出未删清单与风险）                                        | 清理 PR / Captain 记录                                 |
|  10 | 质量门                             | `npx tsc --noEmit` 0 错；`npm run lint` 0 违规；`npm test` 全绿；`npm run test:coverage` 全 PASS；`npm run check:arch` 全绿      | 本地 + CI 日志                                         |
|  11 | 安全与卫生                         | 无密钥/`.env`/`.artifacts`/`.kissly-local.md` 入库；`git diff --stat origin/dev...origin/refactor/main` 范围审阅；依赖变更已报备 | diff 审阅记录                                          |
|  12 | 文档                               | `docs/architecture/*.md` 与实现一致；`docs/architecture/performance.md` 已回填；README 版本/发布说明准备就绪                     | 文档 diff                                              |

### 3.2 合并方式

前提：`dev` 在重构期间冻结（当前 `dev` tip = `6ecd5eb`，`refactor/main` 从它切出）。先确认拓扑：

```bash
git fetch origin
git merge-base --is-ancestor origin/dev origin/refactor/main && echo "dev 是 refactor/main 的祖先（可快进）" || echo "dev 已前进，需要 merge commit / 解冲突"
git log --oneline origin/dev..origin/refactor/main | head -20
```

**推荐方式：`--no-ff` 合并提交**（保留「重构收口」边界，便于回溯与回滚；`dev` 未前进时也显式留 merge commit）：

```bash
git checkout dev
git pull --ff-only origin dev
git merge --no-ff origin/refactor/main -m "merge: refactor/main 收口合入 dev"
# 若 dev 在冻结后合入过 dev-b/dev-c 导致冲突：逐个解决冲突，保留重构侧新实现，
# 不要回退到旧实现；解决后 git add <files> && git commit --no-edit
npx tsc --noEmit && npm run lint && npm test && npm run test:coverage
git push origin dev
```

- 若团队偏好线性历史且 `dev` 未前进：可用 `git merge --ff-only origin/refactor/main` 快进（不产生 merge commit）；两种方式都**禁止 force push**、**禁止改写已发布 tag**。
- 合并后立即在 `dev` 上打一个收口标记 tag（可选，便于回溯）：`git tag -a refactor-complete -m "refactor/main 收口合入 dev" && git push origin refactor-complete`（非发版 tag，不触发构建；`v*` 才触发）。
- 合并后 `refactor/*` 分支保留至发版稳定后再归档/删除；`refactor-start` tag 保留。

### 3.3 合并前回归命令清单（在 `refactor/main` 最新 head 上执行）

```bash
git fetch origin && git checkout refactor/main && git pull --ff-only origin refactor/main
git status --short                      # 必须干净
npx tsc --noEmit                        # 0 错
npm run lint                            # ESLint + Prettier 0 违规
npm test                                # jest 全绿
npm run test:coverage                   # 覆盖率门全 PASS
npm run check:arch                      # 架构执法测试全绿
# 若旧测试尚未退役：npm run test:legacy（110/110）
bash scripts/dev/smoke.sh --help        # 脚本自检
bash scripts/dev/smoke.sh --device all --tag wave3-final   # 双真机冒烟（待波次3）
```

真机回归（knny，双机）：

- 冒烟：`bash scripts/dev/smoke.sh --device all --tag wave3-final`（启动 + 8 路由截图 + 崩溃扫描）。
- 播放器清单：KISA-8 A–J（手势/横竖屏/画质/后台续播/广告时钟/字幕窗口/倍速精听睡眠/桥健壮性/性能）。
- 壳走查：KISA-9 A–F（核心路径双机 + 读屏、其余 Tab/设置/深链通知/错误三态/主题字号无障碍）。
- 老数据与 WebDAV：§2.6 A/B。
- 性能：`scripts/quality/perf-cold-start.sh`、`perf-feed-fps.sh`、`perf-player-enter.sh`、`perf-memory.sh` 双机采集并回填 `docs/architecture/performance.md`。

### 3.4 发版前检查清单（按 README「发布版本」）

- [ ] 版本号：`package.json` `version` 更新（预览版用 `npm run release:preview`，正式版手动）；`app.json` `ios.buildNumber` 与 `android.versionCode` 递增。
- [ ] 发布说明：新增 `.github/release-notes/v<version>.md`（预览版由 `release:preview` 生成模板后补全）。
- [ ] 依赖与许可：若新增/升级依赖，更新 `THIRD_PARTY_NOTICES.md` 并确认 `npm audit --omit=dev` 策略通过。
- [ ] 提交并推送 `dev`：`git add <相关文件> && git commit -m "chore(release): <version>" && git push origin dev`（只提交发版相关文件，禁止 `git add -A`）。
- [ ] 打并推送 tag：`git tag v<version> && git push origin v<version>`（tag 打在 `dev` 发版提交上；不覆盖已发布 tag）。
- [ ] 确认工作流已触发：GitHub Actions → Build Kissly apps（推 `v*` tag 自动触发；也可手动 Run workflow）。按 AGENTS.md：确认已触发即可结束，不等待构建完成。
- [ ] 发版后：在 GitHub 查看 Release 结果；`dev` 冻结解除，恢复日常开发流程；`refactor/*` 分支归档。

### 3.5 回滚预案

- 合并后若发现阻断性回归：在 `dev` 上 `git revert -m 1 <merge-sha>`（`--no-ff` 合并提交）并推送 `dev`；**禁止 force push / 改写历史**。
- 回滚期间保留 `refactor/main` 与 `refactor-complete` tag，修复后在 `refactor/main` 上继续提交并重新走收口门禁。
- 已发布 tag 不删除、不覆盖；如需修复发版，递增版本号发新 tag。

## 附录：本次分析复核命令

```bash
# 统计遗留文件分组（与 §1.1 对齐）
git ls-tree -r --name-only 6ecd5eb src/core/translate/ | grep -v '/$' | wc -l   # 23
git ls-tree --name-only 6ecd5eb src/core/youtube/ | grep -v '/$' | wc -l       # 17
git ls-tree --name-only 6ecd5eb src/core/sync/ | grep -v '/$' | wc -l          # 8
git ls-tree --name-only 6ecd5eb src/core/ | grep -v '/$' | wc -l               # 67 个顶层 .ts
ls scripts/test-*.mjs | wc -l                                                  # 110
# 新模块是否引用遗留文件（应为空）
rg -n "from ['\"]\.\./(feed|subscriptions|translate/(ai|aiSegmentation|autoOrder|batching|cacheKey|cacheSelection|config|credentials|dragLayout|engineHealth|google|google2|googleBatch|index|language|microsoft|openaiProfiles|requestGate|schedule|session|settingsSecrets|system|window)|youtube/(audioTrackSelection|captionCache|channel|channelFeed|channelMetadata|channelVideos|constants|continuation|homeFeed|innertube|loginProbeScript|parse|rss|search|takeout|videoInfo|videoInfoCache)|sync/(collection|favorites|index|progress|sentences|subscriptions|vocabulary|webdav))" src/core/foundation src/core/settings src/core/captions src/core/learning src/core/library src/core/youtube/types.ts src/core/youtube/guards.ts src/core/youtube/html.ts src/core/youtube/budget.ts src/core/youtube/client.ts src/core/youtube/captionProvider.ts src/core/youtube/sources.ts src/core/youtube/rssParse.ts src/core/youtube/parsers src/core/translate/translation.ts src/core/translate/engines src/core/translate/session src/core/translate/cache src/core/sync/facade.ts src/core/sync/service.ts src/core/sync/merge.ts src/core/sync/transport.ts
```
