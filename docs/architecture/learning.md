# learning —— 边界与不变式

- 状态：波次 1（T4，2026-12-26）落地；波次 6 增补多词本、五态掌握度、闪卡会话与词详情提示词拆分（见文末「波次 6 更新」）。
- 位置：`src/core/learning/`
- 依赖：`foundation`（Result/AppError、KeyValueStore、Clock、Logger）、`settings`（仅 `Settings` 类型，用于朗读参数）。对 `youtube-data` 只依赖类型：用本地结构类型 `CueLike` / `CueTokenLike` 对齐 `RawCue` / `Cue` / `CueToken`，不 import youtube-data 运行时代码（分支独立、无循环依赖）。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `types.ts` | 数据形状（与老 `src/core/types.ts` 字段一一对应） | `WordEntry`、`SentenceFavorite`、`FavoriteItem`、`HistoryItem`、`ReviewGrade`、`ReviewResult`、`CollectionSnapshot<T>`、`Tombstones`；上限常量 `VOCABULARY_LIMIT=2000`、`SENTENCE_FAVORITE_LIMIT=500`、`HISTORY_LIMIT=120` |
| `vocabulary.ts` | 生词纯逻辑 | `normalizeWord`、`vocabularyKey/Id`、`deriveLemma`、`createWordEntry`、`mergeWordEntry`、`vocabularyToCsv`、`vocabularyToAnkiTsv`、`sanitizeFilename` |
| `srs.ts` | 间隔复习调度 | `ReviewScheduler` 接口（`id` + `schedule(entry, grade, now)`）、`createFixedIntervalScheduler()`（默认 1/3/7/15 天）、`scheduleReview`、`isWordDue`、`dueWordCount`、`vocabularySummary`、`reviewQueue` |
| `tokens.ts` | 字幕词元与高亮 | `tokenizeText`、`cueWordTokens`、`cueHasVocabularyWord`、`shouldRenderRichOverlay`、`tokenKaraokeState`、`buildVocabularyWordSet` |
| `normalize.ts` | 容错归一化（本地与同步共用） | `normalizeVocabularyEntry/List`、`normalizeSentence/List`、`normalizeFavorite/List`、`normalizeHistoryEntry/List`、`normalizeTombstones`、`mergeTombstones`、`tombstonesChanged`、`clamp01` |
| `history.ts` | 观看历史/续播纯逻辑 | `mergeHistoryEntry`、`resumeAtOf`、`watchedFraction`、`inContinueWatching`、`remainingSeconds`、`parseStartAt`、`resumeTarget` |
| `stats.ts` | 学习统计 | `computeLearningStats`、`dayKeyOf`、`LearningStats` |
| `plan.ts` | 学习计划/每日目标/提醒编排 | `parseReminderTime`、`formatReminderTime`、`isValidReminderTime`、`nextReminderAt`、`computeDailyProgress`、`computeTodayProgress`、`dailyGoalProgressCopy`、`reminderCopy`、`syncDailyReminder`（注入 `ReminderNotificationPort`） |
| `speech.ts` | 朗读参数与控制器 | `resolveSpeechOptions`、`normalizeSpeechText`、`createSpeechController`（注入 `SpeechSynthesizer`） |
| `shadowing.ts` | 跟读录音状态机 | `shadowingReducer`、`createShadowingSession`（idle → recording → recorded → playing / error） |
| `collectionStorage.ts` | 集合 KV 持久化 | `createCollectionStorage`（存储形状 `{ version: 1, items, deleted }`，与 WebDAV 集合文件同形） |
| `vocabularyRepository.ts` | 生词仓库 | `VocabularyRepository`：`list/snapshot/add/toggle/update/remove/review/due/summary/replaceFromSync/importLegacy/exportCsv/exportAnkiTsv` |
| `sentenceFavoritesRepository.ts` | 句子收藏仓库 | `SentenceFavoritesRepository`：`list/snapshot/toggle/remove/removeMany/replaceFromSync/importLegacy` |
| `favoritesRepository.ts` | 视频收藏仓库（Captain 裁定归本模块） | `FavoritesRepository`：`list/snapshot/toggle/remove/removeMany/replaceFromSync/importLegacy` |
| `historyRepository.ts` | 历史仓库 | `HistoryRepository`：`list/snapshot/record/remove/clear/replaceFromSync/importLegacy` |
| `repositories.ts` | 仓库工厂 + 老数据导入 | `createLearningRepositories({ kv, clock?, scheduler?, logger?, storageKeys? })`、`importLegacy(raw)` |
| `wordLookup.ts` | 查词（G6） | `createWordLookup({ kv, translate, http?, clock?, logger?, ttlMs? })` → `lookup(rawWord, sentence, options?)`；纯函数 `wordCacheKey`、`isEnglishWordToken`、`cleanMeaning`、`parseDictionaryPhonetics`；缓存键 `words:v1:<targetLang>:<word>`、TTL 30 天 |
| `wordDetail.ts` | AI 词详情（G6） | `createWordDetail({ kv, complete, hasProvider, clock?, logger?, ttlMs? })` → `hasProvider()`、`hasCached(word, targetLang?)`、`explain(word, sentence, meaning, options?)`；纯函数 `wordAiCacheKey`、`buildWordDetailSystemPrompt`、`buildWordDetailUserPrompt`；缓存键 `word-ai:v1:<targetLang>:<word>`、TTL 30 天 |
| `index.ts` | 门面 | 统一导出 |

