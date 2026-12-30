# Kissly 文档地图（分层阅读）

> 目的：让主 Agent / 子 Agent 只读完成任务所需的最小文档集合，避免一次灌入全部 Markdown。
> **规则：默认读 L0 + 当前任务命中的 L1/L2；禁止整目录读取 `docs/architecture/`、`docs/design/` 或历史审计目录。**

## 层级

| 层 | 文档 | 何时读 | 大小定位 |
|---|---|---|---|
| L0 | [`../AGENTS.md`](../AGENTS.md) | 每个会话自动加载；必读 | 短，硬规则 + 路由 |
| L1 | [`handoff.md`](handoff.md) | **新会话首次**了解当前状态与待办；只读一次 | 一页交接 |
| L1 | [`multi-agent-workflow.md`](multi-agent-workflow.md) | 用户确认开启多智能体开发后，总控与**每个子 Agent** 开工必读 | 多 Agent 协同流程权威说明：角色、波次、派单、门禁与报告纪律 |
| L1 | [`development.md`](development.md) | 开始写码 / 提交 / 验证前 | 通用开发规范 |
| L1 | [`local-debug.md`](local-debug.md) | 真机、Metro 热更新、adb、CDP、构建 | 操作手册 |
| L2 | [`architecture/README.md`](architecture/README.md) | 需要查领域架构细节时先看索引，再只开对应文件 | 领域深度说明 |
| L2 | [`architecture/i18n-and-gates.md`](architecture/i18n-and-gates.md) | 改 i18n / 文案 / lint / 架构门禁 | 门禁与三语体系 |
| L2 | [`architecture/network-errors.md`](architecture/network-errors.md) | 改联网入口、错误态、重试 | 网络错误契约 |
| L3 | [`design/style-system.md`](design/style-system.md)、[`design/trancy-design-spec.md`](design/trancy-design-spec.md) | 只做视觉 / 动效 / 设计对齐时 | 设计深参考，非开发必读 |

## 任务 → 文档路由（速查）

| 任务类型 | 先读 | 需要时再加 | 明确不要读 |
|---|---|---|---|
| 多 Agent 协同 / 总控 / 派单 / 并行开发 | `multi-agent-workflow.md`（总控与每个子 Agent 必读） | 子任务按自身领域路由加读 1 份 | 无关领域文档 |
| 通用 Bug / 功能开发 | `development.md` | 命中领域的 `architecture/*.md` | 无关领域文档 |
| 精听 / 跟读 / 口语评分 / ASR / 录音 | `architecture/speaking.md` | 涉及播放器 UI/播放链路才读 `architecture/player.md` | **`architecture/learning.md`** |
| 生词本 / 单词卡 / 闪卡 / SRS / 学习计划 / 学习统计 | `architecture/learning.md` | 查词加 `architecture/dictionary.md` | `architecture/speaking.md` |
| 查词 / 词典 / 释义 / 音标 | `architecture/dictionary.md` | 查词接入看 `learning.md` wordLookup 段 | `translation.md`（除非做在线翻译 / AI 详解） |
| 播放器 / 字幕 / 全屏 / 手势 / 逐句稿 | `architecture/player.md` | 字幕抓取/缓存看 `captions-store.md`；翻译看 `translation.md` | `learning.md`、`sync.md` |
| YouTube 元数据 / 频道 / 视频解析 | `architecture/youtube-data.md` | 首页 feed 看 `library.md` | 播放器 UI |
| 翻译 / AI 断句 / 引擎路由 | `architecture/translation.md` | 网络错误看 `network-errors.md` | `speaking.md` |
| 首页 / 播客 / 订阅 / 收藏 / 历史 / 壳导航 | `architecture/library.md` | UI/路由看 `app-shell.md` | `player.md`（除非改播放器） |
| WebDAV 同步 / 设置同步 / 导入导出 | `architecture/sync.md` | 存储键看 `settings.md` | `player.md`、`speaking.md` |
| 设置 / 媒体 / 存储 | `architecture/settings.md` | 同步看 `sync.md` | `player.md` |
| i18n / 文案 / CJK / lint / 架构门禁 | `architecture/i18n-and-gates.md` | `development.md` | 业务领域文档 |
| 网络错误 / 重试 / 三态文案 | `architecture/network-errors.md` | 对应页面域文档 | 其他领域文档 |
| 性能测量 / 预算 | `architecture/performance.md` | 相关域文档 | 无关领域 |
| UI 风格 / 主题 / 动效 / 组件布局 | `design/style-system.md` | `design/trancy-design-spec.md`、`architecture/app-shell.md` | `sync.md`、`speaking.md` 等 |
| 真机 / 热更新 / 构建 / CDP | `local-debug.md` | 无需再读 architecture | 其他文档 |

## 文档维护规则

- 多 Agent 协同流程只保留一份 `docs/multi-agent-workflow.md`，旧协议/看板/审计报告不再保留在仓库跟踪文档中。
- 稳定架构变化写进 `docs/architecture/<domain>.md`（或新领域文档），并在 `docs/architecture/README.md` 登记；临时过程记录放 `.artifacts/`，不入库。
- 用户约束、分支/设备硬规则只以 `AGENTS.md` 为准；`docs/development.md` 不重复长文，只保留开发流程。
- 文档更新必须说明适用模块与读取时机，避免写成巨无霸让后续 Agent 全量阅读。