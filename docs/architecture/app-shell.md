# app-shell —— 壳页面、路由与通用 UI

- 状态：波次 2（T6，2026-12-26）落地。
- 位置：`app/**`（expo-router 路由薄适配）、`src/app/**`（页面组合、壳服务、门面、i18n）、`src/ui/**`（主题、通用组件、toast/alert/error-boundary）。
- 依赖：`@/src/core/foundation`、`@/src/core/settings`、`@/src/core/learning`、`@/src/core/library`、`@/src/core/translate/translation`、`@/src/core/sync/facade`、`@/src/core/youtube`、`@/modules/kissly-system-translate`；不依赖 `src/player/**`。

## 路由表

30 个旧路由 1:1 保留（路径与参数名不变），另增 2 个壳内部路由：

| 路由 | 文件 | 页面组件 |
|---|---|---|
| `/` | `app/(tabs)/index.tsx` | `src/app/screens/feed/FeedScreen.tsx` |
| `/podcast` | `app/(tabs)/podcast.tsx` | `src/app/screens/podcast/PodcastScreen.tsx` |
| `/learning` | `app/(tabs)/learning.tsx` | `src/app/screens/learning/LearningHomeScreen.tsx` |
| `/me` | `app/(tabs)/me.tsx` | `src/app/screens/me/MeScreen.tsx` |
| `/watch` | `app/watch.tsx` | `src/app/screens/watch/WatchRedirectScreen.tsx`（深链 → `/player`） |
| `/channel` | `app/channel.tsx` | `src/app/screens/channel/ChannelScreen.tsx` |
| `/subscriptions` | `app/subscriptions.tsx` | `src/app/screens/subscriptions/SubscriptionsScreen.tsx` |
| `/add-subscription` | `app/add-subscription.tsx` | `src/app/screens/subscriptions/AddSubscriptionScreen.tsx` |
| `/youtube-account` | `app/youtube-account.tsx` | `src/app/screens/settings/YoutubeAccountScreen.tsx` |
| `/favorites` | `app/favorites.tsx` | `src/app/screens/learning/FavoritesScreen.tsx` |
| `/history` | `app/history.tsx` | `src/app/screens/learning/HistoryScreen.tsx` |
| `/vocabulary` | `app/vocabulary.tsx` | `src/app/screens/learning/VocabularyScreen.tsx` |
| `/learning-stats` | `app/learning-stats.tsx` | `src/app/screens/learning/LearningStatsScreen.tsx` |
| `/settings/language` | `app/settings/language.tsx` | `LanguageSettingsScreen` |
| `/settings/translation` | `app/settings/translation.tsx` | `TranslationSettingsScreen` |
| `/settings/voice` | `app/settings/voice.tsx` | `VoiceSettingsScreen` |
| `/settings/appearance` | `app/settings/appearance.tsx` | `AppearanceSettingsScreen` |
| `/settings/subtitle` | `app/settings/subtitle.tsx` | `SubtitleSettingsScreen` |
| `/settings/playback` | `app/settings/playback.tsx` | `PlaybackSettingsScreen` |
| `/settings/webdav` | `app/settings/webdav.tsx` | `WebdavSettingsScreen` |
| `/settings/more` | `app/settings/more.tsx` | `MoreSettingsScreen` |
| `/settings/cache` | `app/settings/cache.tsx` | `CacheSettingsScreen` |
| `/settings/export` | `app/settings/export.tsx` | `ExportSettingsScreen` |
| `/settings/about` | `app/settings/about.tsx` | `AboutSettingsScreen` |
| `/settings/self-check` | `app/settings/self-check.tsx` | `SelfCheckScreen` |
| `/settings/study-plan` | `app/settings/study-plan.tsx` | `StudyPlanSettingsScreen` |
| `/settings/search`（新增） | `app/settings/search.tsx` | `SettingsSearchScreen` |
| `+not-found` | `app/+not-found.tsx` | `NotFoundScreen` |
| `/player` | `app/player.tsx` | **未改动，由 T5 提供**；本分支不重写播放页 |
| 设置子栈 | `app/settings/_layout.tsx`（新增） | `Stack` 子栈，统一转场 |
| 根布局 | `app/_layout.tsx` | 仅 `preventAutoHideAsync` + 导出 `src/app/root/RootLayout.tsx` |

