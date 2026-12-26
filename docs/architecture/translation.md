# translation —— 边界与不变式

- 状态：波次 1（T3，2026-12-26）落地。
- 位置：`src/core/translate/`（新模块文件与遗留 `src/core/translate/*.ts` 并存；遗留文件由 app-shell/player 重写后移除，本模块不修改它们）。
- 依赖：`foundation`（Result/AppError、HttpClient、KeyValueStore、SecretsService、Clock、Logger）、`settings`（`ProviderId`、`Settings` 类型、`TARGET_LANGUAGES`）。不依赖 `youtube-data`：`refactor/youtube-data` 尚未包含 foundation，本分支从 `refactor/foundation` 切出，按 T2 对齐报告在 `types.ts` 内联 `RawCue` 形状（`{ start, end, text, tokens?, timingPrecision? }`）。
- 公共入口：`src/core/translate/translation.ts`（`createTranslationService`、`translateCues(service, options)` 及全部类型/纯函数再导出）。注意：目录内遗留 `index.ts` 仍被老 app 代码引用，新模块入口刻意命名为 `translation.ts`，避免与遗留 `index.ts` 冲突。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `types.ts` | 模块类型 | `RawCue`、`Cue`、`TranslationSettings`、`TranslateOptions`、`TranslatedBatch`、`TranslationEngine`（§6.1：`id` + `translate(texts, opts): Promise<Result<string[]>>`） |
| `constants.ts` | 调度/缓存/批处理常量 | 窗口（±15s/120s、40 段）、批大小（免费 6/12、AI 12/18）、并发 2、重试 2s、节流 300ms/1s/3s、缓存 TTL 30 天、标题缓存 3000 条/1.5s、快速切换 3s/2min、超时钳制 5s–120s |
| `errors.ts` | 错误分类与 HTTP 状态映射 | `httpStatusError`（401/403→auth、429/5xx→network、其余→unknown，`details.status`）、`errorStatus`、`isTimeoutError`、`isRetryableBatchError`、`isCancelledError` |
| `routing.ts` | 自动链与顺序治理 | `normalizeAutoFreeOrder` / `normalizeAutoPaidOrder`（补全缺失引擎、OpenRouter 迁移）、`moveAutoOrderItem`、`buildProviderChain`、`isPaidFallbackProvider`、`autoCacheProviders` |
| `engineDragLayout.ts` | 设置页拖动排序槽位纯函数 | `computeEngineDomSlots`、`shiftedDragSlot` |
| `providerGate.ts` | 每引擎限流闸门 | `createProviderGate({ clock, logger, enabled })`：`withProviderGate`、`isCoolingDown`、`cooldownRemainingMs`、`snapshot`、`listHealth`、`reset`；`parseRetryAfterMs`、`MAX_COOLDOWN_MS=30000` |
| `health.ts` | 候选引擎健康规划与降级提示 | `planProviderAttempts`（全冷却等最早恢复，否则跳过冷却引擎）、`createFallbackNotices`（record/consume/reset，20s 过期） |
| `openaiEndpoints.ts` | OpenAI 兼容端点 profile | `normalizeOpenAiProfiles`、`normalizeOpenAiProfileId`、`activeOpenAiProfile`、`newOpenAiProfile`、`openaiBaseUrlError`（仅 https，回环 http 豁免） |
| `systemLanguage.ts` | ML Kit 语言解析与校验 | `resolveSystemSource`、`normalizeSystemLanguage`、`SYSTEM_TRANSLATE_LANGUAGES`（59 种）、`assertSystemLanguageSupported`、`UnsupportedSystemLanguageError`（`ERR_SYSTEM_LANGUAGE`） |
| `apiKeys.ts` | 凭据读取（只经 `SecretsService`） | `getOpenAiProfileKey`、`getActiveOpenAiKey`、`readTranslationSecrets`、`createSecretsSnapshot`（read/cache/peek/warm） |
| `hash.ts` | 标题缓存哈希 | `hashString`（与遗留实现逐字节一致，保证旧标题缓存可命中） |
| `cache/cacheKey.ts` | 缓存键 | `providerCacheScope`、`cueCacheKeyForProvider`（`cues:v4:…`）、`cueCacheKey`、`titleCacheKey` |
| `cache/cacheSelection.ts` | 缓存挑选 | `cueCacheMatches`（±2ms 时间容差 + 文本全等）、`pickBestCueCache`（译文最多优先，平局取新） |
| `cache/cache.ts` | KV 翻译缓存 | `createTranslationCache`：`loadEntry`/`loadEntriesMany`/`save`/`saveMany`/`remove`/`clearPrefix`；载荷 `{ at, value }`，过期自动删除，失败只记日志不抛 |
| `cache/titleCache.ts` | 标题缓存 | `createTitleCache`：`title-cache:<key>` 单条落盘、1.5s 防抖合并 dirty 写、上限 3000 条裁剪并删旧键、`flush`/`reset` |
| `engines/shared.ts` | 引擎公共依赖与工具 | `EngineDeps`（http/gate/secrets/getSettings/clock/logger/google2ApiKey/systemBridge）、`withTimeout`、`splitByBudget`、`mapLimit`、`providerLabel` |
| `engines/microsoft.ts` | 微软免费引擎 | `createMicrosoftEngine`、`microsoftTarget`、`parseMicrosoftResponse` |
| `engines/google.ts` + `googleBatch.ts` | 谷歌免费引擎 | `createGoogleEngine`、`googleTarget`、`splitBatches`、`parseBatchResponse`、`GoogleShapeError` |
| `engines/google2.ts` | Google 备用引擎 | `createGoogle2Engine`、`encodeGoogle2Text`、`decodeGoogle2Text` |
| `engines/system.ts` | 系统内置（ML Kit）引擎 | `createSystemEngine`、`isSystemTranslationAvailable`、`prepareSystemLanguagePack`、`SystemTranslateBridge` 接口 |
| `engines/ai.ts` | DeepSeek 系 AI 引擎（deepseek/siliconflow/openrouter/openai） | `createAiEngine`、`aiTranslate`、`aiRawCompletion`、`deepseekConfig`/`siliconflowConfig`/`openrouterConfig`/`openaiConfig`、`parseArray`、`splitAiBatches`、`shouldSplitAiError` |
| `engines/index.ts` | 引擎注册表 | `createEngineRegistry(deps)` → 8 个具体引擎 |
| `aiCompletion.ts` | 非会话 AI 补全（断句/词详情共用） | `createAiCompletion(deps)`：`complete({ system, user, temperature?, providerOrder? })`、`hasProvider(providerOrder?)`；按 provider 顺序解析 Key/端点，复用 provider 闸门与 `aiRawCompletion` |
| `segmentation.ts` | AI 断句（G5） | `createAiSegmentationService({ ...engineDeps, kv, cache? })`：`createPlan(cues, contextTitle?)`、`getPlan(videoId, trackKey, cues, contextTitle?)`；纯函数 `parseSegmentationResponse`、`segmentationBatches`、`segmentationCacheKey`、`normalizeSegmentationText`、`compactSegmentationText`；缓存键 `ai-seg:v1:<videoId>:<trackKey>:<hash>`、TTL 30 天 |
| `session/window.ts` | 翻译窗口 | `computeWindow`、`extendWindow`、`needsWindowRefill`、`isSeekJump`、`isAnchorOutsideWindow`、`videoEndSeconds` |
| `session/batching.ts` | 窗口批处理 | `collectPendingCueIndices`、`planForegroundTasks`、`planBackgroundTask`、`translationCoverage`、`shouldStartAutoFill` |
| `session/schedule.ts` | 整稿批调度 | `cueBatchRanges`、`batchIndexAtAnchor`、`pickNextCueBatch` |
| `session/quickSwitch.ts` | 快速切换状态机 | `createQuickSwitchController`：`shouldTryPrimary`、`onPrimarySuccess`、`onPrimaryTimeout`、`onPrimaryFailure`、`consumeNotice`、`snapshot`、`reset` |
| `session/session.ts` | 会话调度 | `createTranslationSession` / `TranslationSession`（`start`/`setAnchor`/`setPlaybackState`/`stop`/`translateAll`/`getProgress`） |
| `translation.ts` | 服务门面 | `createTranslationService`：`translateTexts`、`translateOne`、`translateWithProvider`、`translateCueList`、`translateCues`、`translateTitles`、`testTranslation`、`flushTitleCacheSave`、`resetTranslationCacheMemory`、`providerDisplayName`、`consumeFallbackNotice` |

