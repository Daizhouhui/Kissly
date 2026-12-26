# library —— 边界与不变式

- 状态：波次 1（T4，2026-12-26）落地。
- 位置：`src/core/library/`
- 依赖：`foundation`（Result/AppError、KeyValueStore、Clock、Logger）、`learning`（`HistoryItem`/`FavoriteItem` 类型与 `inContinueWatching` 续播判定）。对 `youtube-data` 用本地结构类型 `ChannelSourceLike`/`VideoSummaryLike`/`ChannelSummaryLike`（与 T2 的 `ChannelSource`/`VideoSummary`/`ChannelSummary` 字段对齐，不 import 其运行时）；对 `translation` 用 `TitleTranslator` 门面形状（`translate(texts, { sourceLang, targetLang, signal? }): Promise<Result<string[]>>`），不 import 引擎与凭据。不依赖 `sync`、`app-shell`、`react`/`react-native`/`expo-*`。
- 旧代码对照（仅参考，保留给旧 App）：`src/core/feedPolicy.ts`、`feedBatches.ts`、`feedFooter.ts`、`feed/feedSelectors.ts`、`podcastPolicy.ts`、`subscriptions/subscriptionList.ts`、`subscriptions/recommendations.ts`、`titleTranslation.ts`、`videoAdapters.ts`、`videoThumbnails.ts`、`cacheKeys.ts`、`youtube/takeout.ts`、`youtube/constants.ts`、`translate/index.ts`、`translate/cacheKey.ts`、`utils.ts`。新目录全部受 ESLint/Prettier 执法，无需 legacy 豁免。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `types.ts` | 数据形状 | `Subscription`、`VideoItem`、`VideoSummaryLike`/`ChannelSummaryLike`/`ChannelSourceLike`、`FeedLayout`/`FeedFilter`/`FeedRow`/`FeedFooterState`、`HomeFeedResult`/`ChannelFeedResult`/`FeedRepositoryState`、`TitleTranslationSettings`/`TitleTranslator`、`PodcastChannelOption`；重导出 learning 的 `HistoryItem`/`FavoriteItem` |
| `feedConstants.ts` | 加载预算常量 | `CHANNEL_BATCH_SIZE=20`、`HOME_POOL_LIMIT=2000`、`HOME_FIRST_BATCH=8`、`HOME_CONCURRENCY=8`、`HOME_REQUEST_TIMEOUT_MS=20000`、`HOME_REFRESH_TIMEOUT_MS=10000`、`HOME_REFRESH_BUDGET_MS=6000`、`FEED_FRESH_TTL=30min`、`FEED_STORE_TTL=7d`、`HOME_POOL_CACHE_KEY='feed:home-pool'`、`CHANNEL_FIRST_CACHE_PREFIX='channel:first:'` |
| `feedPolicy.ts` | 分页/页脚/标题翻译策略 | `shouldStopAutoPagination`、`isChannelExhausted`、`hasMoreFeed`、`feedFooterState`（三态：`page-failed`/`loading-more`/`end`）、`resolveTitleTranslationState`、`shouldTranslateTitles` |
| `feedBatches.ts` | 池与批次纯函数 | `mergeHomePool`（去重、按 `published` 倒序、截断到上限）、`uniqueVideoItems`、`takeChannelBatch`、`mergeChannelItems` |
| `feedSelectors.ts` | 首页视图派生 | `indexHistoryById`、`selectWatchingEntries`、`indexVideoPool`、`indexSubscriptionsByTitle`、`buildWatchingItems`、`selectVisibleItems`、`buildFeedRows`（list/grid/large 单列行）、`feedRowSignature` |
| `podcastPolicy.ts` | 播客纯逻辑 | `PODCAST_MIN_DURATION_SECONDS=720`、`isPodcastEpisode`、`continueListeningList`（≤3 条）、`podcastChannelOptions`、`filterPodcastByChannel` |
| `subscriptions.ts` | 订阅列表与 CSV | `filterSubscriptions`、`buildSlotIndex`、`indexSubscriptions`、`reconcileFrozenIds`、`sameIdList`、`selectDomSubscriptions`、`maxRowDrift`、`listWindowSize`、`csvEscape`、`SUBSCRIPTIONS_CSV_HEADER`、`subscriptionChannelUrl`、`buildSubscriptionsCsv`、`parseTakeoutCsv`（返回 `Result`）、`normalizeSubscription`、`normalizeSubscriptionList` |
| `recommendations.ts` | 推荐频道蓝图 | `LANGUAGE_PROFILES`（en/es/fr/de/ja/ko）、`CATEGORY_BLUEPRINTS`（22 类）、`profileFor`、`buildCategories`（`{lang}` 替换、vlog 用语言专属检索词、仅全部/教育要求学习关键词、按语言脚本决定 `excludeNonLatinTitle`、非英文学习类允许关键词兜底） |
| `videoAdapters.ts` | 历史/收藏 → 视频卡片 | `historyToVideoItem`、`favoriteToVideoItem` |
| `videoThumbnails.ts` | 封面候选 | `videoThumbnailCandidates`（`maxresdefault` → `hq720` → 原地址 → `hqdefault`，带 `?kissly_thumb=v2` 缓存版本号并去重）、`highResolutionThumbnail` |
| `cacheKeys.ts` | 全局缓存清理范围 | `CACHE_CATEGORIES`、`GLOBAL_CACHE_PREFIXES`（仅派生缓存前缀，绝不含 `app`/`history`/`favorites`/`subscriptions`/`settings`/`webdav` 等用户数据） |
| `titleTranslation.ts` | 标题翻译编排 | `createTitleTranslationService({ kv, translator, clock?, logger?, saveDelayMs?, cacheLimit? })`：`translateTitles`、`flush`、`resetMemory`、`getCacheSize`；`hashString`、`titleScopeOf`、`titleCacheKey`、`TITLE_CACHE_LIMIT=3000`、`TITLE_CACHE_SAVE_DELAY_MS=1500`、`TITLE_CACHE_ENTRY_PREFIX='title-cache:'` |
| `subscriptionRepository.ts` | 订阅仓库 | `createSubscriptionRepository({ kv, clock?, storageKey?, logger? })`：`list/get/snapshot/add/addMany/remove/removeMany/setAll/reorder/replaceFromSync/importLegacy/importCsv/exportCsv/search`；KV 键 `library.subscriptions.v1`，存储 `{ version:1, items, deleted, orderUpdatedAt }` |
| `feedRepository.ts` | 信息流仓库 | `createFeedRepository({ kv, channelSource, clock?, logger?, poolLimit?, firstBatch?, batchSize?, freshTtlMs? })`：`loadHomeFeed`、`loadMoreHome`、`loadChannelFeed`、`loadMoreChannel`、`loadPodcastFeed`、`watchingItems`、`clearCache`、`getState` |
| `index.ts` | 公共入口 | 重导出以上全部类型与函数 |