`app/**` 路由文件均为薄适配（逐页 `<ScreenErrorBoundary><XScreen /></ScreenErrorBoundary>`，≤ 30 行；`app/player.tsx` 除外，归 T5）。`app/(tabs)/_layout.tsx` 直接 re-export `src/app/nav/TabsLayout.tsx`（Android 自绘 TabBar，iOS 使用 `NativeTabs`）。

**路由根修复**：Expo Router 默认会把 `src/app` 也识别为路由目录（与 `app/` 并存），导致 `src/app/**` 下的测试文件被打进 bundle 并在启动时报 `describe is not defined`。`app.json` 增加 `"extra": { "router": { "root": "./app" } }` 显式指定路由根，`src/app` 仅作为普通源码目录。

**TabBar 修复**：expo-router v58 的 `Tabs` 自定义 `tabBar` 回调参数为 `{ state, descriptors, emitter, navigateToTab, insets }`，没有 `navigation`；`AppTabBar` 通过 `state.routes.find(r => r.name === item.name)` 取 `route.key` 后调用 `navigateToTab(route.key)`。选中态图标底（pill）改为条件挂载的绝对定位子 View（`iconPill`），避免 Fabric 在动态切换 `backgroundColor` 时丢失圆角。

## 目录与职责

| 目录 | 职责 |
|---|---|
| `src/app/runtime/` | `services.ts`（模块单例装配：kv/secrets/http/logger/settings/learning/library/sync/translation/speech/feed/subscriptions/cache）、`settingsStore.ts`（hydrate/patch/replace/reset + 订阅）、`youtubeStatusStore.ts` |
| `src/app/facades/` | 对 foundation 未导出接口的薄门面：`syncFacade`（WebDAV transport/profile/import）、`youtubeFacade`（登录探测脚本、搜索、频道/播放列表分页）、`youtubeProbe`（URL 白名单/头像规范化）、`qualityFacade`（画质偏好 kv 键 `playerQualityPref`） |
| `src/app/root/` | `RootLayout`、`RootProviders`（GestureHandler + SafeArea + ErrorBoundary + Toast/Alert Host + 启动任务）、`RootErrorFallback`、`ScreenErrorBoundary`、`StartupTasks`（旧设置迁移、通知安装、更新检查）、`UpdateCheckService`、`selfCheck` |
| `src/app/nav/` | `routes.ts`（typed href 构造/参数解析）、`tabConfig.ts`、`defaultTab.ts`、`tabScrollToTop.ts`、`TabsLayout.tsx` |
| `src/app/i18n/` | `dictionaries/{zh-CN,zh-TW,en-US}.dictionary.ts`（907 键，三语键集与占位符一致）、`i18nFacade.ts`（`t`/`tIn`/`setActiveLanguage`，合并 foundation `CORE_MESSAGES` 兜底）、`useI18n.ts` |
| `src/app/screens/` | 页面组合；`settings/` 下含 `SettingsScaffold`、`settingsRoutes.ts`、`useSettingsSearch.ts`、`formatSettingValue.ts`、`subtitlePresets.ts`、`subtitleChoices.ts`、`translation/useTranslationSettings.ts`、`useYoutubeLoginFlow.ts` |
| `src/app/notifications/` | `dailyReminderCore.ts`（纯逻辑）、`dailyReminder.ts`、`notificationScheduler.ts`、`installNotificationHandler.ts` |
| `src/app/files/` | `fileTransfer.ts`（expo-file-system/legacy + expo-sharing）、`csvExport.ts`、`openExternal.ts`（expo-web-browser，失败回落 Linking） |
| `src/app/a11y/` | `roles.ts`、`liveRegion.ts`、`focus.ts`、`useReducedMotion.ts` |
| `src/app/hooks/` | `useAsyncResource.ts`、`useTranslatedTitles.ts` |
| `src/ui/theme/` | `useTheme.ts`（`buildAppTheme`：基础 token + 语义色/阴影/动效扩展）、`contrast.ts`（WCAG 对比度工具） |
| `src/ui/components/` | `AppButton`、`IconButton`、`Chip`、`Card`、`NavHeader`、`ScreenScaffold`、`SectionTitle`、`SearchField`、`SegmentedControl`、`SettingsRow`（5 类行 + Stepper）、`ChoiceSheet`、`ConfirmDialog`、`EmptyState`、`ErrorState`/`InlineError`、`LoadingState`、`Skeleton`/`SkeletonList`、`AsyncStateView`/`ListStateView`、`pressFeedback` |
| `src/ui/toast/`、`src/ui/alert/`、`src/ui/error-boundary/` | 全局 toast/alert 宿主与 ErrorBoundary（`useSyncExternalStore` 驱动） |

