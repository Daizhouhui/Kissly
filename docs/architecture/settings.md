# settings —— 边界与不变式

- 状态：已实现（2026-12-26 起落地并合入 `dev`，接口契约冻结）。
- 位置：`src/core/settings/`
- 依赖：仅 `src/core/foundation/`。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `types.ts` | Settings 模型与枚举类型 | `Settings`、`SettingsKey`、`SubtitlePrefs`、`WebDavConfig`、`OpenAiProfile` 等 |
| `defaults.ts` | 默认值与常量 | `DEFAULT_SETTINGS`、`DESIGN_VERSION`、`TARGET_LANGUAGES`、`SETTINGS_SYNCED_KEYS` |
| `normalize.ts` | 容错归一化 | `normalizeSettings(raw)`、`normalizeLandscapePosition`、`normalizeRequestTimeoutMs`、provider 顺序 / OpenAI profile / 字幕模板规范化 |
| `subtitleAppearance.ts` | 字幕外观契约：枚举白名单、区间/步进表、权重与字体族映射、字号公式常量、内置预设 | `SUBTITLE_APPEARANCE_RANGES`、`SUBTITLE_METRICS_RULES`、`SUBTITLE_FONT_MATRIX`、`SUBTITLE_PRESETS`、`clampSubtitleRange`、`subtitleFontFamily`、`subtitleFontWeight` 等 |
| `stabilize.ts` | 引用稳定化 | `stabilizeSettings(prev, next)`：同值返回 `prev`，局部变化只换受影响分支引用 |
| `migrate.ts` | 迁移链 | `migrateSettingsForDesign`、`resolveSettings(raw, prev?)`（migrate → normalize → stabilize） |
| `registry.ts` | 设置注册表 | `SETTINGS_REGISTRY`、`getSettingDescriptor`、`syncedSettingKeys`、`resettableSettingKeys`、`searchSettings` |
| `legacyKeys.ts` | 遗留存储键归属与迁移 | `PLAYER_QUALITY_PREF_STORAGE_KEY`、`SEARCH_HISTORY_STORAGE_KEY`、`SELF_CHECK_STORAGE_KEY`、`LEGACY_STORAGE_KEYS`、`isPlayerQualityPref`、`readLegacyPlayerQualityPref`、`applyLegacyPlayerQualityPref` |
| `state.ts` | 设置页状态逻辑（无 UI） | `applySettingsPatch`、`resetSettingsToDefaults`、`redactSettingsForExport`、`pickSyncedSettings`、`settingsPageReducer`、`createSettingsPageController`、`createKvSettingsRepository` |
| `index.ts` | 门面 | 统一导出 |

## 数据模型

`Settings` 字段与老版本 `src/core/types.ts` 的 `Settings` 一一对应，并补入 `playerQualityPref`（43 个顶层键），保证老 AsyncStorage / WebDAV 数据形状兼容。

- `playerQualityPref: PlayerQualityPref`：取值与老 `src/core/playerQuality.ts` 一致（`auto` / `highres` / `hd2880` / `hd2160` / `hd1440` / `hd1080` / `hd720` / `large` / `medium` / `small` / `tiny`），默认 `auto`；注册表分组 `playback`、`sync: false`、`reset: true`、`searchable: true`。
- 注册表分组跟随 UI 语义：`speechRate` / `speechPitch` / `speechAccent` 归 `voice`（朗读），`showTranslationBadge` / `showExplainerCopy` / `showChannelNickname` 归 `appearance`（外观），`playerQualityPref` 归 `playback`。

## 字幕外观契约（`subtitleAppearance.ts`）

- 唯一入口：`src/core/settings/subtitleAppearance.ts`。播放面板、设置页、逐句稿/精听卡的字号差值、行高、字重、字体族、数值区间与内置预设补丁都引用本契约；UI 层不得保留第二份区间、映射或预设副本。
- 公式口径：字号差值与行高系数见 `SUBTITLE_METRICS_RULES`（配合 `src/core/subtitleTypography.ts` 的 `subtitleTextMetrics`）；五档权重刻度见 `SUBTITLE_WEIGHT_TO_FONT_WEIGHT`；字体族按 `SUBTITLE_FONT_MATRIX` 的双端可用性与 fallback 经 `subtitleFontFamily(font, platform)` 解析。
- 区间与夹取：数值字段上下限/步长由 `SUBTITLE_APPEARANCE_RANGES` 与 `clampSubtitleRange` 派生；设置页 Stepper 的 min/max/step 一律取自该表，不写死数字；normalize 对越界值回填区间端点。Wave8 契约 v2 区间：竖屏 14–36、横屏 12–40、精听 16–28；`repeatCount` 1–20。
- 快捷档与边样式（Wave8 W8-01/04/03）：`SUBTITLE_FONT_SIZE_QUICK_PRESETS`（竖屏 16/20/26/32、横屏 16/24/30/36、精听 16/20/24/28）、`SUBTITLE_REPEAT_COUNT_QUICK`（3/5/10）；`SUBTITLE_EDGE_STYLE_VALUES=['none','shadow']` 与 `SubtitlePrefs.edgeStyle`（可选补丁字段 `SubtitleStylePatch.edgeStyle`，默认/compact/focus 为 `none`，cinema 为 `shadow`）；`SUBTITLE_OVERLAY_MAX_LINES=2` 限制视频上字幕最多两行（tail 截断）。`edgeStyle` 只做无/阴影两档（挡字阴影走主题 scrimStrong token），不做描边；自定义字体打包仍挂起。
- 兼容：旧存档/旧模板缺字段由 normalize 回填默认（`edgeStyle` 回填 `none`）；未知枚举回填默认；模板与预设快照只含 `SubtitleStylePatch` 样式字段，行为类开关（`showOnVideo`、`autoNext`、`transcript`、`repeatCount`、`repeatInterval`、精听揭示模式等）不进补丁。
- 已落地口径（Wave8）：`backgroundOpacity` 只作用于视频上字幕文字底块（逐句稿无底块）；`showOnVideo=false` 时不渲染视频上字幕 overlay（逐句稿/精听仍可读）；逐句稿非激活句用主题 `text`（不强制灰）、激活句 700+主题强调色、当前词用 `theme.colors.ai`。