## 各引擎凭据与限流策略

| 引擎 | 端点 | 凭据来源（全部经 `SecretsService` 注入） | 批限制 | 闸门（并发/最小间隔/429 冷却） | 重试与回退 |
|---|---|---|---|---|---|
| `microsoft` | `edge.microsoft.com/translate/translatetext` | 无（免费公共端点） | 12 条 / 900 字符 | 2 / 100ms / 3s | 非 4xx 重试 1 次（300ms）；4xx 立即抛；429 冷却后由外层链切换 |
| `google` | `translate.googleapis.com/translate_a/t`（批量）与 `/single`（逐句兜底） | 无（免费公共端点） | 12 条 / 1200 字符 | 2 / 200ms / 5s | 形状错误（条数/JSON）逐句重试；非 4xx 重试 1 次（300ms）；429 不重试 |
| `google2` | `translate-pa.googleapis.com/v1/translateHtml` | `EngineDeps.google2ApiKey`（公共预设 key，由 app 配置注入，源码零密钥；缺失返回 `MISSING_API_KEY`） | 12 条 / 批，批并发 2 | 2 / 150ms / 5s | 不重试；429 记 warn 并冷却 |
| `system` | 原生 ML Kit（经 `SystemTranslateBridge` 注入） | 无（设备端语言包） | 整批 | 2 / 0ms / 0ms | 语言校验先于原生调用；prepare/translate 均受超时约束；不可用返回 `SYSTEM_UNAVAILABLE` |
| `deepseek` | `api.deepseek.com/chat/completions` | `SecretStore` 名 `deepseek` | 18 条 / 1600 字符（AI 批） | 2 / 100ms / 2s | 5xx/网络重试 1 次（400ms）；超时/条数不符立即二分拆批（条数不符最多 3 层）；401/429 不重试；`thinking` 显式 disabled/enabled |
| `siliconflow` | `api.siliconflow.cn/v1/chat/completions` | `SecretStore` 名 `siliconflow` | 同上 | 2 / 100ms / 2s | 同上 |
| `openrouter` | `openrouter.ai/api/v1/chat/completions` | `SecretStore` 名 `openrouter` | 同上 | 2 / 100ms / 2s | 同上；附带 `HTTP-Referer` / `X-Title` 归因头 |
| `openai` | 活动 profile 的 `baseUrl + /chat/completions` | `SecretStore` 名 `openaiProfile-<safeId>`（活动 profile） | 同上 | 2 / 100ms / 2s | 同上；`baseUrl` 仅 https（回环 http 豁免），非法返回 `INVALID_BASE_URL` |