## 设计 token 扩展（`src/ui/theme/useTheme.ts`）

基础 token 来自 `@/src/core/foundation`（`RADIUS`、`SPACING`、`FONT_SIZE`、`DURATION`、`EASING`、`TOUCH_TARGET`、`OPACITY`）。app-shell 在 `AppTheme` 上扩展以下语义 token，UI 层禁止再写 hex/rgb 字面量：

| 类别 | token | 说明 |
|---|---|---|
| 语义色 | `bgElevated` / `cardElevated` / `tabBar` | 浮层与 TabBar 表面色（当前映射到 `surface`/`card`） |
| 语义色 | `divider` | `border` 70% 透明，用于行分隔线 |
| 语义色 | `textTertiary` / `textInverse` | 三级文字 / 反色文字 |
| 语义色 | `primaryPressed` / `primarySoft` | 主色按压态 / 14% 主色底（选中态、图标底） |
| 语义色 | `dangerSoft` / `successSoft` / `warningSoft` | 12–14% 状态色底（错误内联条、掌握度徽标、警告横幅） |
| 语义色 | `pressed` | 行/列表项按压底色（`text` 6% 透明） |
| 语义色 | `accent` / `onDanger` / `skeleton` / `focusRing` | 强调色 / 危险底上的文字 / 骨架底色 / 焦点环 |
| 阴影 | `shadows.card` / `shadows.floating` | CSS `boxShadow` 字符串（RN 0.76+ 新样式，禁用 legacy shadow/elevation）；浮层（toast/alert/sheet/dialog）用 `floating` |
| 动效 | `motion.press`（140ms）/ `motion.enter`（220ms）/ `motion.sheet`（280ms） | 来自 `DURATION.fast/normal/sheet`，全部 ≤ 320ms；toast 入场使用 `motion.enter` + ease-out，并遵循系统「减弱动态效果」 |

`withAlpha(color, alpha)` 负责把主题色转成 `rgba()`；`contrast.ts` 提供 `contrastRatio`/`meetsContrastAA`，`src/ui/theme/useTheme.test.ts` 对明暗两套主题的正文/次级/三级文字、主色、状态色与 `onPrimary` 做 WCAG AA 断言。

## 设计打磨记录（相对首版实现）

