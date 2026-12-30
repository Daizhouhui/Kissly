# 词典与查词（dictionary）

- 适用范围：`src/core/dictionary/`、单词详情查词接入、离线/在线释义合并。
- 相关文档：查词 UI / 学习卡片接入看 [`learning.md`](learning.md)；联网错误语义看 [`network-errors.md`](network-errors.md)。

## 模块职责

`src/core/dictionary/` 是独立 core 领域（已在架构测试登记），不依赖 UI，也不直接依赖学习仓库。

| 文件 / 导出 | 作用 |
|---|---|
| `data/core-entries.ts` | 内置离线词典数据（ECDICT 派生），CJK 规则精确豁免文件，禁止手改 |
| `index.ts` 的 `CORE_DICTIONARY_ENTRIES` | 离线词条读取入口 |
| `normalizeDictionaryToken(token)` | 查词 token 归一化（大小写 / 标点 / 空白清理） |
| `lookupLocalEntry(token)` | 本地词典查询，返回基础词条或空 |
| `createFreeDictionaryProvider(...)` / `parseFreeDictionaryApi(...)` | 免费在线词典（Free Dictionary API）适配与解析 |
| `mergeDictionaryCard(...)` | 合并本地词条与在线补全，生成统一词典卡片 |

## 查词流程（概念）

1. 从字幕选中词调用 `normalizeDictionaryToken` 清洗。
2. 先查本地 `lookupLocalEntry`，有释义可立即出卡（离线可用）。
3. 需要音标 / 更多释义 / 例句时调用在线 provider 补全。
4. `mergeDictionaryCard` 把本地与在线结果合并；网络失败时保留本地结果与可重试状态，不阻塞已查到的内容。
5. AI 词详解属于学习侧扩展（`src/core/learning/wordDetail.prompts.ts`），提示词为纯数据文件。

## 约束

- 本地词典数据是生成产物，不手动改 `core-entries.ts`。
- 线上/免费词典请求必须走统一 HTTP 层与取消语义；错误态由调用方按网络错误规范展示。
- 新增词典字段先扩展统一卡片类型，再更新合并函数与单测；不要在 UI 层自行拼装不同来源字段。
- 词典解析纯函数保持无副作用，便于单测覆盖。