## 遗留存储键归属

逻辑键经 foundation KV 适配器加 `kissmobile:` 命名空间；`LEGACY_STORAGE_KEYS` 是唯一归属声明，供 app-shell / player 与清理计划对照：

| 逻辑键 | 归属 | 复用/迁移策略 | 形状 | 说明 |
|---|---|---|---|---|
| `playerQualityPref` | settings | `migrate-to-settings` | `PlayerQualityPref` 字符串 | 老 `kissmobile:playerQualityPref`；`createKvSettingsRepository.load()` 在 `kissmobile:settings` 缺少有效 `playerQualityPref` 时读取并写入内存中的 settings 结果；旧键保留不删，便于回滚 |
| `search-history` | app-shell | `reuse-same-key` | `string[]` | 添加订阅搜索历史；新壳直接读写同名 `kissmobile:search-history`，无需迁移 |
| `diag:self-check` | app-shell | `reuse-same-key` | 诊断记录 | 自检存储往返键；新壳复用同名 `kissmobile:diag:self-check`，无需迁移 |

迁移规则：settings 已有有效 `playerQualityPref` 时始终以 settings 为准；旧键值非法时忽略并回退 `auto`；读取失败只记 `logger.warn` 并回退默认值；旧键不删除。

## 不变式

1. **数据格式兼容**：字段名、枚举取值、默认值、`designVersion` 语义与老版本严格一致；`DESIGN_VERSION = 2` 只写版本号，不覆盖用户显式选择。由 `test/unit/settings-normalize.test.ts` 的 oracle 断言执法。
2. **normalize 永不抛错**：任意输入（缺字段、脏类型、未知键、原型污染）都会被修复或丢弃，返回完整 `Settings`；仅保留 6 个对象型顶层键（`autoFreeOrder`、`autoPaidOrder`、`customSubtitleTemplates`、`openaiProfiles`、`subtitle`、`webdav`）。
3. **迁移链幂等**：`resolveSettings` = migrate → normalize → stabilize；重复执行结果稳定，且不修改传入对象。
4. **注册表完整性**：`Settings` 的每个键必须且只能注册一次，带 `kind` / `section` / `sync` / `reset` / `searchable` / `labelKey`；`labelKey` 必须在三语字典可解析。分组按 UI 语义（`voice` 朗读、`appearance` 外观、`playback` 播放等），搜索与重置边界由注册表驱动。由 `test/architecture/settings-registry.test.ts` 与 `test/unit/settings-registry-grouping.test.ts` 执法。
5. **同步白名单**：WebDAV 只同步 `sourceLang`、`targetLang`、`learningLang` 三个键（`sync: true`），其余字段不离开本机（含 `playerQualityPref`）；`pickSyncedSettings` 只产出这三个键。
6. **重置边界**：`webdav`（含凭据）、`designVersion`、`wordAiDetailConfirmed`、`paidFallbackConfirmed` 不参与恢复默认；`playerQualityPref` 可重置为 `auto`；`resetSettingsToDefaults` 保留用户凭据与确认状态。
7. **密钥不出设置导出**：`redactSettingsForExport` 置空 `webdav.password`；日志与同步 payload 同样不含密码。由 `test/architecture/secrets-outside-secure-store.test.ts` 执法。
8. **页面状态三态**：`SettingsPageState` 显式建模 `loading` / `error(error: AppError)` / `data`；`createSettingsPageController` 的 `patch` / `reset` 在未加载时返回 `err(AppError)`，保存失败进入 `error` 态，不吞错。
9. **注册表驱动 UI**：设置页搜索、分组、标签全部来自 `SETTINGS_REGISTRY` 与 i18n 键，UI 不得维护平行设置清单；新增设置项必须同步注册并补测试。

## 与同步模块的契约

- `pickSyncedSettings(settings)` → `{ sourceLang, targetLang, learningLang }` 供 `sync` 打包；
- `syncedSettingKeys()` 与 `SETTINGS_SYNCED_KEYS` 一致，供合并器校验；
- 字段级时间戳（stamps）由 `sync` 模块维护，本模块不持久化 stamps。

## 遗留说明

- 设置导入导出的解析与字段级合并由 `sync` 与 `app-shell` 负责，并已有对应 jest 测试覆盖。
- 老 `src/core/playerQuality.ts` 的 `QualityPref` 值域与默认值已由 `settings.playerQualityPref` 承接；播放器侧画质档位展示/选档逻辑归 player 模块，本模块只负责偏好字段、归一化与旧键迁移读取。
- 测试：`test/unit/settings-legacy-keys.test.ts`（`playerQualityPref` 值域/默认值/分组/同步/重置/旧键迁移与键归属）、`test/unit/settings-registry-grouping.test.ts`（分组语义归位）。