| 项 | 首版 | 打磨后 | 原因 |
|---|---|---|---|
| 按压反馈 | 仅 opacity 0.85 / 无 | 统一 `pressFeedback(pressed, 0.97)`：opacity 0.9 + scale 0.97；IconButton 0.94；行/卡片 0.98 | 按压即时反馈，触感更「有回应」 |
| 触摸目标 | chips 36、SegmentedControl 38、compact 按钮 38、输入框 42 | 全部 ≥ 44：Chip 44、SegmentedControl 44、compact 按钮 44、输入框 48、行 56、弹层选项 52、按钮 48 | 满足 44pt 触摸目标 |
| 圆角 | 仅 borderRadius | 卡片/按钮/输入框/缩略图/弹层加 `borderCurve: 'continuous'` | iOS 连续曲率更自然 |
| 浮层阴影 | toast 用 `elevation: 6` | toast/alert/ChoiceSheet/ConfirmDialog/YouTube 审核弹层统一 `boxShadow: theme.shadows.floating` | 去掉 legacy elevation，明暗一致 |
| 错误/状态底色 | `InlineError` 用 `primarySoft`；掌握度徽标全用主色 | 新增 `dangerSoft`/`successSoft`/`warningSoft`，按语义着色（错误条、掌握度、YouTube 警告横幅） | 颜色表达语义而非装饰 |
| 数字对齐 | 无 | 统计值、进度百分比、计数、时长、步进器、时间输入统一 `fontVariant: ['tabular-nums']` | 数字变化不抖动 |
| 可复制文本 | 无 | 错误信息、诊断详情、关于页存储失败统计、弹层正文加 `selectable` | 用户可复制错误/诊断信息 |
| 搜索框 | 无聚焦态 | 聚焦时边框变主色；清除按钮 32×32 + hitSlop 6（有效 44） | 焦点可见、易点按 |
| 弹层 | 仅 fade，无遮罩点击关闭 | ChoiceSheet 增加顶部 grabber、遮罩点击关闭、`radiogroup` 语义；ConfirmDialog 遮罩点击取消（busy 时禁用） | 符合移动端 sheet/dialog 预期 |
| Toast | 圆点 + 文本，无入场动效 | 按类型显示图标（成功/错误/信息）+ 220ms ease-out 入场（减弱动态时跳过）+ 浮层阴影 | 不只靠颜色区分状态 |
| Alert | 所有按钮同底色 | 主操作填充主色、破坏性填充危险色、取消为描边 | 主次层级清晰 |
| 标题层级 | 页面标题 22、分组标题 12.5 | 页面标题 24（NavHeader）/26（Tab 页）、分组标题 13/800、正文 13.5–14.5、辅助 12–12.5 | 统一字阶与行高 |
| 空/错/载四态 | 图标无底、错误无图标底 | EmptyState 72 圆形图标底 + 17 标题 + 20 行高正文；ErrorState 64 圆形危险底 + `accessibilityLiveRegion="polite"`；LoadingState 加 live region；Skeleton 圆角连续 | 四态视觉完整、读屏可感知 |
| 设置行 | 按压仅 opacity | 按压底色 `theme.colors.pressed`；行高 56；描述 12.5/18 | 列表按压更轻、更清晰 |
| 外部链接 | 全部 `Linking.openURL` | About/More/WebDAV 帮助改走 `openExternalUrl`（expo-web-browser，失败回落 Linking） | 符合规格与站内浏览体验 |
| 字典 | zh-TW 为不完整字符映射（残留「学習」「打开」等简体字） | 补齐 588 个用字的简→繁映射 + 台湾用词本地化（設定/預設/訊息/影片/音訊/載入/快取/匯出/匯入/儲存/檔案/網路/搜尋/字型/螢幕/品質/登入/帳號/回饋/選單/重新整理/點選/支援/金鑰/單字/清單/伺服器/軟體/硬體）；新增 `dictionaries.test.ts` 校验三语键集、占位符与非空 | 三语质量一致，防回归 |
| 文件拆分 | FeedScreen 628 行、SubtitleSettingsScreen 659 行 | 拆出 `FeedChannelChips`、`FeedListHeader`、`subtitleChoices.ts`；全部业务文件 ≤ 600 行 | 满足尺寸预算 |
| 列表性能 | 行内 `renderItem`、无窗口化参数、整 settings 订阅 | Feed/Podcast 行组件 `memo` + `useCallback`；全部 FlatList 加 `initialNumToRender=6`/`maxToRenderPerBatch=8`/`windowSize=7`/`removeClippedSubviews`；`useTranslatedTitles` 与 Vocabulary 改为窄订阅/快照读取；缩略图统一 `expo-image`（磁盘缓存） | 长列表滚动流畅、减少整页重渲染 |
| 字幕显示内容 | 缺 `karaokeHighlight`/`vocabularyHighlight` 开关（旧版在字幕页） | 字幕样式页补「逐词高亮」「生词高亮」两个开关（含说明），设置搜索路由指向 `/settings/subtitle` | 功能保真，避免搜索到无法修改的设置 |
| 字幕模板表单 | 输入框与保存按钮同行，占位符被截断 | 输入框与保存按钮上下排列，输入框 48 高 | 输入可见、触摸目标达标 |
| 学习计划文案 | 今日进度卡在未完成时复用提醒说明 | 新增 `settings.studyPlanInProgress`（三语） | 文案与语义一致 |
| 设置搜索占位符 | 示例「画质」不在可搜索注册表内 | 示例改为「字幕」「提醒」（三语同步） | 示例关键词可命中 |

