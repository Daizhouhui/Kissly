# youtube-data — 模块架构（边界与不变式）

> 模块 id：`youtube-data`｜目录：`src/core/youtube/`（重构产出的纯逻辑实现；目录内旧 `parse.ts`/`innertube.ts`/`rss.ts` 等遗留文件待 app-shell 切换后删除）
> 依赖：`foundation`（`Result`/`AppError`、`KeyValueStore`、`HttpClient`、`Clock`）
> 对外契约：`CaptionProvider`、`VideoSource`、`ChannelSource`（`src/core/youtube/types.ts`）

## 1. 边界

| 层 | 文件 | 职责 | 禁止 |
|---|---|---|---|
| 契约 | `types.ts` | `RawCue` / `Track` / `VideoMeta` / `VideoSummary` / `ChannelSummary` 与三个 Source 接口；复用 foundation 的 `HttpClient`/`Result` | 业务逻辑、网络调用 |
| 解析器 | `parsers/json3.ts`、`srv3.ts`、`vtt.ts`、`captionText.ts`、`segments.ts`、`player.ts` | 纯函数：`unknown`/字符串 → `Result<RawCue[]>`；词级时间展开、句子合并、统计停顿、滚动字幕去重 | 网络、时间、随机、DOM |
| 守卫 | `guards.ts`、`html.ts` | `unknown` → 类型化数据的守卫；HTML 实体解码/去标签/说话人标记清理 | 信任未校验的 payload |
| 请求预算 | `budget.ts` | 并发上限（默认 4）、滑动窗口限速（默认 60 req/60s）、响应字节上限（默认 8 MiB）、可取消的等待队列 | 绕过预算直接发请求 |
| Innertube 客户端 | `client.ts` | `getVideoMeta`：前两个客户端并发、其余顺序兜底、最终 watch 页兜底；总 deadline（25s）/单客户端（10s）；所有请求经 `RequestBudget` 与响应大小检查 | 未校验 JSON 直接断言类型 |
| 字幕提供者 | `captionProvider.ts` | 轨道挑选（手动优先、同语言去重、≤3 条）、`fetchCues` 七种格式变体打分（完整度评分）、`CaptionProvider` 接口 | 把抓取细节泄漏到调用方 |
| 数据源 | `sources.ts` | `createVideoSource` / `createChannelSource`；RSS 请求 + 内存/KV 双层 TTL 缓存（10 分钟）、短片过滤（`/shorts/` 与 `#shorts`）、多频道聚合去重按发布时间倒序 | 直接创建 SDK 或全局状态 |
| RSS | `rssParse.ts` | Atom feed 解析（fast-xml-parser）→ `Result<ParsedChannelRss>` | 把解析失败吞成空列表 |
| 频道搜索（G1） | `channelSearch.ts` | `createChannelSearch({ client, limit?, searchKey? })` → `ChannelSearch`（`searchChannels` / `searchChannelsPage`）；纯函数 `parseSubscriberCount`、`sortChannelsBySubscribers`、`parseChannelSearchPage`；搜索 key 取 `client.clientConfig('WEB')?.key`（可注入 `searchKey` 覆盖，缺失返回 `MISSING_SEARCH_KEY`）；请求经 `InnertubeClient.fetchText` 预算与大小检查 | 信任未校验的搜索 payload；硬编码占位 key；绕过预算直发请求 |
| 视频信息缓存（G4） | `videoMetaCache.ts` | `createVideoInfoCache({ kv, clock?, logger?, ttlMs? })`（`load` / `save` / `remove`）；纯函数 `videoInfoFromMeta`、`normalizeVideoInfo`；键 `video-meta:<videoId>`、载荷 `{ at, value }`、TTL 7 天，与老缓存逐字节兼容 | 缓存签名 caption URL；吞掉存储错误 |
| 登录探测（G3） | `loginProbe.ts` | 纯字符串资源 `ANDROID_UA` / `IOS_UA` / `LOGIN_URL` / `LOGIN_EARLY` / `CHANNEL_BRIDGE`；URL 白名单 `isAllowedYoutubeProbeUrl` / `ALLOWED_YOUTUBE_PROBE_HOSTS`；路径门控 `shouldProbeYoutubeLogin` | 允许任意 host 或明文 http 进入共享 cookie 的探测 WebView |

## 2. 对外接口对齐点（§6.1）

