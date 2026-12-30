# 架构文档索引

> 先看本页定位，再只读与当前任务相关的那 1~2 份文档；**不要把整个目录一次性读完**。
> 通用开发流程见 [`../development.md`](../development.md)，文档总路由见 [`../index.md`](../index.md)。

## 领域文档

| 文档 | 覆盖范围 | 典型触发词 | 不要误读的场景 |
|---|---|---|---|
| [`foundation.md`](foundation.md) | 基础层：Result / AppError、KV 存储、HTTP、主题基座、i18n 基础 | foundation、存储抽象、AppError | 业务页面细节 |
| [`settings.md`](settings.md) | 设置模型、默认值、归一化、旧存储键归属 | 设置项、settingsNormalize、旧键迁移 | UI 样式 |
| [`learning.md`](learning.md) | 生词本、多词本、五态掌握度、SRS、闪卡、学习计划、统计、收藏/历史仓库 | 生词、闪卡、SRS、学习计划、wordBooks、WordEntry | **精听 / 跟读 / 口语评分 / ASR** |
| [`speaking.md`](speaking.md) | 跟读口语评分：对齐、评分维度、ASR 适配层（阶段 1） | 精听、跟读、口语评分、ASR、录音评分 | **生词本 / 闪卡 / 学习计划**（不要读 `learning.md`） |
| [`dictionary.md`](dictionary.md) | 离线 ECDICT 词典、在线免费词典补全、卡片合并 | 查词、词典、释义、音标 | 生词仓库细节（看 `learning.md`） |
| [`youtube-data.md`](youtube-data.md) | YouTube 元数据、频道/视频解析、缓存 | 首页 feed、频道、视频元数据 | 播放器 UI |
| [`captions-store.md`](captions-store.md) | 字幕抓取后的存储、缓存与不变式 | 字幕缓存、导入、字幕文件 | 翻译引擎 |
| [`translation.md`](translation.md) | 翻译引擎、会话调度、AI 断句、取消/重试 | 翻译、AI 断句、引擎路由、缓存 | 口语评分 |
| [`library.md`](library.md) | 首页/播客订阅流、收藏/历史、缓存键与 feed policy | 首页、播客、订阅、收藏、历史 | 播放器细节 |
| [`sync.md`](sync.md) | WebDAV 同步、合并、冲突处理、设置/多词本同步 | WebDAV、同步、合并、导入导出 | 播放器、口语 |
| [`player.md`](player.md) | 播放器架构、状态转换、字幕/手势/精听接口、WebView bridge | 播放器、字幕显示、全屏、手势、逐句稿 | 学习/生词仓库（除非有交集） |
| [`app-shell.md`](app-shell.md) | 路由、壳页面、主题扩展、首启迁移、通用 UI | 路由、设置页壳、Tab、通用组件 | 纯 core 逻辑 |
| [`performance.md`](performance.md) | 性能预算、测量协议、性能 marks | 性能、启动、帧率、内存 | 普通功能开发 |
| [`i18n-and-gates.md`](i18n-and-gates.md) | 三语 key catalog、CJK 门禁、架构/质量门禁 | i18n、文案、CJK、lint、check:arch、覆盖率 | 业务逻辑 |
| [`network-errors.md`](network-errors.md) | 网络错误三态、展示契约、重试策略 | 联网入口、错误态、重试、离线 | 本地功能 |

## 推荐读取组合

- **精听 / 跟读 / 口语评分**：只读 `speaking.md`；只有改到播放器 UI / 播放链路才追加 `player.md`，不读 `learning.md`。
- **生词本 / 闪卡**：只读 `learning.md`；涉及查词再加 `dictionary.md`。
- **播放器字幕翻译**：`player.md` + `translation.md`；字幕文件/缓存再加 `captions-store.md`。
- **首页播客异常**：`library.md`；联网错误处理再加 `network-errors.md`。
- **改 i18n / 门禁**：只读 `i18n-and-gates.md`。

## 维护约定

- 新模块或稳定架构变化：新增/更新对应领域文档，并更新本索引。
- 多 Agent 协同流程见 [`../multi-agent-workflow.md`](../multi-agent-workflow.md)；过程性报告、审查记录、任务看板、验收卡统一放 `.artifacts/`（已 gitignore），不再放入 `docs/` 或 `handoffs/`。
- 文档只描述稳定事实与边界；临时状态放 `docs/handoff.md`。