## 旧数据首启迁移（`kissmobile.app` → 新键）

旧 App 用 zustand persist 把全部用户数据写在 AsyncStorage 键 `kissmobile.app`（值形如 `{"state":{...},"version":0}`）。新模块使用 `kissmobile:` 命名空间下的独立键。`src/app/root/StartupTasks.ts` 在 `settingsStore.hydrate()` 之前调用 `src/app/root/legacyMigration.ts` 的 `migrateLegacyState`：

- 读取 `AsyncStorage.getItem('kissmobile.app')`（不经 `kv`，因为 `kv` 会加 `kissmobile:` 前缀），解析 `state` 包装或裸 state 对象；坏 JSON / 非对象 → 返回 `bad-legacy`，不写完成标记。
- 完成标记 `kissmobile:appShell.legacyImported.v1`：已存在则直接跳过（幂等，二次启动不重复跑）；导入失败（存储异常）不写标记，下次启动重试。
- 设置仅在 `kissmobile:settings` 不存在时写入，经 `resolveSettings`（`migrateSettingsForDesign` + `normalizeSettings`）走完设计版本迁移链；已有新设置不覆盖。
- 学习与订阅走各仓库的 `importLegacy`（按 id 并集去重、合并 tombstone），不丢新数据。

| 旧 `kissmobile.app` 字段 | 新键（AsyncStorage） | 写入方式 |
|---|---|---|
| `settings` | `kissmobile:settings` | `resolveSettings` 迁移链（仅新键不存在时） |
| `vocabulary` + `vocabularyTombstones` | `kissmobile:learning.vocabulary.v1` | `learning.importLegacy`（并集 + tombstone 合并） |
| `sentenceFavorites` + `sentenceTombstones` | `kissmobile:learning.sentences.v1` | 同上 |
| `favorites` + `favoriteTombstones` | `kissmobile:learning.favorites.v1` | 同上 |
| `history` + `historyTombstones` | `kissmobile:learning.history.v1` | 同上 |
| `subscriptions` + `subscriptionTombstones` | `kissmobile:library.subscriptions.v1` | `subscriptions.importLegacy`（并集 + 顺序归一） |
| `settingsStamps` | `kissmobile:appShell.settingsSyncStamps.v1` | 直接写入 |
| `settingsUpdatedAt` | `kissmobile:appShell.settingsSyncUpdatedAt.v1` | 直接写入 |
| `lastSyncAt` | `kissmobile:appShell.syncStatus.v1` | 直接写入（>0 时） |
| `youtubeLoginStatus` / `youtubeLoginCheckedAt` / `youtubeAvatar` | `kissmobile:appShell.youtube.v1` | `setYoutubeStatus` |
| 密钥（`kissmobile.secret.*`，SecureStore） | 不变 | 前缀与名称一致，无需迁移 |

测试：`src/app/root/legacyMigration.test.ts`（8 例：zustand 包装/裸 state 解析、全量迁移、幂等、无旧数据、坏 JSON/数组容错、空/畸形分片容错、已有新设置不覆盖 + 导入失败重试）。

## 门面缺口与实现决策

