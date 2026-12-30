# performance —— 性能预算与测量方案

- 状态：预算与脚本骨架已就绪（2026-12-27）。数值为「先真机测量后冻结」的初始建议值。
- 测量方法：真机（adb + 日志埋点 + `dumpsys gfxinfo` / `dumpsys meminfo`），每项预算对应一个可重复的采集脚本（`scripts/quality/perf-*.sh`，本文件 §3），原始 CSV 落 `.artifacts/perf/<timestamp>-<tag>/`，结果回填本文件并冻结数值。
- 真机执行状态：**尚未完成正式真机实测**（脚本已在云主机完成语法 / `--help` / 假 adb 自测，未连接真机）。

## 1. 预算表

| # | 指标 | 小米15 Pro（目标机） | 红米K50（下限机） | 采集方式 | 脚本 | 证据文件 | 状态 |
|---|---|---|---|---|---|---|---|
| P1 | 冷启动 → 首帧 / feed 可交互 | ≤ 2.0s | ≤ 3.5s | `am force-stop` → 清 logcat → `am start -W`（TotalTime/WaitTime）→ 轮询 logcat 就绪标记（`Displayed com.kissly.app` / `[KisslyPerf] cold-start-ready` / `[KisslyPerf] feed-interactive`）的墙钟耗时；5 次取中位 | `scripts/quality/perf-cold-start.sh` | `results.csv`（`marker_ms`、`am_total_time_ms`）+ `start-run*.txt` | 未测量（`cold-start-ready` / `feed-interactive` 埋点尚未接入，主判据用 `am start -W` + `Displayed`） |
| P2 | 播放页进入 → 首行字幕（含网络） | ≤ 2.5s | ≤ 4.0s | 深链 `kissly://watch?v=<id>` 启动 → `am start -W` + logcat 标记 `[KisslyPerf] player-first-frame` / `[KisslyPerf] player-first-subtitle`；3 次取中位 | `scripts/quality/perf-player-enter.sh` | `results.csv`（`first_subtitle_ms`）+ `start-run*.txt` | 未测量（player 埋点已接入） |
| P3 | feed 滚动帧率 | 中位 FPS ≥ 55 | 中位 FPS ≥ 50 | `dumpsys gfxinfo <pkg> reset` → 自动上滑（或 `--manual` 人工滚动）→ `dumpsys gfxinfo <pkg>` + `framestats`，解析总帧数、卡顿帧、p50/p90/p95/p99 与帧间隔中位 FPS；3 轮取中位 | `scripts/quality/perf-feed-fps.sh` + `perf-gfxinfo.mjs` | `results.csv`（`median_fps`、`janky_pct`）+ `gfxinfo-run*.txt` | 未测量 |
| P4 | 翻译窗口批请求 p95 | ≤ 800ms | ≤ 1200ms | 应用内埋点：翻译会话每批请求完成时输出 `[KisslyPerf] translation-window-batch {"ms":…,"provider":…,"count":…}`；`adb logcat -d -v time \| grep KisslyPerf` 采集后用 `perf-summary.mjs` 取 p95 | 标记契约见 §2；汇总 `scripts/quality/perf-summary.mjs` | `logcat` + 汇总 CSV | 未测量（`translation-window-batch` 埋点尚未接入） |
| P5 | 字幕内存窗口 | 硬上限 128 段（两端一致） | 同左 | 单元/架构测试执法（`captions-store` 窗口测试）+ 真机 `[KisslyPerf] subtitle-window-open {"count":…}` 标记抽查；`dumpsys meminfo` 辅助 | `npm test`（captions-store 套件）+ logcat 标记 | 测试报告 + logcat | 逻辑已由 captions-store 测试覆盖；真机抽查待做（`subtitle-window-open` 埋点尚未接入） |
| P6 | 播放 30min 稳态内存增长 | ≤ 30MB | ≤ 50MB（WebView 基线实测后修正） | 播放 ≥1 小时长视频，每 60s 采样 `dumpsys meminfo <pkg>` 的 TOTAL PSS/RSS；增长 = 末次 PSS − 首次 PSS（MB） | `scripts/quality/perf-memory.sh` | `results.csv` + `meminfo-*.txt` | 未测量 |

