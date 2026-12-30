# i18n 与质量门禁

- 适用：改用户可见文案、core 文案 / 翻译表、lint 配置、架构边界、Jest 配置、CI 门禁时读取。
- 现状基线：三语 catalog key/占位符校验、core CJK 门禁、架构 import 边界与覆盖率 ratchet 已落地（2026-12-30）。

## 1. 三语体系

App 支持 `zh-CN`、`zh-TW`、`en-US`，存在三处需要区分的 i18n 机制：

| 机制 | 位置 | 用途 | 约定 |
|---|---|---|---|
| core key dict | `src/core/i18n.ts`（`t(lang, key)`，导出 `KEY_DICTS` 供一致性测试） | core 纯逻辑向 UI 提供文案 key（学习计划、缓存分类、WebDAV 厂商文案等） | 新 core 文案必须走 key，三语同步补齐 |
| foundation catalog | `src/core/foundation/i18n.ts`（`TranslationKey` / `CORE_MESSAGES`） | settings 标签等基础文案 | 扩 key 必须三语同步 |
| 旧原文模型 | `src/core/i18n-source-en.ts` / `i18n-source-tw.ts` + `tr/trIn` | 历史迁移期兼容 | **新代码不再使用 `tr/trIn('中文原文')`** |

规则：

- core 业务文件不得出现 CJK 字符串字面量；中文集中到 key catalog 或纯数据 catalog。
- 三语 key 集合、占位符 `{var}` 与空值由 `test/unit/i18n-source-consistency.test.ts` 校验。
- 品牌名、产品名、URL、语言码、正则关键词不进翻译表。
- 缺 key 走安全回退并上报诊断，不用缺键回退兜住新增 UI 文案。

### 精确豁免文件

`eslint.config.mjs` 对以下**纯数据 / 模板文件**做文件级 `no-restricted-syntax: off`，仅限这些路径，不得加目录级宽豁免：

- `src/core/dictionary/data/core-entries.ts`：ECDICT 生成离线词条（生成产物，禁止手改）
- `src/core/library/recommendations.data.ts`：语言识别与分类匹配词料
- `src/core/learning/wordDetail.prompts.ts`：AI 词详解提示词模板
- `src/core/sync/webdav-providers.data.ts`：WebDAV 厂商预设中不可翻译的品牌名 / URL 数据

## 2. 门禁一览

| 门禁 | 命令 / 位置 | 内容 |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | 全仓类型检查 |
| 测试 | `npm test`（jest） | 全部单测；重型任务可用 `npx jest --maxWorkers=2` |
| Lint + 格式 | `npm run lint` | eslint（含 CJK 规则）+ prettier |
| 架构 | `npm run check:arch` | core + `test/architecture`；含 import-boundaries、配置一致性、秘密存储、单 WebView |
| 覆盖率 | `npm run test:coverage` | `scripts/quality/check-coverage.mjs` + `config/quality/coverage-baseline.json`（ratchet 只升不降） |

- CI：`.github/workflows/quality.yml` 在 `dev` / `dev-b` / `dev-c` / `main` 的 push 与 PR 触发，包含 lint、arch、test/coverage。
- 架构测试：`test/architecture/import-boundaries.test.ts` 约束 core 模块依赖方向，并校验所有 core 顶层模块已登记边界；新增模块必须同步更新测试登记（已含 `dictionary`、`speaking`）。
- 配置一致性：`test/architecture/quality-config.test.ts` 保证覆盖率 baseline、jest coverage glob 与 CI workflow 同步。
- 门禁只加严不放宽：禁止删规则、降 error 级别、注释失败用例、改阈值绕过。

## 3. 新增模块 / 文案检查清单

1. 新领域目录加入 `import-boundaries.test.ts` 的 `MODULE_BOUNDARIES` / `COVERED_MODULES`。
2. 三语文案加入对应 catalog（core 走 `DICTS`，settings 走 `CORE_MESSAGES`）。
3. 若确需纯数据文件豁免，走精确文件路径 + 原因注释，不新建目录级 ignore。
4. 跑 `npm run lint`、`npm run check:arch`；改 css/tsx 字号时遵守 `docs/development.md` 与 `docs/design/style-system.md`（涉及字幕公式/字号改造按独立任务方案与 `player.md`/设计文档执行）。