1. **i18n**：foundation 的 `TranslationKey` 为封闭联合类型，app-shell 自建 `i18nFacade`（`AppKey = AppDictionaryKey | TranslationKey`），`translateApp` 先查 app 字典，缺失时回落 foundation `CORE_MESSAGES`，再回落 key 本身。`setActiveLanguage` 由 `StartupTasks`/`LanguageSettingsScreen` 同步。
2. **sync / youtube 深导入**：`@/src/core/sync/facade` 未导出 WebDAV transport/profile 与 import 解析，`@/src/core/youtube` 未导出登录探测脚本与频道/播放列表分页；分别经 `src/app/facades/syncFacade.ts`、`youtubeFacade.ts` 深导入并收口，后续模块补导出后可删除门面。
3. **画质偏好（G2）**：settings 注册表无画质键，`qualityFacade` 读写 kv 键 `playerQualityPref`（与旧 player 约定一致）；`/settings/playback` 与「我的」页共用该门面。
4. **应用更新检查（G8）**：归壳 `UpdateCheckService`，仅检查 GitHub release 并打开 release 页，不做应用内 APK 下载安装。
5. **WebDAV 测试连接**：用表单当前值创建临时 transport 调 `test()`，不落盘、不改设置。
6. **订阅排序**：用上移/下移按钮（IconButton，44×44）替代拖拽，避免引入手势库；`subscriptions.reorder` 持久化顺序。
7. **旧设置迁移**：`StartupTasks` 从 kv `app` 键读取旧设置并写入 `settings` 键（一次性 flag），不改变存储格式。
8. **旧 `src/ui/settings-shell.tsx`**：仍 import 旧 `app/settings/*.tsx` 路径（现已改为薄适配），旧 player 的 `openSettings` 在新 `app/settings/_layout.tsx` 下没有宿主；属过渡态，待 T5 播放页重写后移除。
9. **旧 player 依赖**：`app/player.tsx` 仍依赖旧 store（本分支未 hydrate），本分支播放页可能不可用；走查跳过 `/player`，由 T5 负责。
10. **主题 accent**：foundation `createThemeBase` 当前忽略 `accent` 参数（返回基础色板）；`useTheme` 已透传 `themeAccent`，待 foundation 实现 accent 色板后自动生效。
11. **播客页时长**：T2 `VideoSummary` 无 `duration` 字段，播客列表可能不显示时长；已记录为上游缺口。
12. **字典文件行数**：三份字典按规格各为单文件（907 键，约 900 行），属数据文件，不受 600 行代码预算约束。
13. **注册表分组与页面归属不一致（报 Captain，未改 registry）**：`speechRate`/`speechPitch`/`speechAccent` 在 registry 归 `playback` 区，但 UI 与旧版一致放在「发音与朗读」页；`showTranslationBadge` 归 `playback` 区，UI 放在「外观」页；`showExplainerCopy`/`showChannelNickname` 归 `general` 区，UI 放在「外观」页；`karaokeHighlight`/`vocabularyHighlight` 归 `subtitle` 区，UI 已放回「字幕样式」页。`settingsRoutes.ts` 的搜索跳转按语义页面映射，未改 `src/core/settings/registry.ts` 分组。

## 质量门与测试

- `npx tsc --noEmit`：0 错。
- `npm run lint`（ESLint + Prettier）：0 违规（`app/**`、`src/app/**`、`src/ui/**` 零 CJK 字面量、零 `any`、零 `console.log`、零空 catch、零 hex/rgb 字面量——仅 `useTheme.ts` 定义 token 时使用 rgba）。
- `npm test`：71 套 / 704 测试全绿；app-shell 新增 15 套单元测试（i18n、字典一致性、路由、深链、错误呈现、格式化、设置存储、旧数据迁移、自检、更新检查、提醒核心、画质门面、字幕选项、主题对比度）+ 4 套组件测试（ErrorBoundary、AsyncStateView、SettingsSearchScreen、NotFoundScreen）。
- `npx jest --coverage && node scripts/quality/check-coverage.mjs`：app-shell 73.27%（488/666 行，门 70%），其余模块均 ≥ 门限。
- 架构测试：`test/architecture/single-webview.test.ts` 基线由旧 `app/youtube-account.tsx` 更新为新 `src/app/screens/settings/YoutubeAccountScreen.tsx`（WebView 实例数不变，仍为 6 个文件）。
- 单文件 ≤ 600 行：业务代码全部满足（最大 `ChannelScreen.tsx` 567 行）；`app/player.tsx`（4367 行）与三份字典为既有/数据文件例外。