- 闸门冷却：HTTP 429 响应头 `Retry-After`（秒或 HTTP 日期）或错误 `details.retryAfterMs`，上限 30s；`system` 冷却为 0。
- 所有引擎失败均返回 `Result` 的 `err(AppError)`，不向调用方抛异常；`MISSING_API_KEY` 在链上视为配置缺口直接跳过，不计入失败引擎。
- 付费兜底：`isPaidFallbackProvider` 为真且 `paidFallbackConfirmed` 未置位时，首次付费调用前调用 `confirmPaidFallback`；拒绝返回 `PAID_FALLBACK_CANCELLED`。手动选择付费引擎永不静默切换。

## 会话调度（`translateCues` / `createTranslationSession`）

- 两阶段：前台窗口（锚点前 15s / 后 120s，最多 40 段，2 个 worker，当前句优先、回看一批次之）→ 覆盖率 ≥90% 且前台稳定（非广告/非 seek/非后台）时 1 个后台任务从首个缺失句顺序补齐。
- 批大小：免费引擎前台 6 / 后台 12；AI 引擎前台 12 / 后台 18；`auto` 在付费引擎实际应答前按免费大小。
- 结果按原始 cue 下标合并；空字幕行永不发送给引擎；同一行连续 2 次空结果标记失败，避免无限重试。
- 瞬态批错误（非超时、429/5xx/无状态码）延迟 2s 重试 1 次；`stop()` 会中断重试等待并停止后续调度，但已发出的请求结果仍写回内存与缓存。
- 进度回调 300ms 节流 + 元数据指纹去重；未变化字幕行复用同一 `Cue` 对象引用；锚点 1s 节流；缓存写 3s 节流并在窗口完成/全部完成/暂停/后台/停止时立即 flush。
- 缓存键：`cues:v4:<videoId>:<trackKey>:<from>:<to>:<providerScope>`；auto 模式读取全部引擎键 + 所有 OpenAI profile 键，写入 `auto` 与实际引擎键；手动免费引擎兜底付费时同时写手动选择键与实际引擎键；TTL 30 天。
- 整稿翻译 `translateCueList`：12 段固定批、2 worker、锚点优先向前扫、seek 重排未开始批次、每批最多 2 次尝试、全局 1 次延迟重试、缓存写串行化、返回 `untranslated` 计数。

## AI 断句（`segmentation.ts`，G5）