- `CaptionProvider.listTracks(videoId): Promise<Track[]>`、`fetchCues(track): Promise<RawCue[]>` 严格按 §6.1 的 promise 形状实现；错误以 `CaptionProviderError`（携带 `AppError`）抛出。需要 `Result` 模型的调用方使用扩展方法 `listTracksResult` / `fetchCuesResult`。
- `RawCue = { start, end, text, tokens?, timingPrecision? }`：§6.1 的 `{start,end,text}` 是必填核心字段，`tokens/timingPrecision` 为兼容词级时间轴的可选扩展（词级对齐是既有功能面，不可丢失）。
- `VideoSource`：`getVideo` / `getTracks` / `fetchCues` 返回 `Result`，并暴露只读 `captionProvider`。
- `ChannelSource`：`getChannel` / `listVideos` / `listFeed` 返回 `Result`。
- `ChannelSearch`（G1）：`searchChannels(query, options?)` 返回 `Result<ChannelSearchResult[]>`（默认最多 24 条，按订阅数/视频数/标题排序）；`searchChannelsPage(query?, continuation?, options?)` 返回 `Result<ChannelSearchPage>`（含下一页 `continuation`）。`ChannelSource` 契约保持不变，app-shell 可单独注入 `ChannelSearch`。
- `VideoInfoCache`（G4）：`load(videoId)` / `save(videoId, meta)` / `remove(videoId)` 返回 `Result`；`VideoInfo` 只保留稳定字段（`videoId/title/author/channelId?/lengthSeconds/thumbnail`），不缓存签名 caption URL。
- 登录探测（G3）：`isAllowedYoutubeProbeUrl` 只允许 `https://` 且 host 命中白名单（`youtube.com` / `google.com` / `gstatic.com` / `googleusercontent.com` / `ggpht.com` / `youtube-nocookie.com` 及其子域）或 `about:blank`；`shouldProbeYoutubeLogin(pathname)` 只在 `/me` 路由挂载隐藏探测 WebView。
- HTTP 类型直接来自 `foundation/http`（`HttpClient`/`RequestOptions`/`HttpResponse`）；`KeyValueStore` 来自 `foundation/kv`；`Result`/`AppError` 来自 `foundation/result`。

## 3. 不变式

1. **零 `any`**：所有外部 payload（json3、srv3、player response、watch page HTML、RSS）以 `unknown`/`string` 进入，经 `guards.ts` 收窄后才可使用；ESLint `@typescript-eslint/no-explicit-any` 为 error。
2. **解析失败必须显式**：`parseJson3`/`parseSrv3`/`parseVtt`/`parseCaptionText`/`parsePlayerResponse`/`parseChannelRss` 返回 `Result`；结构非法返回 `AppError.kind === 'parse'` 且带稳定 `code`（`invalid_json3`、`invalid_srv3`、`invalid_vtt`、`invalid_json`、`empty_*`、`invalid_rss_feed`、`missing_video_details` 等）。空但合法的 payload 返回 `ok([])`。
3. **时间只来自数据**：词/句起止来自 payload 时间戳（含 `tOffsetMs`、内联 VTT 标签）；绝不按字符数重算时间。`tokens` 只在词级来源出现，手动 cue 不伪造 token。
4. **请求都过预算**：`InnertubeClient.fetchText` 是唯一出口；每次请求遵守 `maxConcurrent` / `maxRequestsPerWindow` / `maxResponseBytes`，超限响应返回 `response_too_large`，取消信号映射为 `kind: 'cancelled'`。
5. **有界元数据加载**：`getVideoMeta` 有总 deadline，过期后停止后续客户端与 watch 页回退；首个返回字幕轨的响应立即胜出。
6. **字幕格式打分**：`fetchCaptionCues` 先尝试原始 URL 与 `json3+ANDROID`，完整即停；否则并行尝试其余格式并按 `captionQualityScore`（覆盖度、末句位置、空洞惩罚、字符量）择优；全部失败返回 `no_caption_data`。
7. **缓存只经接口**：频道/列表缓存经注入的 `KeyValueStore` + 内存 Map，TTL 由注入 `Clock` 决定；`force` 跳过缓存。
8. **短片过滤**：`listVideos`/`listFeed` 默认过滤短片（`/shorts/` 链接或 `#shorts` 标题）。
9. **错误文案不写死 UI 文案**：核心层只返回英文 message 与机器 `code`，用户可见文案由 UI 层 i18n 映射。
10. **搜索 payload 守卫化**：频道搜索响应以 `unknown` 进入，经 `guards.ts` 收窄；`channelRenderer` / `gridChannelRenderer` 去重、`subscriberCountText` 与 `videoCountText` 语义互换按文本内容识别、`@handle` 不误判为订阅数；HTTP/JSON 失败返回 `Result` 错误（`channel_search_http_status` / `invalid_channel_search_json`）。
11. **视频信息缓存兼容**：键 `video-meta:<videoId>`、载荷 `{ at, value }`、TTL 7 天与老 `videoInfoCache.ts` 一致；过期条目删除；`videoId` 不匹配或形状非法视为 miss；存储失败返回 `AppError(kind:'storage')` 并 `logger.warn`。
12. **登录探测白名单**：探测 WebView 与播放器共享 cookie，只允许白名单 host 的 https 页面与 `about:blank`；路径门控只在 `/me` 挂载，避免冷启动 12 秒网络等待。

## 4. 测试与 golden fixtures

- 测试：`src/core/youtube/__tests__/*.test.ts`（11 套件，含 `channelSearch` / `videoMetaCache` / `loginProbe`）。
- Golden fixtures：`test/fixtures/youtube-data/`（json3 词级/滚动去重/非法、srv3 正常/非法、VTT 双语/滚动内联/注释序号/非法）— 输入与 `*.expected.json` 对比。
- 迁移自存量测试：`test-subtitle-parser-fixtures.mjs`、`test-vtt-parse.mjs`、`test-subtitle-timing.mjs`（解析器部分）、`test-caption-fetch.mjs`、`test-html-entities.mjs`、`test-video-meta-timeout.mjs`、`test-video-info-cache.mjs`（`videoMetaCache.test.ts`）、`test-youtube-login-probe-url.mjs` / `test-youtube-login-probe-path.mjs` / `test-self-check.mjs` 白名单断言（`loginProbe.test.ts`）。
- 覆盖率（模块代码）：语句 91%+、行 94%+、分支 83%+（阈值 ≥80%）。