## 数据模型与兼容

- 所有条目字段名、默认值、上限与老版本一致；`normalize*` 对脏数据修复或丢弃，不抛错。
- 本地 KV 键：`learning.vocabulary.v1`、`learning.sentences.v1`、`learning.favorites.v1`、`learning.history.v1`（可通过 `storageKeys` 覆盖）。存储形状 `{ version: 1, items, deleted }` 与 WebDAV 集合文件同形，sync 层可直接消费 `snapshot()`。
- 老 AsyncStorage 数据在 `kissmobile.app` 单个 JSON 中；`importLegacy(raw)` 接受该快照的 `vocabulary/vocabularyTombstones/sentenceFavorites/sentenceTombstones/favorites/favoriteTombstones/history/historyTombstones` 切片，做幂等并集导入（已有本地项优先、tombstone 取较新时间戳），供 app-shell 首次启动迁移调用。
- 删除传播：每个仓库维护 `tombstones`（id → 删除时间戳），`toggle/remove/clear` 写入，重新添加时清除；`replaceFromSync` 接收合并后的 items + tombstones。

## 不变式

1. **L0 纯逻辑**：不 import `react` / `react-native` / `expo-*`；平台能力（通知、TTS、录音、存储）全部经接口注入。由 `test/architecture/import-boundaries.test.ts` 执法。
2. **依赖方向**：learning 只依赖 foundation 与 settings（类型）；不依赖 translation / library / sync / app-shell。对 youtube-data 仅用本地结构类型对齐（`CueLike` 与 `RawCue`/`Cue` 结构兼容）。G6 的查词与 AI 词详情通过注入端口解耦：`WordTranslatePort`（app-shell 接 translation 的 `translateOne`）与 `WordDetailCompletePort` / `hasProvider`（app-shell 接 translation 的 `createAiCompletion`），模块内不 import translation 运行时代码。
3. **错误模型**：仓库方法全部返回 `Result<T, AppError>`；读写失败转 `AppError(kind:'storage')` 并 `logger.warn`，不抛异常、不空 catch；无效输入返回 `AppError(kind:'parse')`。
4. **SRS 可替换**：`ReviewScheduler` 是唯一调度缝；默认实现保持老行为（认识 1/3/7/15 天递进，模糊→learning 1 天，不认识→new 1 天）。FSRS 已批准波次 2 升级，届时新增实现同一接口的调度器，仓库与 UI 不改。
5. **上限与单调性**：生词 ≤2000、句子收藏 ≤500、历史 ≤120；`progress` 单调不回退，`resumeAt` 跟随真实 seek（含回退到 0），`savedAt` 不可变。
6. **每日目标口径**：今日新增生词数 / 今日新增句子收藏数；连续天数在今天无活动时保留截至昨天的连续记录。
7. **朗读/跟读**：朗读参数范围与 settings 归一化一致（rate/pitch 0.5–2，默认 0.9/1）；跟读状态机不依赖 UI，录音文件缺失进入 `error` 态而非静默。
8. **零密钥**：本模块不接触任何 API Key / WebDAV 凭据。

## 与其它模块的对齐点