- 接入点：`createTranslationService` 暴露 `service.segmentation`（`AiSegmentationService`），与 `translateCues` 会话并列；也可独立 `createAiSegmentationService({ ...engineDeps, kv, cache? })`。调用方在 `sentenceMode === 'ai'` 时调用 `getPlan(videoId, trackKey, cues, contextTitle?)`，失败/无 provider 时回退本地智能断句。
- 触发条件：只在用户明确选择付费 AI 引擎（`resolveSegmentationProvider(settings)` 非空）且该引擎有 Key 时运行；`auto` / 免费引擎 / 缺 Key 返回 `ok(null)`，由本地智能断句兜底，不后台遍历其它付费引擎。
- 调度复用：批切分用 `splitByBudget`（10 句 / 1400 字符），缓存用 `createTranslationCache`，AI 调用用 `createAiCompletion` + `aiRawCompletion`；不复制会话窗口、自动补全或重试调度。
- 拆批错误分类（断句专用）：超时、解析/格式/条数错误、HTTP 408 / 413 / 5xx 可拆批；无状态码的传输错误（断网/DNS）、auth/取消、`MISSING_API_KEY` / `NO_AI_PROVIDER` / `INVALID_BASE_URL`、429 及其它 4xx 不拆批，避免断网时把一批放大成整棵二分请求树。
- 解析与校验：`parseSegmentationResponse` 返回 `Result`；外层条数不匹配/非法 JSON 为 `AI_SEGMENTATION_INVALID_FORMAT` / `AI_SEGMENTATION_COUNT_MISMATCH`；单句非法（空、>4 卡、卡 <2 字符、拼接与原句不一致）记为 `null`，保留其它句。
- 拆批：可拆错误且批内 >1 句时二分递归；单句失败记 `null`；不可拆错误直接返回 `err` 并 `logger.warn`。
- 缓存：键 `ai-seg:v1:<videoId>:<trackKey>:<hash>`（`hashString` 对归一化 cue 文本按 `\n` 连接），载荷 `{ at, value }`，TTL 30 天；缓存数组长度必须等于 cue 数；失败结果不写缓存。

## 快速切换状态机（参考应用行为蓝本）

- 会话可选启用 `quickSwitch`：主引擎（默认 `google`）等待 `googleWaitMs`（默认 3000ms）；超时即切到兜底引擎（默认 `system`）并产生 `timeout` 提示；原请求继续运行，结果到达后覆盖兜底译文并切回主引擎（`onPrimarySuccess`）。
- 主引擎网络失败（如移动数据断开）立即切到兜底并记录 `network`，下一次批任务直接从兜底开始；其他失败记为 `failed`。
- 切换后 `recheckMs`（默认 2 分钟）内不再尝试主引擎，到期后下一批重新尝试主引擎。
- 提示经 `consumeNotice` 一次性取走，超过 20s 自动丢弃；`snapshot` 随进度回调暴露 `mode`/`notice`/`lastPrimaryFailureKind`/`nextPrimaryAttemptAt`。

## 不变式

1. **L0 纯逻辑**：新模块不 import `react` / `react-native` / `expo-*`；平台能力全部经 `HttpClient`、`KeyValueStore`、`SecretsService`、`Clock`、`SystemTranslateBridge` 注入。
2. **依赖方向**：translation 只依赖 `foundation` 与 `settings`；不反向依赖 player/library/app-shell，也不 import 遗留 `src/core/*.ts`。
3. **错误模型唯一**：引擎与门面失败统一为 `Result<T, AppError>`；HTTP 状态映射到六类 `AppError` 并携带 `details.status`；禁止空 catch（每个 catch 至少 `logger.warn`/`debug` 或转成错误态）；零 `console.log`。
4. **密钥只进 SecureStore**：源码零 API Key（含 google2 公共预设 key，改为注入）；测试全部使用 `createMemorySecretStore` 假实现；日志脱敏由 foundation logger 负责。
5. **缓存兼容**：键格式 `cues:v4:…`、`title-cache:…` 与载荷 `{ at, value }` 与老版本一致；`hashString` 与遗留实现一致；KV 逻辑键经 foundation 的 `kissmobile:` 命名空间适配，老数据直接可读。
6. **结果按 cue 下标合并**：任何重排/并发/seek 都不能打乱字幕顺序；空行不请求、不覆盖。
7. **付费纪律**：首次付费兜底前确认一次；手动付费引擎不静默切换；缺 Key 引擎跳过且不记为失败。
8. **限流全局化**：闸门状态按 provider 在服务实例内共享（跨视频/跨会话不重置）；429 冷却上限 30s；全冷却时等最早恢复，否则跳过冷却引擎。
9. **缓存写串行化**：整稿翻译与 session 的缓存快照写入按顺序执行，旧快照不得覆盖新译文；缓存失败不影响已显示译文。
10. **标题缓存有界**：最多 3000 条，1.5s 防抖合并 dirty 写，`flush` 立即落盘，`reset` 取消待写任务并丢弃旧数据。
11. **停止语义**：`stop()` 停止新任务、中断重试/冷却等待、立即 flush；在途请求结果仍落缓存，但不再触发进度回调。
12. **接口冻结**：`TranslationEngine` 形状遵循规格 §6.1；新增引擎须实现同一接口并注册到 `createEngineRegistry`。

