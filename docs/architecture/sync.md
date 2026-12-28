# sync —— 边界与不变式

- 状态：波次 1（T4，2026-12-26）落地。
- 位置：`src/core/sync/`
- 依赖：`foundation`（Result/AppError、HttpClient、KeyValueStore、Clock、Logger、SecretsService）、`settings`（`Settings` 类型、`SETTINGS_SYNCED_KEYS`、`DEFAULT_SETTINGS`/`normalizeSettings` 用于备份导入）。对 `learning` 只做 `import type`（数据形状）；对 `library` 的 `Subscription` 用本地结构类型对齐（library 在依赖顺序上后建，字段与老 `src/core/types.ts` 一致）。
- 新模块入口：`src/core/sync/facade.ts`（`createSyncFacade`）。老 `src/core/sync/index.ts` 及 7 个老文件（`collection/favorites/progress/sentences/subscriptions/vocabulary/webdav.ts`）原样保留给旧 App 编译，等 app-shell 迁移后删除；它们仍在 `config/quality/legacy-baseline.json` 的显式豁免清单中，新文件全部受 ESLint/Prettier 执法。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `types.ts` | 同步契约与文件形状 | `SyncTransport`（`get`/`put(path, data, ifMatchEtag?)`/可选 `ensureFolder`/`test`）、`SyncAdapter`（`subscriptions/favorites/sentences/vocabulary/history/settings` 数据源）、`SyncSummary`、`SyncStatus`、六类文件类型、`SYNC_FILES` 文件名表 |
| `transport.ts` | WebDAV 客户端 | `createWebDavTransport({ url, username, password, folder?, http, timeoutMs?, logger? })`；`buildWebdavUrl`、`encodeWebdavPath`、`encodeUtf8`/`decodeUtf8`、`utf8ToBase64`、`SyncConflictError`/`isSyncConflictError` |
| `config.ts` | 配置解析与校验 | `resolveWebdavConfig(settings, secrets)`（密码回退 SecureStore `webdavPassword`）、`validateWebdavConfig(config)` |
| `profiles.ts` | WebDAV 保存的配置与预设 | `normalizeWebdavProfiles`、`findMatchingWebdavProfile`、`upsertWebdavProfile`、`newWebdavProfileId`、`webdavServerUrlError`（仅 https，回环 http 豁免）、`WEBDAV_PROVIDERS`、`findWebdavProvider`、`webdavProfileNameFor`、`createWebdavProfileRepository`（KV 键 `webdavProfiles:v1`） |
| `merge.ts` | 通用并集+tombstone 合并 | `mergeCollection`、`mergeTombstones`、`sanitizeTombstones`、`tombstonesChanged`、`collectionPayloadChanged` |
| `favoritesMerge.ts` | 视频收藏合并 | `SyncedFavorite`（仅身份字段，不含进度）、`normalizeFavorite`、`mergeFavorites`、`favoritesPayloadChanged`、`favoritesLocalChanged`、`favoritesPayload` |
| `sentencesMerge.ts` | 句子收藏合并 | `SENTENCE_SYNC_LIMIT=500`、`normalizeSentence`、`mergeSentences`、`sentencesPayloadChanged`、`sentencesLocalChanged`、`sentencesPayload` |
| `vocabularyMerge.ts` | 生词合并 | `VOCABULARY_SYNC_LIMIT=2000`、`normalizeVocabularyEntry`、`mergeVocabulary`、`vocabularyPayloadChanged`、`vocabularyLocalChanged`、`vocabularyPayload` |
| `subscriptionsMerge.ts` | 订阅合并（有序集合） | `mergeSubscriptions`、`subscriptionPayloadChanged`、`localSubscriptionChanged` |
| `progressMerge.ts` | 进度合并（续播点） | `PROGRESS_LIMIT=60`、`PROGRESS_MAX_AGE_MS=30d`、`normalizeProgressItem`、`progressFromHistory`、`mergeProgress`、`applyProgressToHistory`、`progressLocalChanged`、`progressPayloadChanged`、`progressPayload` |
| `settingsMerge.ts` | settings 字段级合并 | `SYNCED_SETTING_KEYS`（仅 `sourceLang/targetLang/learningLang`）、`changedSettingKeys`、`stampsForAllKeys`、`normalizeStamps`、`pickSyncedSettings`、`mergeSettings`、`settingsFileChanged` |
| `settingsImport.ts` | 设置备份导入 | `parseSettingsImport(raw)`（剥离密码、忽略未知键、防原型污染） |
| `progressThrottle.ts` | 进度节流 | `createProgressThrottle({ clock, isEnabled, syncProgress, minIntervalMs? })`：`markDirty`/`flush`/`isDirty`/`dispose`，默认 3 分钟间隔 |
| `autoSync.ts` | 自动同步时机 | `createAutoSync({ clock, isEnabled, syncNow })`：默认 10 分钟间隔、失败后 1 分钟重试 |
| `service.ts` | 同步服务 | `createSyncService({ transport, adapter, clock?, logger?, onStatus? })`：`syncNow`（单飞去重）、`syncProgressOnly`、`testConnection` |
| `facade.ts` | 门面 | `createSyncFacade({ transport, adapter, clock?, logger?, isEnabled?, onStatus? })`：`syncNow`、`testConnection`、`markProgressDirty`、`flushProgressNow`、`maybeAutoSync`、`dispose` |