补充观察项（不单独设预算，随 P1–P6 一并记录）：

- 播放页「更多设置」弹层开关 10 次内存（播放器清单 J7，P0 遗留观察项）：用 `perf-memory.sh` 的采样方式或 `dumpsys meminfo` 前后对比，记录增长数值，不设硬门。
- 长时播放 30 分钟无崩溃 / 无未捕获异常刷屏（播放器清单 J6）：`adb logcat -d -v time` 归档 + 崩溃标记扫描（同 `scripts/dev/smoke.sh` 的 `CRASH_PATTERN`）。

## 2. React Native Performance marks 契约

真机测量需要应用内埋点。约定统一前缀 `[KisslyPerf]`，开发构建（`__DEV__`）下经 `console.warn` 输出（ESLint `no-console` 允许 `warn`/`error`；release 构建不输出，零遥测、零日志噪音）：

```
[KisslyPerf] <mark> <json>
```

| mark | 触发点 | json 字段 | 用途 |
|---|---|---|---|
| `cold-start-ready` | 根布局完成首帧挂载（`RootProviders` 首屏可渲染） | `{"ms": <自 JS 启动到就绪的毫秒>}` | P1 辅助（主判据仍为 `am start -W` + `Displayed`） |
| `feed-interactive` | feed 首屏数据就绪且列表可滚动 | `{"ms": <自 JS 启动到可交互的毫秒>}` | P1 主判据（release 用 `am start -W` + 人工/录屏计时） |
| `player-first-frame` | 播放页 WebView 首帧可见 | `{"ms": <自进入播放页到首帧的毫秒>}` | P2 辅助 |
| `player-first-subtitle` | 播放页首行字幕渲染完成 | `{"ms": <自进入播放页到首行字幕的毫秒>}` | P2 主判据 |
| `translation-window-batch` | 翻译会话每批请求完成 | `{"ms": <批请求耗时>, "provider": "<id>", "count": <段数>}` | P4（p95） |
| `subtitle-window-open` | `SubtitleStore.windowAt()` 返回窗口 | `{"count": <段数>}` | P5 真机抽查（断言 ≤128） |

采集命令：

```bash
adb -s <serial> logcat -d -v time | grep -E "KisslyPerf|Displayed com.kissly.app"
```

> 应用内埋点现状：player 已输出 `player-first-frame` / `player-first-subtitle`；`cold-start-ready`、`feed-interactive`、`translation-window-batch`、`subtitle-window-open` 尚未在源码接入，测量前需补齐或使用脚本主判据。

## 3. 采集脚本（`scripts/quality/`）

| 脚本 | 用途 | 关键参数 | 产物 |
|---|---|---|---|
| `perf-common.sh` | 公共函数：adb 定位、设备解析（`.kissly-local.md` 绑定 → 唯一在线 → 型号唯一匹配，始终 `adb -s`）、logcat 等待、`am start -W` 解析、预算查表 | 被其余脚本 source | — |
| `perf-cold-start.sh` | P1 冷启动 → 首帧 / feed 可交互 | `--device <serial\|xiaomi\|redmi>`、`--runs 5`、`--timeout-ms 15000`、`--marker-regex` | `results.csv`、`start-run*.txt` |
| `perf-feed-fps.sh` | P3 feed 滚动帧率（gfxinfo） | `--device`、`--runs 3`、`--swipes 5`、`--manual`、`--wait-sec` | `results.csv`、`gfxinfo-run*.txt` |
| `perf-player-enter.sh` | P2 播放页进入 → 首帧 / 首行字幕 | `--device`、`--video-id <id>`、`--runs 3`、`--warm`、`--frame-regex`、`--subtitle-regex` | `results.csv`、`start-run*.txt` |
| `perf-memory.sh` | P6 30min 稳态内存增长 | `--device`、`--duration-min 30`、`--interval-sec 60` | `results.csv`、`meminfo-*.txt` |
| `perf-gfxinfo.mjs` | 解析 `dumpsys gfxinfo` 摘要 + `framestats` 为一行 CSV | `<gfxinfo.txt>`、`--header` | CSV 行 |
| `perf-summary.mjs` | 汇总 CSV 某列：n / median / p95 / min / max + 预算判定 | `--column`、`--budget`、`--mode max\|min`、`--strict` | 终端输出 |