## 数据流与缓存

1. **首页池**：`loadHomeFeed({ channelIds, force? })` 先读 `feed:home-pool` 缓存；缓存非空且 `now - updatedAt < FEED_FRESH_TTL` 且非 `force` 时直接返回（`fromCache: true`）。否则调用 `channelSource.listFeed(channelIds, { limit: poolLimit, force })`，与内存池合并（去重、按 `published` 倒序、截断到 `poolLimit`），写回缓存，`visibleCount = min(firstBatch, pool.length)`。
2. **首页翻页**：`loadMoreHome()` 优先揭示池内未显示项（每次 +`batchSize`）；池已全部显示时若仍有活跃频道则 `listFeed(..., { force: true })` 重新拉取并合并。合并后池增长则继续揭示；**未增长即视为到底**（`ChannelSourceLike` 无 continuation 游标，见下「对齐点」）。拉取失败时 `moreIssue = true` 且 `shouldStopAutoPagination` 判定停止自动翻页，页脚显示 `page-failed`，需手动刷新（`loadHomeFeed({ force: true })`）开启新周期。
3. **频道页**：`loadChannelFeed(channelId, { force? })` 读 `channel:first:<channelId>` 缓存（TTL 同上），否则 `listVideos(channelId, { limit: batchSize * 2, force })`，取前 `batchSize` 条显示、其余进 buffer，`exhausted = 返回条数 < batchSize * 2`。`loadMoreChannel` 先排空 buffer；buffer 空且未 exhausted 时重新拉取，只保留未见过的 `videoId`，无新增即 `exhausted = true`。
4. **播客**：`loadPodcastFeed` 复用首页池，按 `isPodcastEpisode`（非短片且时长 ≥ 12 分钟）过滤。
5. **在看**：`watchingItems(history, subscriptions)` 用 learning 的 `inContinueWatching` 选条目，用首页池与订阅表补全频道/时长/头像，缺失封面回退 `hqdefault`。
6. **清缓存**：`clearCache()` 删除 `feed:home-pool` 与全部 `channel:first:` 键并重置内存状态；存储失败返回 `storage` 错误。
7. **标题翻译**：`translateTitles(texts, settings)` 在 `resolveTitleTranslationState(settings).effective === false` 时原样返回副本；否则按 `titleScopeOf(settings)` + `targetLang` + `hashString(text)` 组键，命中内存或持久化缓存直接返回；同批重复文本与并发调用共享同一个 in-flight Promise；缺失项一次批量交给 `TitleTranslator`；翻译结果写入内存与缓存并 `scheduleSave`（1500ms debounce，`flush()` 立即落盘，`resetMemory()` 丢弃内存并在下次调用时重载）。缓存超过 `cacheLimit` 时淘汰最旧条目并在落盘时删除对应 KV 键。
8. **订阅仓库**：首次访问从 KV 读入并规范化（去重、按 `order` 或 `addedAt` 排序、补 `order` 序号）；`add` 置顶并清除同 id tombstone；`remove/removeMany` 写 tombstone 与 `orderUpdatedAt`；`importLegacy` 合并老 `subscriptions`/`subscriptionTombstones`/`subscriptionOrderUpdatedAt`（本地优先、tombstone 取较新）；`replaceFromSync` 供 sync 写回；`importCsv/exportCsv` 走 Takeout 兼容格式。