- **youtube-data**：`CueLike = { text: string; tokens?: { text; start; end }[] }` 与 T2 的 `RawCue` / captions `Cue` 结构兼容；`cueWordTokens` 可直接接收 T2 的 cue。
- **sync**：sync 读取各仓库 `snapshot()` 的 `{ items, tombstones }`，合并后调用 `replaceFromSync(items, tombstones)`；`normalize*` 由 sync 复用，保证远端行修复规则一致。
- **library**：`HistoryItem` 与 library 的「继续观看/播客继续收听」共用同一形状；`FavoriteItem` 与 library 的收藏卡转换共用同一形状。
- **app-shell**：通知用 `syncDailyReminder({ enabled, time, lang, port })` 注入 expo-notifications 适配器；TTS 用 `createSpeechController` 注入 expo-speech；跟读用 `createShadowingSession` 驱动 expo-audio；朗读参数用 `resolveSpeechOptions(settings)`。

## 老接口对照

| 老文件 | 新位置 |
|---|---|
| `src/core/vocabulary.ts` | `learning/vocabulary.ts` |
| `src/core/srs.ts` | `learning/srs.ts` + `learning/tokens.ts` |
| `src/core/learningStats.ts` | `learning/stats.ts` |
| `src/core/watchProgress.ts` | `learning/history.ts` |
| `src/core/reminder.ts` | `learning/plan.ts` |
| `src/core/notifications.ts` | `learning/plan.ts`（纯编排）+ app-shell 的 expo 适配器 |
| `src/core/speechOptions.ts` | `learning/speech.ts` |
| `src/core/store.ts` 的 vocabulary/sentenceFavorites/favorites/history 切片 | 四个 Repository + `importLegacy` |
| `src/core/wordLookup.ts` | `learning/wordLookup.ts`（G6 已吸收；翻译经 `WordTranslatePort` 注入，音标经 `HttpClient` 注入） |
| `src/core/wordDetail.ts` | `learning/wordDetail.ts`（G6 已吸收；AI 补全经 `WordDetailCompletePort` 注入，app-shell 接 translation `createAiCompletion`） |

## 测试与覆盖

- `src/core/learning/__tests__/vocabulary-srs.test.ts`：迁移 `test-f-batch1.mjs` 的生词/SRS/词元断言。
- `src/core/learning/__tests__/history-stats.test.ts`：迁移 `test-watch-progress.mjs` 与 `test-f-batch1.mjs` 统计断言。
- `src/core/learning/__tests__/plan-speech-shadowing.test.ts`：迁移 `test-f-batch2.mjs` / `test-b6-consistency.mjs` 提醒断言，新增朗读/跟读测试。
- `src/core/learning/__tests__/repositories.test.ts`：仓库 CRUD、上限、tombstone、老数据导入、存储失败降级。
- `src/core/learning/__tests__/wordLookup.test.ts`：G6 查词（词形校验、释义清理、音标解析、缓存命中/过期/强制刷新、翻译与音标失败降级、存储失败日志）。
- `src/core/learning/__tests__/wordDetail.test.ts`：G6 AI 词详情（缓存键与提示词、provider 可用性、缓存命中/过期/强制刷新、空响应与错误传播、存储失败日志）。
- 行覆盖率 95%+（门 80%）。

## 波次 6 更新（W6-11 / W6-12 / W6-24）

- **多词本**：新增 `wordBooks.ts`，存储键 `learning.books.v1`（旧 `learning.vocabulary.v1` 兼容）；导出 `normalizeWordBook*`、`resolveBookId`、`mergeWordBooks`、`booksChanged`。`WordBook` 与 `WordEntry.bookId?`、`CreateWordBookInput` 等类型在 `types.ts`。
- **五态掌握度**：`VocabularyMastery = 'new' | 'learning' | 'reviewing' | 'familiar' | 'known'`；`VocabularySummary` 增加 `reviewing` / `familiar` 计数；旧词条按归一化规则映射，不破坏既有生词数据。
- **闪卡 / 复习界面**：学习页闪卡会话基于 learning 仓库与 SRS 调度器，不把复习状态塞进 UI 持久化。
- **词详情提示词**：`wordDetail.prompts.ts` 从 `wordDetail.ts` 拆为纯数据 / 提示词模块，是 CJK lint 的精确豁免文件之一（见 [`i18n-and-gates.md`](i18n-and-gates.md)）。
- **文案 key 化**：学习统计、缓存分类、词本名 / 提示等由 `src/core/i18n.ts` 的 key catalog 提供三语，不再在 core 里拼中文原句。
- 同步：多词本与生词集合进入既有 WebDAV 合并链路（见 [`sync.md`](sync.md)）；修改多词本合并必须补纯函数单测。
