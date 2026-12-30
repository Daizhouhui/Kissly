# speaking —— 跟读/口语打分本地核心（阶段 1）

- 状态：波次 5 · W5-C2（2026-12-30）落地阶段 1：纯本地评分核心 + 可插拔 ASR 适配层；波次 6 · W6-13 补强 ASR 适配层超时/取消/失败降级。
- 位置：`src/core/speaking/`
- 依赖：`foundation`（`Result`/`AppError`、`Clock`）；不依赖 `app` / `player` / `ui` / `settings`，不 import `react` / `react-native` / `expo-*`。
- 口径：纯本地免费开源方案；不接绑卡云服务；阶段 1 不做音素级 GOP、不做 AI Talk。

## 组件边界

| 文件 | 职责 | 对外契约 |
|---|---|---|
| `types.ts` | 数据形状 | `AsrAdapter` / `AsrTranscript` / `AsrWordTiming` / `AsrCancelSignal`、`AlignedWord` / `SpeakingScore` / `SpeakingDimensions` / `EvaluationInput` / `SentenceEvaluation` / `AggregatedSpeakingScore` / `SpeakingEngineDeps` |
| `normalize.ts` | 参考句与识别文本的统一归一化 | `normalizeText`、`normalizeTokens`；大小写、标点、 contraction、连字符、空白、全角字形归一；重复词保留交由对齐层判断 |
| `alignment.ts` | 词元级对齐与字符编辑距离 | `alignTokens`（Needleman–Wunsch：correct / substituted / missing / inserted）、`levenshtein`（CER） |
| `scoring.ts` | 维度计算与聚合前的单句评分 | `evaluateTranscript`：完整性 / 准确度 / 流利度 / WER / CER / 逐词标记；无时长证据时流利度退化为 `null`，不臆造分数 |
| `engine.ts` | 引擎门面与多次/多句聚合 | `evaluateSentence`（注入时钟盖时间戳）、`evaluateUtterances`（均值聚合，流利度/语速只在有证据的样本间平均）、`transcribeAndEvaluate`（适配器 → 评分） |
| `asrAdapter.ts` | ASR 测试替身与取消信号 | `createMemoryAsrAdapter`（队列逐条出结果）、`createFakeAsrAdapter`（ canned 结果/错误）、`createManualCancelSignal`；均为纯内存测试双端，不含原生/网络实现 |
| `index.ts` | 门面 | 统一导出上述类型与纯函数 |

## 评分维度口径（阶段 1）

- **完整性 completeness**：`(correct + substituted) / 参考词数`。漏说（missing）才扣；替换视为“说出来了但不准”。
- **准确度 accuracy**：`correct / 参考词数`。
- **流利度 fluency**：有时长/词时间证据时，按语速（理想 90–170 wpm 区间）与停顿（理想每 10 秒不超过 1 次停顿）加权（语速 0.6 / 停顿 0.4）；**无任何时长证据时返回 `null`**，综合分按 0.5 完整性 + 0.5 准确度重算权重，不把缺证据样本拖成 0 分。
- **WER**：`(S + D + I) / 参考词数`；**CER**：归一化后字符级编辑距离 / 参考字符数。两者允许超过 1。
- **综合分 overall**：有流利度证据时 0.35 完整性 + 0.35 准确度 + 0.30 流利度；无证据时 0.5 / 0.5。所有分数收敛到 0..1。

边界处理：空文本、纯标点、大小写、数字、缩写、连字符词、重复词、单边空序列都有稳定退化规则；参考句与识别文本走同一套归一化，避免伪 mismatch。

## ASR 适配层与后续双端接入路径

阶段 1 只定义接口，不打包模型、不下载、不联网：

```ts
interface AsrAdapter {
  readonly id: string;
  transcribe(audioUri: string, options: AsrOptions): Promise<Result<AsrTranscript>>;
}
```

- `AsrTranscript`：`transcript` + 逐词 `words: { text, start, end }`（秒），可选 `locale` / `engine`。
- 取消：`AsrCancelSignal` 是 AbortSignal 子集（`aborted` + `add/removeEventListener`）；适配器失败与拒绝的 Promise 统一收口为 `AppError`，取消保留 `cancelled` 错误类型。
- **后续候选**（均未在本批接入，选型需重新评估许可、模型体积与双端包体）：
  - **whisper.cpp**：本地推理，GGML 模型按端侧内存选 small/base/tiny；许可证 MIT（代码），模型权重遵循 OpenAI 开放许可；Android/iOS 通过原生模块或预编译库接入，需评估模型文件体积与首次下载/打包策略。
  - **Vosk**： Apache-2.0，轻量离线小模型可打包进应用；词级时间戳需适配其结果格式；多语言模型按语种分包。
  - **系统本地识别**：优先检查 Android SpeechRecognizer / iOS SFSpeechRecognizer 的离线能力与隐私口径；系统能力不可用时再回退到上述开源模型。
- 接线顺序：录音文件 URI → 所选 `AsrAdapter.transcribe` → `transcribeAndEvaluate` → 评分结果交 UI 展示；新适配器只需实现同一接口，评分核心与 UI 不感知底层引擎。

## 不变式

1. **L0 纯逻辑**：`src/core/speaking/**` 不 import 平台运行时；原生录音、模型加载、识别全部经接口注入。
2. **可测性**：评分核心是纯函数；时钟由 `SpeakingEngineDeps.clock` 注入；ASR 侧用内存替身驱动成功 / 失败 / 取消三类路径。
3. **分层方向**：只允许 speaking → foundation；不反向依赖任何业务模块。
4. **证据诚实**：没有时长证据就不输出流利度分数；未实现的能力（GOP、口音打分、数字朗读展开）不在本批结果里伪装成已支持。

## 延后项（阶段 2+）

- 音素级 GOP（发音好坏逐音素打分）作为可选增强，保留适配位。
- 数字/缩写的朗读形式展开、口音与节奏专项打分。
- 真实本地模型接入、模型下载/包体策略、录音链路与 UI 逐词高亮/反馈接线。
- 多句长文本的分句切分与跨句停顿建模。

## 波次 6 更新（W6-13）

- ASR 适配层补充超时与取消收口：识别请求需响应 `AsrCancelSignal`，超时/取消/失败分别映射为稳定 `AppError`，不悬挂 Promise。
- 识别失败或超时降级为可重试错误态，不伪造识别文本或分数；测试替身覆盖成功 / 超时 / 取消 / 失败路径。
- 本领域只做评分与适配接口；录音、模型加载、播放器联动仍通过注入端口，不把平台依赖带进 `src/core/speaking/`。
- 修改本模块时只读本文；只有涉及播放器精听入口 UI / 播放桥接才追加 `player.md`，不要误读 `learning.md`。
