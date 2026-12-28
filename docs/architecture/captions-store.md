# captions-store — 模块架构（边界与不变式）

> 模块 id：`captions-store`｜目录：`src/core/captions/`
> 依赖：`foundation`（`AppError`、`KeyValueStore`、`Clock`）、`youtube-data`（仅 `RawCue` 类型与 `isRecord` 守卫）
> 对外契约：`SubtitleStore`（窗口读）、`SubtitleStoreHandle`（扩展的流式能力）、`Cue`

## 1. 边界

| 层 | 文件 | 职责 | 禁止 |
|---|---|---|---|
| 契约 | `types.ts` | `Cue`、`CueWindow`、`CueSearchMatch`、`SubtitleStore`（§6.1：`open(videoId, cues)` / `windowAt(timeSec)` / `close()`）、`SubtitleStoreHandle`、文件抽象 `SubtitleFileSystem` / `SubtitleFileHandle` | 平台 import、全局状态 |
| 文件抽象 | `fileSystem.ts` | UTF-8 编解码（不依赖 `TextEncoder`，兼容 Hermes）；`MemorySubtitleFileSystem` 随机读写实现（测试与降级） | 在 L0 直接 import expo-file-system |
| 索引 | `cueIndex.ts` | `findCueIndexAt`（0.12s 容差二分）、`computeActiveCueIndex`、`lowerBoundStart` / `upperBoundStart` | 扫描整表 |
| 窗口 | `window.ts` | 常量 `MAX_WINDOW_CUES=128`、`±60s`、`64 段在当前行之前`；`computeWindowBounds` 纯函数 | 窗口超上限 |
| 搜索 | `search.ts` | 原文 + 译文不区分大小写匹配、片段摘要、limit 60 | 全表装入内存 |
| 导出 | `export.ts` | SRT/VTT 时间格式、三种导出模式、文件名清洗、可导出计数（纯函数） | 修改 cue 时间 |
| 存储 | `store.ts` | `SubtitleDiskStore`：NDJSON 落盘 + 仅时间戳/偏移索引常驻内存；窗口读、范围读、流式迭代、流式搜索/导出；`reopen` 流式重建索引 | 把正文/词时间常驻内存 |
| 缓存 | `cache.ts` | `SubtitleCache`：正文在文件系统、元数据（trackKey/fileKey/createdAt/count）在 KV；TTL 30 天；过期/缺文件自动清元数据 | 把整份 cue JSON 写进 KV |

平台磁盘适配器（expo-file-system / RN 文件 API）通过实现 `SubtitleFileSystem` 注入，属 app-shell/平台层；模块内不 import 平台库。

## 2. 对外接口对齐点（§6.1）

```ts
interface SubtitleStore {
  open(videoId: string, cues: RawCue[]): Promise<void>; // 落盘 + 建索引
  windowAt(timeSec: number): Promise<Cue[]>;            // ≤128 段、±60s
  close(): Promise<void>;
}
```

- `SubtitleDiskStore implements SubtitleStoreHandle`（`SubtitleStoreHandle extends SubtitleStore`），`createSubtitleStore(options)` 为工厂。
- `Cue = RawCue & { translation?, speechStart?, speechEnd? }`；`RawCue` 来自 `youtube-data`（含可选 `tokens`/`timingPrecision`）。
- 额外能力：`readWindow`（带索引范围）、`readRange(startIndex, count)`、`iterate()`（AsyncIterable 流式）、`search(query, limit)`、`exportSubtitles(format, mode)`、`reopen(videoId, fileKey)`。
- 平台注入点：`SubtitleFileSystem`（`create/open/delete/exists`），默认 `MemorySubtitleFileSystem`。

## 3. 不变式

1. **窗口硬上限**：`windowAt`/`readWindow` 返回 ≤128 段，覆盖 `[time-60s, time+60s]`；密集字幕按当前句居中截断（64 段在当前句之前），当前句永远包含在窗口内。
2. **磁盘驻留**：内存索引条目只含 `{start, end, offset, length}`（字节偏移）；正文、词时间、译文在文件里按需 `readRange`。整个文件的 cue 正文从不在内存中同时存在。
3. **单句柄**：`open`/`reopen` 后保持一个常开 `SubtitleFileHandle`，`close` 关闭并清空索引；关闭后所有读操作返回空。
4. **流式读取**：`iterate`/`search`/`exportSubtitles` 以固定块（默认 16 KiB，可注入）读取，跨 UTF-8 字符边界的字节被保留到下一块，不会产生乱码或错位偏移。
5. **索引正确性**：`open` 前按 `start` 升序、`end` 次之排序并过滤非法项；`reopen` 从文件流式重建相同索引且不解析正文到内存（仅校验行结构取 start/end）。
6. **健壮解析**：损坏/截断的 NDJSON 行被跳过；可选字段类型不符时忽略该字段而不是炸整条。
7. **TTL 缓存**：`SubtitleCache` 的正文落文件、元数据落 KV；超过 30 天、元数据损坏或文件丢失时 `load` 返回 `null` 并清理残留元数据；`save` 忽略空 cue 列表或空 `trackKey`。
8. **导出与搜索的一致性**：流式导出的输出与纯函数 `toSrt`/`toVtt` 字节级一致；搜索匹配原文与译文、不区分大小写，默认上限 60。
9. **错误模型**：非法输入（空 `videoId`）抛 `AppError(kind: 'parse', code: 'invalid_video_id')`；清理失败记录到 `lastCleanupFailure()`，不静默吞错。
10. **零 `any`、零 `console.log`、零新增依赖**；CJK 字面量只出现在测试数据与导出内容，不进入 UI 层。

## 4. 遗留测试迁移

- `test-cue-index.mjs` → `cueIndex.test.ts`（全部 7 条断言）。
- `test-f-batch1.mjs` F-06 搜索断言 → `search.test.ts`。
- `test-f-export-full.mjs` 导出计数断言 → `export.test.ts`。
- 新增 `window.test.ts`、`store.test.ts`、`cache.test.ts`、`fileSystem.test.ts`。

## 5. 测试与覆盖率

- 测试：`src/core/captions/__tests__/*.test.ts`（7 套件，61 用例）。
- 模块覆盖率：语句 95%+、行 97%+、分支 87%+（阈值 ≥80%）。