示例（在 knny 执行）：

```bash
# 冷启动（小米15 Pro / 红米K50 各跑一次）
bash scripts/quality/perf-cold-start.sh --device xiaomi --runs 5 --tag cold-xiaomi
bash scripts/quality/perf-cold-start.sh --device redmi  --runs 5 --tag cold-redmi

# feed 滚动帧率（先进入 feed 页；--manual 时人工滚动 10s）
bash scripts/quality/perf-feed-fps.sh --device xiaomi --runs 3 --tag fps-xiaomi
bash scripts/quality/perf-feed-fps.sh --device redmi  --runs 3 --manual --wait-sec 10 --tag fps-redmi

# 播放页进入时延（先登录并确认测试视频可播）
bash scripts/quality/perf-player-enter.sh --device xiaomi --video-id <videoId> --runs 3 --tag enter-xiaomi

# 30min 稳态内存（采样期间保持播放）
bash scripts/quality/perf-memory.sh --device redmi --duration-min 30 --interval-sec 60 --tag mem-redmi
```

## 4. 测量协议（预算冻结前必读）

1. **构建类型**：预算冻结测量使用 **release 构建**（`npx expo run:android --variant release` 或 CI 产出的 `app-release.apk`）；debug 构建受 Metro 打包 / 开发检查影响，只做相对对比，不用于冻结数值。
2. **设备状态**：同一 Wi-Fi、亮度 50%、关闭省电模式、清理后台应用、固定竖屏；两台真机分别测量并记录原始数据与复现命令。
3. **样本量**：P1 冷启动 5 次、P2 播放页进入 3 次、P3 滚动 3 轮（每轮 5 次上滑或人工 10s）、P6 采样 30 分钟（每 60s 一次）；取中位数与 p95 记录。
4. **测试素材**：P2 使用固定测试视频（带英文字幕、可正常播放、非广告时段）；P6 使用 ≥1 小时长视频；P3 使用 ≥20 条订阅的 feed。
5. **结果归档**：原始 CSV 与 logcat 落 `.artifacts/perf/<timestamp>-<tag>/`（不入库）；汇总数值回填本文件 §1 的「状态」列并改为「已测量（日期，构建类型，commit）」。
6. **冻结规则**：预算数值在真机基线后冻结；冻结后修改需用户或总控/架构岗裁决并记录日期。未达标视为阻塞项，记录在案并定位根因，不以放宽预算掩盖。
7. **同类问题 3 次无效果 → 停手**，整理现象 / 日志 / 截图交真人实测（AGENTS.md 规则）。

## 5. 已知性能不变式（来自规格 §4.4）

- 快慢分离：播放逐帧/逐词状态走独立小 store 或 ref，不进页面级状态树；
- 字幕窗口化：磁盘驻留 + 内存窗口硬上限（默认 128 段 / ±60s）；
- 列表分页渲染，首页池上限沿用 `HOME_POOL_LIMIT = 2000`；
- 派生数据 `useMemo` 化 + 选择器订阅，禁止整 store 订阅；
- 动效只在 draw / transform 层做，播放中禁止无限循环动画。

## 6. 与质量门的关系

- 每 PR 的 DoD 见 [`../development.md`](../development.md)（typecheck / lint / jest + 覆盖率 / 边界文档 / 复杂度预算 / 零 any / 零 console.log / 零空 catch）。
- 性能预算属于后续验收门：完成本文件 P1–P6 实测并冻结数值；需要第二台设备时先向用户确认（当前仅保留 1 条热更新通道，红米K50 暂不开启热更新）。