## WebDAV 文件格式（与老版本逐字节兼容）

| 文件 | 版本 | 形状 | 合并语义 |
|---|---|---|---|
| `subscriptions.json` | 2 | `{ version:2, updatedAt, orderUpdatedAt, items, deleted }` | 并集 + tombstone；顺序按 `orderUpdatedAt` 较新一方，新增项（本地独有或比共同基线更新的远端独有）按 `addedAt` 倒序置顶；频道统计字段互补 |
| `favorites.json` | 2 | `{ version:2, updatedAt, items: SyncedFavorite[], deleted }` | 并集 + tombstone；本地非空字段优先，远端补缺；仅身份字段（`videoId/title/author/thumbnail/savedAt`），进度只走 `progress.json` |
| `sentences.json` | 2 | `{ version:2, updatedAt, items: SentenceFavorite[], deleted }` | 并集 + tombstone；上限 500（按 `savedAt` 新者优先） |
| `vocabulary.json` | 2 | `{ version:2, updatedAt, items: WordEntry[], deleted }` | 并集 + tombstone；时间取 `max(updatedAt, createdAt)`；上限 2000 |
| `progress.json` | 1 | `{ version:1, updatedAt, items: ProgressItem[], deleted }` | 并集 + tombstone；`lastWatchedAt` 新者决定 `resumeAt`（含 0），`progress` 单调取大；只上传最近 30 天内最新 60 条 |
| `settings.json` | 1/2 | `{ version:2, updatedAt, stamps, settings: { sourceLang, targetLang, learningLang } }` | 字段级 last-writer-wins：v2 按 `stamps` 逐键比较，v1 用整文件 `updatedAt` 作为所有键时间戳；只写三个语言键，永不包含密码/主题/字幕等本地设置 |

- 目录默认 `Kissly`，支持多级目录（逐级 MKCOL，201/200/204/301/405 视为成功）。
- 路径逐段 `encodeURIComponent`；base 末尾斜杠归一化。WebDAV 路径没有 `kissmobile:` 前缀（该命名空间只用于本地 KV/密钥），六个文件直接位于配置目录下。
- 请求：`GET`（`Accept: application/json`，404 → 不存在，空文件视为不存在）、`PUT`（`Content-Type: application/json; charset=utf-8`，带 `If-Match` 时 412 → `SyncConflictError`）、`MKCOL`、`PROPFIND Depth: 0`（目录 URL 带尾斜杠，避免 Apache mod_dir 返回 301）。
- `If-Match` 发送前去掉弱校验标记 `W/`：RFC 9110 的 If-Match 用强比较，而 Apache mod_dav 的 GET 返回 `W/"..."`，原样回传会导致每次条件 PUT 都 412；Apache 接受去标记后的强形式，返回强 ETag 的服务器不受影响。
- 鉴权：`Authorization: Basic base64(utf8(username:password))`；401/403 → `AppError(kind:'auth')`；超时/网络 → `AppError(kind:'network')`；200 非 JSON → `AppError(kind:'parse', code:'webdav-json')`，绝不把坏文件当空文件覆盖。
- 七类合并域：subscriptions、favorites、sentences、vocabulary、progress、history（本地 tombstone 源，随 progress 合并）、settings（字段级）。WebDAV 上仍是老版本的 6 个 json 文件，不新增文件，保证新旧 App 对同一账户互通。

## 冲突处理与同步流程

1. `syncNow` 单飞：并发调用共享同一个 Promise。
2. `ensureFolder`（若 transport 提供）→ 并行同步 subscriptions / favorites / sentences / vocabulary → progress（best-effort，失败只记日志不失败整体）→ settings 最后写。
3. 每个集合：读本地快照 → GET 远端 → 解析（坏 JSON 直接报错，不覆盖）→ 合并 → 若远端缺失或 payload 有差异则 PUT（带远端 ETag）→ 若 412 冲突：重新 GET + 重新读最新本地 + 重新合并 + 再 PUT 一次 → 最后再读最新本地与最终合并结果合并，若本地有差异则 `replaceFromSync` 写回（保留同步期间用户的新增/删除）。
4. settings：先合并并写回本地（即使上传失败也保留并集），再按需 PUT；412 时重新 GET + 重新合并 + 写本地 + 再 PUT。
5. 进度节流：`markProgressDirty()` 在距上次成功上传不足 3 分钟时延迟到剩余时间再 PUT；`flushProgressNow()` 绕过节流（切后台用）；失败保留 dirty 标记待下次重试；未启用 WebDAV 时跳过。
6. 自动同步：`maybeAutoSync()` 在启用时最多每 10 分钟一次，上次失败后 1 分钟重试；未启用为 no-op。
7. 状态回调：`onStatus({ state: 'syncing' | 'ok' | 'error', message?, at? })` 供 UI 三态展示。

## 不变式