## 不变式

1. **L0 纯逻辑**：不 import `react`/`react-native`/`expo-*`；网络与翻译经注入的 `ChannelSourceLike`/`TitleTranslator`，测试不触网。
2. **依赖方向**：运行时只依赖 `foundation` 与 `learning`；不依赖 `sync`/`translation`/`youtube-data`/`app-shell`。由 `test/architecture/import-boundaries.test.ts` 执法。
3. **错误模型**：仓库与翻译服务对外全部返回 `Result<T, AppError>`；存储读写失败映射为 `kind:'storage'` 并记日志，不抛出；缓存读写失败降级为未命中/跳过写入，不阻断主流程。
4. **缓存不越界**：`GLOBAL_CACHE_PREFIXES` 只含派生缓存前缀，永不含用户数据前缀（`app`/`history`/`favorites`/`subscriptions`/`settings`/`webdav`）。
5. **首页池有界**：池长度 ≤ `poolLimit`（默认 2000），去重且按 `published` 倒序；`visibleCount` 只增不减（刷新除外）。
6. **频道页有界**：单次显示 ≤ `batchSize`（默认 20），buffer 不丢项；`exhausted` 一旦为真不再发请求。
7. **页脚三态唯一来源**：`feedFooterState` 是首页/播客/在看页脚的唯一派生点；`watching` 恒为 `end`，`moreIssue` 优先于 `hasMore`。
8. **CSV 兼容**：导出表头固定 `Channel ID,Channel Title,Channel URL,Group`，可被 `parseTakeoutCsv` 无损读回；解析器把 Channel URL 只用于推导 `handle`，绝不写入 `group`；无 Channel ID 列或无可导入行返回 `parse` 错误。
9. **标题缓存隔离**：缓存键包含 `titleScopeOf(settings)`（开关、模式、引擎、模型、语言、OpenAI 档案、自动顺序），任一配置变化即自然失效；缓存只存译文，不存凭据。
10. **订阅顺序稳定**：`order` 为 0..n-1 连续序号；`reconcileFrozenIds` 保持冻结 DOM 顺序（删除消失项、新项追加末尾），避免原生列表重排闪烁。
11. **老文件共存**：不修改旧 `src/core/*` 老文件；新目录独立，app-shell 迁移时替换调用点。