## 平台适配点（app-shell / 平台层注入）

- `HttpClient`：`createHttpClient()`（foundation）。
- `KeyValueStore`：`createAsyncKeyValueStore({ backend: AsyncStorage })`（foundation，保留 `kissmobile:` 命名空间）。
- `SecretsService`：`createSecretsService(createSecureStoreAdapter())`（foundation）。
- `getSettings`：从 settings store 读取 `TranslationSettings` 切片。
- `systemBridge`：包装 `modules/kissly-system-translate` 的 `isSystemTranslationAvailable` / `prepareSystemTranslation` / `systemTranslate`，实现 `SystemTranslateBridge`（保持 core 不 import 原生模块）。
- `google2ApiKey`：由 app 配置注入公共预设 key（源码不落密钥）。
- `createSecretsSnapshot`：翻译设置页冷启动预热与首帧渲染用。

## 老接口对照

| 遗留文件 | 新位置 |
|---|---|
| `translate/index.ts` | `translation.ts`（`translateTexts`/`translateOne`/`translateCueList`/`translateTitles`/`testTranslation`/`providerDisplayName`） |
| `translate/session.ts` | `session/session.ts` + `session/{window,batching,schedule,quickSwitch}.ts` |
| `translate/ai.ts` | `engines/ai.ts`（`aiAnalyzeSentence`/`aiRawCompletion` 属学习/词详情模块，不在本模块范围） |
| `translate/google.ts` / `google2.ts` / `microsoft.ts` / `system.ts` / `googleBatch.ts` | `engines/*` |
| `translate/autoOrder.ts` / `dragLayout.ts` | `routing.ts` / `engineDragLayout.ts` |
| `translate/cacheKey.ts` / `cacheSelection.ts` | `cache/cacheKey.ts` / `cache/cacheSelection.ts` |
| `translate/requestGate.ts` / `engineHealth.ts` | `providerGate.ts` / `health.ts` |
| `translate/openaiProfiles.ts` / `credentials.ts` / `settingsSecrets.ts` | `openaiEndpoints.ts` / `apiKeys.ts` |
| `translate/language.ts` | `systemLanguage.ts` |
| `translate/config.ts` | `constants.ts` |
| `translate/aiSegmentation.ts` | `segmentation.ts`（G5 已吸收：复用 `splitByBudget` / `shouldSplitAiError` / `createTranslationCache` / `resolveSegmentationProvider` / `createAiCompletion`，不复制会话窗口与自动补全调度） |
| `translate/ai.ts` 的 `aiRawCompletion` | `engines/ai.ts` 的 `aiRawCompletion`（Result 化）+ `aiCompletion.ts`（provider 顺序解析，供断句与 learning 词详情注入） |

## 测试与覆盖

- 套件：`src/core/translate/__tests__/` 下 13 个 jest 套件（routing、cacheKey、language-and-endpoints、providerGate、health-and-constants、cache、apiKeys、engines-free、engines-ai、service、session-pure、session、aiCompletion、segmentation），迁移并扩展了遗留 oracle：`test-translation-batching`、`test-cue-translation-scheduler`、`test-session-stop-cache`、`test-auto-complete`、`test-translation-cache-key`、`test-auto-translation-order`、`test-google-batching`、`test-request-gate`、`test-rate-limit-fallback`、`test-translate-engine-health`、`test-translate-cooldown-skip`、`test-paid-fallback-confirm`、`test-ai-retry`、`test-deepseek-thinking`、`test-openai-profiles`、`test-system-language`、`test-engine-drag-layout`、`test-title-cache-debounce`、`test-cue-schedule`、`test-subtitle-window`、`test-openrouter-config`；G5 新增 `segmentation.test.ts` 与 `aiCompletion.test.ts`。
- 无凭据引擎（microsoft/google/google2/system）用假 `HttpClient` / 假 `SystemTranslateBridge` 做真实请求与解析测试；依赖凭据的 AI 引擎用假 `SecretStore` 做契约测试，绝不使用真实 key。
- 覆盖率门：`config/quality/coverage-baseline.json` 注册 `translation`（`src/core/translate/`，门 85%）；实测行覆盖 96%+，`session/session.ts` 91%+。
