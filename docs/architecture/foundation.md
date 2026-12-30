# foundation —— 边界与不变式

- 状态：波次 1（T1，2026-12-26）落地并冻结接口契约。
- 位置：`src/core/foundation/`
- 依赖：无（仅 `secure-store-adapter.ts` 允许 import `expo-secure-store`，作为平台适配入口）。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `result.ts` | 统一错误模型 | `Result<T, E = AppError>`、`AppError`（`network` / `parse` / `storage` / `auth` / `cancelled` / `unknown` + `cause` 链）、`ok` / `err` / `toAppError` / `tryCatch` |
| `log.ts` | 结构化日志 | `createLogger`（debug/info/warn/error、子 scope、敏感字段脱敏）、`createLogBuffer` 环形缓冲、`createSelfCheckReport` / `exportLogText` 自检导出 |
| `clock.ts` | 时钟与任务调度 | `Clock`、`systemClock`、`createManualClock`、`createScheduler`、`delay` |
| `kv.ts` | 键值存储 | `KeyValueStore` 接口、`createAsyncKeyValueStore`（AsyncStorage 适配，保留 `kissmobile:` 命名空间）、`createMemoryKeyValueStore`、`createStorageWriteFailureTracker` |
| `secrets.ts` | 密钥服务 | `SecretStore` 接口、`createSecretsService`（键前缀 `kissmobile.secret.`）、profile 名规范化 |
| `secure-store-adapter.ts` | 平台密钥适配 | `createSecureStoreAdapter()`，唯一允许 import `expo-secure-store` 的新代码 |
| `http.ts` | HTTP 客户端 | `HttpClient.request(url, init)`、`RequestOptions`（`timeoutMs`、`signal`、`retries`、`retryDelayMs`）、`createHttpClient`（依赖注入 fetch / clock / logger）、`readJsonResponse` |
| `tokens.ts` | 设计 token | `RADIUS`、`SPACING`、`FONT_SIZE`、`DURATION`、`EASING`、`Z_INDEX` 等纯常量 |
| `theme-base.ts` | 主题基座 | `ThemeMode`、`ThemeAccent`、`resolveThemeMode`、`createThemeBase`、`normalizeThemeAccent` |
| `i18n.ts` | i18n 运行时 | `TranslationKey` 类型化键、`createI18n`（`t` / `setLanguage` / `subscribe` / `scope`）、`CORE_MESSAGES`（zh-CN / zh-TW / en-US）、`interpolate` |

## 不变式

1. **L0 纯逻辑**：除 `secure-store-adapter.ts` 外，foundation 不 import `react` / `react-native` / `expo-*`。由 `test/architecture/import-boundaries.test.ts` 执法。
2. **依赖方向**：foundation 不依赖 settings 或任何业务模块；settings 只依赖 foundation。由同一架构测试执法。
3. **错误模型唯一**：所有抛出给上层的失败必须归入 `AppError` 六类之一；每个 catch 至少 `logger.warn` 或转成用户可见错误态，禁止空 catch（ESLint `no-empty`）。
4. **零 `console.log`**：日志只经 logger 环形缓冲；`no-console` 规则允许 `console.warn` / `console.error` 仅用于遗留脚本，CLI 工具在 `scripts/quality/` 显式豁免。
5. **密钥不落普通存储**：密钥只通过 `SecretStore` 访问，键前缀沿用 `kissmobile.secret.`；profile id 经安全字符规范化，确保 SecureStore 键合法；读失败降级为空串，写失败向上抛。由 `test/architecture/secrets-outside-secure-store.test.ts` 执法。
6. **存储键兼容**：`createAsyncKeyValueStore` 默认使用 `kissmobile:` 命名空间，保证老版本 AsyncStorage 数据直接可读；`KeyValueStore` 逻辑键不含命名空间。
7. **HTTP 可注入**：`createHttpClient` 接受 fetch / clock / logger / AbortController 工厂注入，测试不触网；超时映射为 `network`（`code=ETIMEDOUT`），调用方 `signal` 取消映射为 `cancelled`。
8. **i18n 类型化**：UI 层只能通过 `t()` 使用 `TranslationKey`，三语字典键集合必须一致；UI 层禁止硬编码 CJK 字面量（ESLint `no-restricted-syntax` 对 `app/**`、`src/ui/**`、`src/app/**` 执法）。
9. **日志脱敏**：`password`、`secret`、`apiKey`、`token`、`authorization` 等字段在进入环形缓冲前替换为 `[redacted]`。
10. **接口冻结**：`foundation` 导出签名即 §6.1 契约；后续改动需用户或总控/架构岗裁决并广播（2026-12-26，T1 决策；原 Captain 角色已废弃）。

## 自检与可观测性

`createSelfCheckReport(buffer)` 输出条目总数、按级别计数、最近一条 error 及完整文本，供“关于 / 自检”页导出；零遥测，不自动上报。

## 老接口对照

| 旧接口 | 新接口 |
|---|---|
| `src/core/storage.ts` `loadJson/saveJson` | `KeyValueStore` + `createAsyncKeyValueStore`（命名空间一致） |
| `src/core/secrets.ts` | `SecretStore` + `createSecretsService` + `createSecureStoreAdapter` |
| `src/core/http.ts` `httpText/httpJson` | `HttpClient` + `createHttpClient` + `readJsonResponse` |
| `src/core/i18n.ts` `tr/trIn` | `createI18n` + `t(key)`（类型化键，迁移由 UI 线程按模块扩展字典） |
| `src/theme.ts` / `src/tokens.ts` | `tokens.ts` / `theme-base.ts`（平台样式由 UI 层组合） |