1. **格式兼容**：六个 WebDAV 文件名、版本号、字段名、tombstone 语义、settings 字段级时间戳与老版本完全一致；由 `test/fixtures/sync/` 黄金 fixtures 与 fake 传输层互通测试执法。
2. **L0 纯逻辑**：不 import `react` / `react-native` / `expo-*`；HTTP 经 foundation `HttpClient` 注入，测试不触网。
3. **依赖方向**：运行时只依赖 foundation 与 settings；对 learning 仅 `import type`；不依赖 library / translation / app-shell。由 `test/architecture/import-boundaries.test.ts` 执法。
4. **错误模型**：所有对外方法返回 `Result<T, AppError>`；412 用 `SyncConflictError`（`code:'webdav-conflict'`，`details.status=412`）按类型识别而非文案；坏远端 JSON 报 `parse` 错误且不覆盖远端。
5. **密钥安全**：WebDAV 密码只来自 settings 或 SecureStore（`webdavPassword`）；`settings.json` 只含三个语言键，永不包含密码/主题/字幕/引擎配置；日志不记录 Authorization。
6. **删除传播**：tombstone 取双方较新时间戳；删除后重新添加（时间戳晚于 tombstone）会清除 tombstone 并保留条目。
7. **进度语义**：`progress` 单调不回退；`resumeAt` 跟随较新一次观看（含回退到 0）；缺失/负数 `resumeAt` 回退旧值；只上传最近 30 天最新 60 条。
8. **本地优先不丢编辑**：同步期间本地新增/删除通过最终二次合并保留；412 重试重新读取双方状态。
9. **老文件共存**：新代码不修改老 `src/core/sync/index.ts` 等 8 个文件；新入口 `facade.ts` 与老入口并存直至 app-shell 迁移。

## 与其它模块的对齐点

- **learning**：`SyncAdapter` 的 favorites/sentences/vocabulary/history 直接对接 learning 仓库的 `snapshot()` / `replaceFromSync(items, tombstones)`；`HistoryItem`、`FavoriteItem`、`SentenceFavorite`、`WordEntry` 类型来自 learning。
- **library**：`Subscription` 本地结构类型与 library 的 `Subscription` 字段一致（`channelId/title/handle/avatar/group/subscriberCount/videoCount/addedAt/order`）；app-shell 用 library 的 `SubscriptionRepository` 实现 `SubscriptionSource`（`snapshot()` 返回 `{ items, tombstones, orderUpdatedAt }`，`replaceFromSync(items, tombstones, orderUpdatedAt)`）。
- **settings**：`SettingsSource` 由 app-shell 包装 settings 仓库 + stamps 状态（`load()` → `{ settings, stamps, updatedAt }`，`save(settings, stamps, updatedAt)`）；同步白名单以 settings 的 `SETTINGS_SYNCED_KEYS` 为准。
- **app-shell**：创建 `WebDavTransport`（注入 foundation `HttpClient`）、`SyncAdapter`、`createSyncFacade`；`onStatus` 驱动同步状态 UI；`markProgressDirty` 接历史变更，`flushProgressNow` 接 AppState 切后台，`maybeAutoSync` 接启动/定时；`resolveWebdavConfig` + `validateWebdavConfig` 供 WebDAV 设置页。

## 测试与覆盖

- `src/core/sync/__tests__/merge.test.ts`：迁移 `test-collection-sync`、`test-progress-sync`、`test-subscription-sync`、`test-settings-sync`、`test-settings-import`、`test-webdav-profiles` 断言。
- `src/core/sync/__tests__/transport.test.ts`：fake `HttpClient` 覆盖 URL 编码、UTF-8/base64、MKCOL/PROPFIND/GET/PUT、404/412/401/5xx、超时映射、配置解析与校验。
- `src/core/sync/__tests__/golden.test.ts`：`test/fixtures/sync/` 黄金 fixtures（6 类文件合并输出）+ fake 传输层新旧 App 互通场景（老 App 写文件 → 新 App 合并 → 老 App 再写 → 新 App 再合并）、412 冲突重试、progress best-effort。
- `src/core/sync/__tests__/service.test.ts`：进度节流（3 分钟、失败保留 dirty、并发 flush）、自动同步（10 分钟/1 分钟重试）、服务状态与单飞、settings/subscriptions 412、facade 接线。
- `src/core/sync/__tests__/integration.webdav.test.ts`：真 WebDAV 服务器集成测试，读取 `WEBDAV_TEST_URL` / `WEBDAV_TEST_USER` / `WEBDAV_TEST_PASS`，env 缺失时整组 `describe.skip`（CI 自动跳过）。覆盖连接与多级目录（含中文/空格路径）、上传下载与 If-Match 412、双客户端七类合并域端到端（含删除/重新添加 tombstone 传播）、412 冲突重试（favorites/settings）、进度节流与失败重试、自动同步时机、settings 字段级合并（含 v1 旧文件）、坏 JSON 不覆盖远端与 progress best-effort、6 个旧版文件格式与键名兼容。每个用例使用独立目录并在结束时清理。
- 行覆盖率 80%+（门 80%）。