## 与其它模块的对齐点

- **learning**：`HistoryItem`/`FavoriteItem` 直接复用 learning 类型；`inContinueWatching` 复用 learning 续播判定；`watchingItems` 与 `continueListeningList` 消费 learning 历史记录。
- **youtube-data（T2）**：`ChannelSourceLike` 与 `ChannelSource` 对齐（`getChannel`/`listVideos(channelId, { limit?, force? })`/`listFeed(channelIds, { limit?, force? })`），`VideoSummaryLike` 是 `VideoSummary` 的结构子集并额外接受可选 `channelAvatar`/`duration`/`viewCount`（T2 当前不提供时这些字段为 `undefined`）。**对齐点**：T2 的 `ChannelSource` 没有 continuation 游标，因此 `loadMoreChannel` 采用「重新拉取 + 去重 + 无新增即 exhausted」策略；若后续 T2 暴露 continuation，可在 `ChannelSourceLike` 增加可选参数后替换该策略。播客过滤依赖 `duration`，T2 的 `VideoSummary` 目前不含时长，app-shell 需在接入时补充（或由 T2 扩展 `VideoSummary`）。
- **translation（T3）**：`TitleTranslator` 门面形状与 T3 翻译服务对齐（`translate(texts, { sourceLang, targetLang, signal? }) → Result<string[]>`）；library 只负责缓存/去重/debounce/scope 编排，引擎、密钥、重试、限流归 translation。旧 `test-title-cache-debounce.mjs` 的缓存/debounce 语义迁到本模块，引擎侧行为由 T3 测试覆盖。
- **sync（T4）**：`SubscriptionRepository.snapshot()` 返回 `{ items, tombstones, orderUpdatedAt }`，`replaceFromSync(items, tombstones, orderUpdatedAt)` 供 sync 写回，字段与 `src/core/sync/subscriptionsMerge.ts` 对齐；`importLegacy` 读取老 App 的 `subscriptions`/`subscriptionTombstones`/`subscriptionOrderUpdatedAt`。
- **settings**：`TitleTranslationSettings` 是 settings 中翻译相关字段的结构子集，app-shell 直接传 settings 对象即可；`titleScopeOf` 读取 `translateTitles/titleTranslationMode/provider/sourceLang/targetLang/deepseekModel/deepseekThinking/siliconflowModel/openrouterModel/openaiProfiles/openaiProfileId/autoFreeOrder/autoPaidOrder`。
- **app-shell**：首页/频道/播客/在看页调用 `createFeedRepository` 与 `createTitleTranslationService`；订阅页调用 `createSubscriptionRepository` 与 `subscriptions.ts` 的列表纯函数；推荐页调用 `buildCategories`；封面用 `videoThumbnailCandidates`；全局清缓存用 `GLOBAL_CACHE_PREFIXES`。

## 测试与覆盖

- `src/core/library/__tests__/feed.test.ts`：迁移 `test-feed-policy`、`test-feed-footer`、`test-home-feed`（批次/池）、`test-subscriptions-recommendations` 之外的 feed 断言，以及 `test-video-thumbnails`、`test-cache-keys` 的核心断言（UI 接线断言归 app-shell）。
- `src/core/library/__tests__/subscriptions.test.ts`：迁移 `test-subscriptions-list`、`test-takeout-csv`、`test-subscriptions-recommendations` 断言，并覆盖 `SubscriptionRepository` 的增删改查、tombstone、legacy 导入、sync 写回、CSV 往返、存储失败。
- `src/core/library/__tests__/titleTranslation.test.ts`：scope 派生、缓存命中/跨实例复用、批内与并发去重、debounce 与 flush、淘汰与删除、错误传播与重试、resetMemory、加载/保存失败降级。
- `src/core/library/__tests__/feedRepository.test.ts`：首页缓存/刷新/翻页/失败页脚/停止翻页、频道缓存/批次/buffer/耗尽、播客过滤、在看派生、清缓存、缓存读写失败降级。
- 覆盖率门禁：`config/quality/coverage-baseline.json` 注册 `library`（`src/core/library/`，阈值 80%，ratchet 80）。
