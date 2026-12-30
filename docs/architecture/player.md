# Player 模块架构

> 状态：已实现并合入 `dev`（2026-12-26 起）
> 决策人：用户（不换原生播放器、不新增用户可见功能、零新依赖；现行裁决归用户/总控/架构岗）
> 实施：2026-12-26 首版落地

## 1. 边界与目录

`src/player/**` 是播放器模块的唯一实现，`app/player.tsx` 只是路由薄挂载（`useLocalSearchParams` → `<PlayerScreen routeParams onBack />`）。模块不依赖旧 `src/ui/**`、`src/app/**` 与 `src/core/playerWebScript.ts`。

```
src/player/
├── index.ts                 门面：PlayerScreen / PlayerRouteParams
├── PlayerScreen.tsx         装配：controller 生命周期、AppState、窗口尺寸、全屏布局
├── i18n/                    播放器本地字典（zh-CN / zh-TW / en-US，三语 key 对齐）
├── bridge/                  与 YouTube 页 WebView 的协议层（纯 TS，无 React Native 依赖）
│   ├── types.ts             协议 v1 类型（BridgeEvent / BridgeCommand / BridgeInit）
│   ├── constants.ts         超时、恢复窗口、UA、允许域名、注入 CSS
│   ├── navigation.ts        URL 分类（youtube / google-signin / external / block）与 watch URL
│   ├── protocol.ts          手写守卫：事件解码、命令编码（零依赖，D3）
│   ├── webview.tsx          全模块唯一 `react-native-webview` import 点
│   └── script/              注入脚本（guard/dom/player/seek/gestures/captions/quality/audio/commands/loop/index）
├── state/                   纯状态机 + 控制器（无 React Native / Expo 依赖）
│   ├── types.ts             PlayerState / PlayerEvent / UserAction / Effect / TimerId
│   ├── reducer*.ts          bridge / user / system 三组纯 reducer，返回 [nextState, Effect[]]
│   ├── controller.ts        持有 state、定时器、字幕协调器、历史持久化；执行 Effect
│   ├── effects.ts           Effect → 平台/桥/字幕/历史副作用
│   ├── captions.ts          字幕加载、SubtitleStore 窗口、翻译会话协调
│   ├── clock.ts             播放时钟 / 缓冲 / 卡拉 OK 外推
│   ├── history.ts           续播落盘节流（5s + 0.5s 位移；暂停/结束/离开强制）
│   ├── quality.ts           画质偏好（settings 门面优先 + 老 KV 键兜底）、可用档位、自动档位范围、稳定去抖
│   ├── audio.ts             音轨选择（吸收旧 core/youtube/audioTrackSelection.ts：原声优先、英语口音、区域匹配）
│   ├── segmentation.ts      断句：cue 窗口 → 句子分段（smart / whole / ai）
│   ├── karaoke.ts           逐词高亮：分词、真实词时间校验、比例估算、75ms 提前量、词间保持
│   ├── precision.ts         精听范围（pre 0.15s / post 0.30s）与揭示状态
│   ├── gestures.ts          手势纯决策（长按 2×、双击 ±10s、移动取消）
│   ├── fullscreen.ts        全屏布局纯函数
│   ├── sleep.ts             睡眠定时纯函数
│   ├── scroll.ts            逐句稿布局/翻页纯函数
│   ├── settings.ts          设置存储（KV 键 `settings`，兼容 `kissmobile:` 命名空间）
│   ├── selectors.ts         派生选择器（控制栏、错误、字幕徽标、画质标签等）
│   ├── vocabulary.ts        生词高亮集合
│   └── platform.ts          PlayerPlatform / BridgeSender 接口（由 platform/ 实现）
├── platform/                平台适配层（Expo / AsyncStorage / SecureStore / expo-audio 等）
│   └── legacy.ts            旧 `kissmobile.app` 持久化读取（settings / learning 首次导入）
└── ui/                      React Native 组件与设计 token（见 §7）
    ├── theme.ts             主题工厂：明暗双主题 × 8 色 accent + onVideo 层 + 语义 token
    ├── themeContext.tsx     PlayerThemeProvider / PlayerThemeScope / usePlayerStyles
    └── NoticeToast.tsx      根级通知 Toast（从 primitives 拆出以守住 600 行）
```

依赖方向：`ui → state → bridge`、`ui → i18n`；`state` 不 import `ui`，`bridge`/`state` 不 import `react`、`react-native`、`expo*`（架构测试强制）。`platform/` 是唯一接触 Expo 原生模块的目录，由 `PlayerScreen` 注入 `controller`。

## 2. 数据流

```
WebView(YouTube watch) ──postMessage(JSON)──▶ controller.handleBridgeMessage
   ▲                                              │ decodeBridgeEvent（协议守卫）
   │ injectJavaScript(encodeCommand)              ▼
   └──────────── executeEffect ◀── playerReducer(state, event) ──▶ [nextState, Effect[]]
                                                   │
   UI（useSyncExternalStore）◀── controller.subscribe / clockStore / bufferStore
                                                   │
   captionCoordinator ──▶ SubtitleStore（≤128 段窗口）──▶ TranslationSession
```

- 高频值（`timeSec`、`buffered`、卡拉 OK 时间）不进 `PlayerState`，分别走 `clockStore`、`bufferStore` 与 `useKaraokeClock`，避免每 tick 触发整棵组件树重渲染。
- `PlayerState` 只保存离散状态；`PlayerEvent` 分为 `bridge`、`user`、`system`（定时器、AppState、窗口、字幕、翻译、设置、通知）。
- 所有副作用以声明式 `Effect` 返回，由 `controller` 执行；reducer 可在 Node 中完整测试。

## 3. 关键不变式（每条均有测试）

| 编号 | 不变式 | 测试位置 |
|---|---|---|
| I1 | **广告时钟隔离**：`adPlaying=true` 时不推进播放时钟/缓冲/字幕窗口/历史；ad 开始清 seek 与预览；ad 结束首个 tick 以 `timeSec` 重新校准；桥内 `seek/pauseAt/rate/quality` 先查 `isAdShowing()`。 | `state/__tests__/reducer.test.ts`（ad tick）、`controller.test.ts`（ad tick 重置 buffer）、`bridge/__tests__/script.test.ts` |
| I2 | **续播落盘**：每 5s 且位移 ≥0.5s 写一次；暂停/结束/离开立即写；`time<1s` 且未达过播放不建档；`duration` 变化 >20% 跳帧；`resumeTarget` 规则由 `core/learning` 提供；`ready` 后按 `startAt` 补 seek。 | `state/__tests__/pure.test.ts`（history）、`controller.test.ts`（history/leave）、`reducer.test.ts`（ready 补 seek） |
| I3 | **播放意图归 App**：桥内 `wantPlay/userPaused` + 暂停守卫；RN `toggle` 以 `<video>` 真实状态为准；`AppState` 变化只镜像状态与 keep-awake，不暂停。 | `bridge/__tests__/script.test.ts`、`reducer-system.test.ts`（appStateChanged） |
| I4 | **暂停边界在桥内**：逐句循环与精听由桥 16ms 轮询到 `endSec` 后暂停并上报 `cue-ended`；RN 负责下发 `pauseAt` 并在重注入/恢复后补发；范围用 `precisionRangeForCue`（pre 0.15s / post 0.30s）。 | `bridge/__tests__/script.test.ts`（loop/seek）、`reducer.test.ts`（cue-ended）、`pure.test.ts`（precision） |
| I5 | **字幕窗口永不整稿进内存**：player 只消费 `SubtitleStore.readWindow` 的 ≤128 段窗口与 `activeCueIndex`；搜索/导出/翻译经 captions-store / translation 门面；`state` 不持有全量 `Cue[]`（仅协调器持有 translation progress 的 `translationCues` 引用用于 overlay）。 | `state/__tests__/captions.test.ts`、`__tests__/architecture.test.ts`（PlayerState 字段） |
| I6 | **单 WebView**：全 App 仅 `src/player/bridge/webview.tsx` import `react-native-webview`；`VideoStage` 卸载时 `setBridge(null)`；`controller.dispose/leave` 清空全部定时器与监听。 | `test/architecture/single-webview.test.ts`、`src/player/__tests__/architecture.test.ts`、`controller.test.ts` |
| I7 | **错误三态**：加载/字幕/翻译/音频轨均可从 state 推导 loading / error(+retry) / data；`problem` 先 `probeNetwork` 再定性（offline/blocked/slow/unavailable）；桥内错误以 `kind:'error'` 到达并记日志。 | `reducer.test.ts`（problem/blocked）、`reducer-system.test.ts`（networkProbe/captions）、`controller.test.ts`（webview error） |
| I8 | **精度模式**：精听卡由 `precision.cueIndex` 决定，独立字号 `listeningFontSize`；揭示时机由 `listeningOriginalMode` / `listeningTranslationMode` 决定；`autoNext` 控制自动下一句；循环次数/间隔来自 `repeatCount/repeatInterval`；退出必须 `pauseAt(-1)`。 | `reducer-user.test.ts`（precision）、`pure.test.ts`（precision helpers）、`ui.test.tsx`（PrecisionCard） |
| I9 | **睡眠定时**：5/10/15/30/end-of-video；到点 pause + 提示；`end-of-video` 在 `ended` tick 触发；切视频/离开清空。 | `pure.test.ts`（sleep）、`reducer.test.ts`（ended + sleep）、`reducer-system.test.ts`（sleepTick）、`controller.test.ts` |
| I10 | **后台/前台与翻译调度**：`session.setPlaybackState({ playing, foreground: appActive, ad: adPlaying, seeking })` 与 `session.setAnchor(time)` 是 player 与 translation 的契约；暂停不中断已开始批次、后台不发新请求、广告/拖动暂停队列。 | `controller.test.ts`（translation progress / setPlaybackState）、`captions.test.ts`（setAnchor/setPlaybackState） |
| I11 | **断句只是视图分组**：cue 索引仍是高亮、逐词高亮、精听、循环、收藏的真相；`segmentCues(window, sentenceMode)` 在 ≤128 段窗口内按语义/停顿/时长/字数合并，`sentenceMode` 取 `smart`（默认）/ `whole` / `ai`（当前同 smart，为未来 AI 标点预留）。 | `state/__tests__/segmentation.test.ts`、`ui.test.tsx`（smart 合并 / whole 每 cue 一行） |
| I12 | **逐词高亮**：优先使用字幕真实 `tokens`（文本与时间范围必须与 cue 一致），否则按字母数 +1 权重在 cue 语音窗口内比例估算；`activeWordIndex` 带 75ms 提前量，词间保持上一词避免闪烁；无词时间时整句高亮。 | `state/__tests__/segmentation.test.ts`（karaoke timing） |
| I13 | **快慢分离**：高频时钟（`clockStore`/`bufferStore`/`useKaraokeClock`）只被进度条、活跃句、overlay 订阅；非活跃句为纯文本、不订阅时钟；`PlayerState` 不持有全稿 `Cue[]`；动效只用 opacity/transform/boxShadow。 | `__tests__/architecture.test.ts`、`ui.test.tsx` |
| I14 | **旧数据桥接与音轨/画质**：首次运行从旧 `kissmobile.app` 导入 settings 与 learning 集合（标记 `legacyImported` 幂等）；主题/主题色跟随旧 store 的 app 级设置；音轨按学习语言/口音自动选择；画质偏好优先读 settings 门面字段，缺失时兜底老 KV 键 `playerQualityPref`。 | `state/__tests__/pure.test.ts`（settings store / audio / quality）、`platform/legacy.ts` |

补充架构不变式（`src/player/__tests__/architecture.test.ts` 强制）：

- `src/player/**` 仅 `bridge/webview.tsx` 引用 WebView 模块；`app/player.tsx` 不含 WebView。
- `bridge/**`、`state/**` 不 import `react` / `react-native` / `expo*` / `@expo/*`。
- `ui/**` 不引用旧 `src/ui/**`。
- 非测试源码零 `any`、零 `console.log`、零空 catch；单文件 ≤600 行。
- 桥脚本不含 `eval(` 与 `innerHTML =`；包含 `https:`、`youtube`、`ad-showing`、`isAdShowing`、`alive=false`、`alive = true`。
- `PlayerState` 不含 `timeSec` / `buffered` / `karaoke`。
- 三语 i18n key 完全对齐；CJK lint 规则覆盖 `src/player/**`。
- 覆盖率门：`player-bridge` ≥85%、`player-state` ≥80%（`config/quality/coverage-baseline.json`）。

## 4. 状态转换表

### 4.1 生命周期（`lifecycle`）

| 当前 | 事件 | 下一状态 | Effects |
|---|---|---|---|
| `loading` | `bridge ready` | `ready(paused=!playing)` | `SendCommand(qualitySettings)`, `SendCommand(gestures,false)`, `ArmSeekIfNeeded`, `RequestAudioTracks(320ms)`, `ArmTimer(readyReseek,1500ms)`（有 `startAt` 时） |
| `loading` | `timer loadTimeout`（6000ms） | `error(kind=probe)` | `ProbeNetwork` |
| `loading` | `tick ready=false` | `loading` | `SetAnchor` |
| `ready` | `tick ready=false` | `buffering` | `SetAnchor` |
| `ready` | `tick buffering=true` | `buffering` | `SetAnchor` |
| `ready` | `tick ended=true` | `ended` | `SetAnchor`, `RecordHistory(force)` |
| `ready` | `tick adPlaying=true` | `ad` | `CancelDrag`, `ResetBuffer`, `ClearPreview`, `ClearTimer(seekSettle)`, `SetPlaybackState(ad=true)` |
| `ad` | `tick adPlaying=false` | 由 tick 推导 | `Recalibrate(timeSec)`, `SetPlaybackState(ad=false)` |
| 任意 | `bridge problem(unavailable-text)` | `error(kind=unavailable)` | `SendCommand(pauseAt,-1)`, `SetPlaybackState(playing=false)`, 退出全屏 |
| 任意 | `bridge problem(其他)` | `error(kind=probe)` | 同上 + `ProbeNetwork` |
| `error(probe)` | `networkProbe(kind)` | `error(kind=offline/blocked/unavailable)` | — |
| 任意 | `bridge blocked` | `blocked` | `ClearTimer(loadTimeout)` |
| `error/blocked` | `user retry` | `loading` | `SendCommand(pauseAt,-1)`, `ArmTimer(loadTimeout)`, `Reload`, `LoadCaptions`（有字幕问题时） |
| `error/blocked` | `tick` | 保持 | 不覆盖错误态 |

### 4.2 播放与拖动（`playing` / `seek`）

| 当前 | 事件 | 下一状态 | Effects |
|---|---|---|---|
| 任意 | `user play` | `playing=true, ready(paused=false)` | `SendCommand(play)`, `SetPlaybackState`, `ArmTimer(controlsHide,3000ms)`（无弹层/精听时） |
| 任意 | `user pause` | `playing=false, ready(paused=true), controlsVisible=true` | `SendCommand(pause)`, `ClearTimer(controlsHide)`, `FlushHistory` |
| 任意 | `user toggle` | 不变 | `SendCommand(toggle)` |
| 任意 | `user seekPreview(t)` | `seek=previewing, pendingSeekTarget=t` | `ClearTimer(controlsHide)` |
| 任意 | `user seekCommit(t)` | `seek=committing, pendingSeekTarget=t` | `SendCommand(seek,t)`, `ArmTimer(seekSettle,900ms)`, `SetPlaybackState(seeking=true)` |
| `committing` | `tick |timeSec-t| ≤ 1` | `seek=idle, pendingSeekTarget=null` | `ClearPreview`, `ClearTimer(seekSettle)` |
| `committing` | `timer seekSettle` | `seek=idle` | `ClearPreview` |
| 任意 | `bridge gesture-seek(t)` | `seek=committing, pendingSeekTarget=t` | `ArmTimer(seekSettle)` |
| 任意 | `bridge seek-stalled(t)` | `seek=recovering, reloadTarget=floor(t), reloadNonce+1` | `ReloadAt(t, paused)`；同一目标 15s 内最多 2 次，超限仅记 warn |
| `previewing/committing` | `user seekCancel` | `seek=idle` | `ClearPreview` |

### 4.3 全屏（`fullscreen`）

| 当前 | 事件 | 下一状态 | Effects |
|---|---|---|---|
| `portrait` | `user toggleFullscreen` | `entering, orientationLocked=landscape, systemBarsHidden=true` | `SystemBars(hidden)`, `OrientationLock(landscape)`, `ArmTimer(enterFallback,900ms)` |
| `entering` | `windowResized(w>h)` 或 `orientationLockSettled(ok,landscape)` | `landscape` | `ClearTimer(enterFallback)` |
| `entering` | `user toggleFullscreen` / `orientationLockSettled(!ok)` / `timer enterFallback`（仍竖屏） | `portrait` | `OrientationLock(portrait)`, `SystemBars(visible)` |
| `landscape` | `user toggleFullscreen` | `exiting, orientationLocked=portrait` | `OrientationLock(portrait)`, `ArmTimer(exitFallback,700ms)` |
| `exiting` | `windowResized(w<h)` / `orientationLockSettled(ok,portrait)` / `timer exitFallback` | `portrait` | `ClearTimer(exitFallback)`, `SystemBars(visible)` |
| 非 `portrait` | `bridge problem` | `exiting` | `OrientationLock(portrait)`, `ArmTimer(exitFallback)` |

### 4.4 字幕与翻译（`captions`）

| 当前 | 事件 | 下一状态 | Effects |
|---|---|---|---|
| `idle` | `captions loadStart(source)` | `loading(source)` | — |
| `loading` | `captions ready(trackKey,origin,cueCount,hasWordTiming)` | `ready(...)`, `captionReady` 记录，`captionWindowVersion+1` | `StartTranslation` |
| `ready` | `captions translating(pending)` / `translationProgress(pending>0)` | `translating(pending)` | — |
| `translating` | `translationProgress(pending=0)` | `ready(captionReady)` | — |
| 任意 | `captions error(reason)` | `error(reason,canRetry=true)`；`offline/blocked/slow` 同时写 `captionIssue` | — |
| 任意 | `translationError` | `partial(reason)` | `Log(warn)` |
| 任意 | `translationFallback` | 不变 | `Notify(fallbackNotice)` |
| 任意 | `captions activeCue(i)` | `activeCueIndex=i`（相同则不变） | — |
| 任意 | `captions window(cueCount,hasWordTiming)` | 更新计数，`captionWindowVersion+1` | — |

### 4.5 精听 / 循环 / 睡眠 / 弹层

| 当前 | 事件 | 下一状态 | Effects |
|---|---|---|---|
| `precision=null` | `user precisionEnter(cueIndex,range)` | `precision={cueIndex,pass:1,totalPasses,blind:true,revealed,translationVisible,elapsedMs:0,range}` | `SendCommand(play)`, `SendCommand(seek,range.start+0.01)`, `SendCommand(pauseAt,range.end)`, `ArmTimer(precisionTick,1000ms)` |
| `precision` | `bridge cue-ended` 且 `pass<total` | `pass+1` | `ArmTimer(precisionRepeat,repeatInterval*1000)` 或立即重播（间隔 0） |
| `precision` | `bridge cue-ended` 且 `pass=total` 且 `autoNext` 且有下一句 | 切到下一句 `pass=1` | `SendCommand(seek/play/pauseAt)` |
| `precision` | `user precisionReveal` | `revealed=true`（`tap` 模式同时显示译文） | — |
| `precision` | `user precisionToggleTranslation` | 切换 `translationVisible` | — |
| `precision` | `user precisionExit` | `precision=null` | `SendCommand(pauseAt,-1)`, `ClearTimer(precisionTick/precisionRepeat)` |
| `loopSentence=false` | `user toggleLoopSentence(range)` | `true` | `SendCommand(pauseAt,range.end)` |
| `loopSentence=true` | `bridge cue-ended` 且有 `cueRange` | 保持播放 | `SendCommand(seek/play/pauseAt)` |
| `sleep=null` | `user startSleep(preset)` | `sleepTimer={preset,deadlineAt}` | `ArmTimer(sleepTick,500ms)`（定时）或 `ClearTimer`（播完），`Notify` |
| `sleep` | `timer sleepTick` 到点 | `sleep=null, playing=false, ready(paused=true)` | `SendCommand(pause)`, `ClearSleep`, `Notify(sleepExpired)` |
| `sleep=end-of-video` | `tick ended=true` | `sleep=null, ended` | `SendCommand(pause)`, `ClearSleep`, `Notify(sleepEnded)` |
| 任意 | `user openSheet(sheet)` | 关闭其他弹层并打开目标；`main/more` → `sheets.main=true, more='main'` | `ClearTimer(controlsHide)`；`quality` 额外 `SendCommand(qualities)` |
| 任意 | `user openMorePanel(panel)` | `sheets={main:true, more:panel}` | — |
| 任意 | `user closeSheet(sheet?)` | 关闭指定或全部 | — |

### 4.6 画质 / 音频轨 / 设置

| 当前 | 事件 | 下一状态 | Effects |
|---|---|---|---|
| 任意 | `bridge qualities(available)` | `quality.available` 归一化去重（忽略空列表） | — |
| 任意 | `user setQuality(pref)` | `manualPref = pref==='auto'?null:pref, switching=true`，关闭画质弹层 | `SendCommand(quality,pref)` |
| 任意 | `user setQualityGlobal(pref)` | `globalPref=pref, manualPref=null, switching=true` | `SaveQualityPref(pref)`, `SendCommand(qualitySettings,pref)` |
| 任意 | `tick qualitySwitching=true` | `actual=incoming, switching=true` | — |
| 任意 | `tick` 稳定画质变化 | 保持 `pendingStable`，满 1200ms 后提交 `actual` | — |
| 任意 | `bridge audio-tracks(tracks)` 空 | `audioTracksAttempts+1` | 前 3 次 `ArmTimer(audioTracks,800ms)` |
| 任意 | `bridge audio-tracks(tracks)` 非空 | 记录列表与 `currentId`；若首选轨不同则切换 | `SendCommand(audioTrack,id)` |
| 任意 | `timer audioTracks` | 不变 | `SendCommand(audioTracks)` |
| 任意 | `user patchSettings(patch)` | 合并设置；模式变化时同步 `showTranslation`；`precision.totalPasses` 跟随 `repeatCount` | `PatchSettings`, `SendCommand(gestures,false)`, `KeepAwake` |
| 任意 | `settingsChanged(settings)` | 同上（外部设置存储变更） | `SendCommand(gestures,false)`, `KeepAwake` |

## 5. 决策记录

| 编号 | 决策 | 决策人 / 日期 | 说明 |
|---|---|---|---|
| D1 | 手势唯一真相在 RN 手势层；桥内手势段保留代码但默认关闭（`gesturesEnabled=false`） | 重构期 / 2026-12-26 | 避免双击一次跳 20s；`BridgeInit.gesturesEnabled` 恒为 false |
| D2 | 续播落盘 5s + 0.5s 位移，暂停/结束/离开强制写 | 重构期 / 2026-12-26 | 对齐参考应用，替代老代码 15s 周期 |
| D3 | 协议守卫手写零依赖 | 重构期 / 2026-12-26 | `bridge/protocol.ts` 不引入 zod 等依赖 |
| D4 | 画质偏好沿用老 KV 键 `playerQualityPref` | 重构期 / 2026-12-26 | 兼容老数据；设置仍走 `kissmobile:settings` |
| D5 | 播放器自带 `platform/` 适配层与本地 i18n 字典 | 2026-12-26 实施 | 不改 foundation 字典与其他模块；KV 键与命名空间兼容 |
| D6 | `PlayerState` 不保存高频值（`timeSec`/`buffered`/`karaoke`） | 2026-12-26 实施 | 走 `clockStore`/`bufferStore`/`useKaraokeClock`，减少重渲染 |
| D7 | `jest.config.js` 的 `testMatch` 由 `<rootDir>/...` 改为 `**/...` | 2026-12-26 实施 | 历史 worktree 路径含点目录，micromatch 默认不匹配点目录导致 0 测试；正常路径下等价 |
| D8 | 设计 token 在共享主题体系之上扩展语义层 | 重构期 / 2026-12-26 | 见 §7；不修改 `core/foundation/tokens.ts` 与 `src/themePalette.ts` |
| D9 | 断句采用启发式合并（参考 dual-sub-replay 的 `SubtitleMerger` 规则并优化） | 用户方向 / 2026-12-26 | MAX_GAP 1.2s、MAX_DURATION 6s、MAX_CHARS 96、clause 32 字 + 连词切分；映射到已有设置 `subtitle.sentenceMode`，不新增用户可见开关 |
| D10 | 逐词高亮无真实词时间时按比例估算 | 用户方向 / 2026-12-26 | 字母数 +1 权重、75ms 提前量、词间保持；真实 tokens 一致时优先 |
| D11 | 字幕滚动提供 `top`（置顶）/ `page`（翻页）两种策略 | 用户方向 / 2026-12-26 | 映射到已有 `subtitle.scrollMode`；默认 `page` 保持旧行为；仅活跃句订阅 karaoke 时钟 |
| D12 | 播放器主题走 app 自有 token 体系（明暗双主题 × 8 色 accent） | 用户方向 / 2026-12-26 | `createPlayerTheme(mode, accent)` 基于 `themePalette.getThemeColors`；视频层始终使用 `onVideo` 暗色玻璃；不复制参考项目配色 |
| D13 | 旧 `kissmobile.app` 数据首次导入 | 2026-12-26 实施 | settings 以旧 store 为底、KV 覆盖，主题/主题色跟随旧 store；learning 四集合 `importLegacy` 后写 `legacyImported` 标记 |
| D14 | 音轨选择吸收旧 `core/youtube/audioTrackSelection.ts` | 重构期 / 2026-12-26 | 落在 `state/audio.ts`，经 B0 协议（`audioTracks`/`audioTrack`）、B1 脚本、B5 reducer 自动切换与通知 |
| D15 | 画质偏好按 settings 门面读，注册表缺失时兜底老 KV 键 | 重构期 / 2026-12-26 | `loadQualityPref(kv, settings)` 先读 `playerQualityPref`/`qualityPref`，否则读 `kissmobile:playerQualityPref`；保存仍写老 KV 键（D4） |

## 6. 字幕断句、逐词高亮与滚动策略

- 字幕外观口径：字号差值、行高、字重、字体族、数值区间与内置预设统一以 `src/core/settings/subtitleAppearance.ts` 契约和 `src/core/subtitleTypography.ts` 的 `subtitleTextMetrics` 为准；设置页预览与真实三屏（overlay / 逐句稿 / 精听卡）同源，UI 侧不得复制第二份区间、映射或预设表。
- 渲染落地（Wave8 W8-03）：`backgroundOpacity` 只用于视频上 overlay 字幕的文字底块（≤0 不渲染空壳；逐句稿无底块）；`showOnVideo=false` 时 `OverlaySubtitle` 返回 null（逐句稿/精听仍可读）；`edgeStyle` 仅 `none`/`shadow`（阴影走 `scrimStrong` token，不描边、逐句稿无投影）；视频上字幕最多两行（tail 截断）；字号/重复遍数快捷档读契约常量；逐句稿非激活句用 `theme.colors.text`、激活句 700+强调色，karaoke 当前词色 `theme.colors.ai`。
- 隐藏视频（`settings.subtitle.hideVideo`）：webviewWrap 保持挂载仅 opacity 0 不塌陷，舞台中央提供「画面已隐藏 · 点按显示画面」可读屏 pill（`box-none` 不挡手势，点按即恢复，广告态同理）；开启时 push 提示通知，更多面板行带描述。
- 舞台宽度：竖屏 stage 不再用 `width:'100%'+marginHorizontal` 组合，改为父容器 padding 内缩并按实际宽度 16:9；全屏分支 `flex:1/width:100%/stretch` 铺满（双端横屏白条仍需真机复核）。字幕位置拖拽经 `positionAdjusting/onPositionChange` 透传到 overlay 并持久化。

### 6.1 断句（`state/segmentation.ts`）

- 输入：`SubtitleStore.readWindow` 的 ≤128 段窗口（`CueWindow`），不持有全稿 `Cue[]`。
- 规则（参考 dual-sub-replay 的 `SubtitleMerger` 并优化）：
  - 相邻 cue 间隔 > 1.2s 不合并；累计时长 ≥ 6s 不合并；累计字符 ≥ 96 不合并；前一句以句末标点（`.?!。？！…`）结束不合并。
  - 子句切分：累计 ≥ 32 字且下一 cue 以连词/从句引导词开头（`and/but/so/because/which/when/if/that/though/while` 及中文 `因为/所以/但是/而且/如果/当/虽然/不过/然后/并且`）时切分。
  - 合并文本按语言选择分隔符：CJK 之间无空格，拉丁词之间空格；译文同样合并。
- 与 cue 索引的关系：`SentenceSegment` 记录 `startIndex/endIndex/start/end/cues`；`segmentIndexForCue` 把 `activeCueIndex` 映射到段；高亮、逐词高亮、精听、循环、收藏仍以 cue 索引为真相；点击段用 `startIndex` 与 `start` 触发 `tapCue`。
- 设置开关：沿用 `settings.subtitle.sentenceMode`：`smart`（默认，启发式合并）、`whole`（每 cue 一行）、`ai`（当前同 smart，保留未来 AI 标点扩展点；不新增用户可见开关）。UI 在「更多设置 → 字幕滚动 → 断句模式」。
- 扩展口：`segmentCues(window, mode)` 是纯函数；未来 AI 断句只需在 `mode='ai'` 时用 AI 标点结果替换 `shouldMergeCue` 判定，不改 UI/状态。

### 6.2 逐词高亮（`state/karaoke.ts`）

- `tokenizeKaraoke(text)`：拉丁词整体、CJK 单字为词 token，其余为分隔 token，拼接后与原文逐字符一致。
- `cueKaraokeTokens(cue)`：若 `cue.tokens` 存在且时间有效、文本拼接与 cue 文本一致、时间落在 cue 范围内 → 使用真实词时间；否则 `estimateWordTimings(text, start, speechEnd ?? end)` 按字母/数字数 +1 权重比例分配，标点不占时长。
- `activeWordIndex(tokens, timeSec)`：`timeSec + 75ms` 提前量；词间保持上一词（不闪烁）；`karaokeStates` 输出 `past/current/future`；无词时间时整句 `current`。
- 渲染：`CueTokens` 当前词用 `theme.colors.primary`，已读词 opacity 0.72，生词下划线 `theme.colors.warning`；overlay 与逐句稿共用；仅活跃句订阅 `useKaraokeClock`（100ms 外推），非活跃句纯文本。

### 6.3 滚动策略（`TranscriptList`）

- `scrollMode='top'`：活跃句跟随到列表上部（`viewPosition: 0.12`），越过顶部 16dp alpha 遮罩区，保证活跃句首行完整清晰。
- `scrollMode='page'`（默认）：活跃句离开可视区才翻页（`viewPosition: 0.35`），减少滚动次数。
- 首尾安全留白：列表 `paddingTop: 32dp`、`paddingBottom: 72dp`；上下边缘只用 `MaskedView` + `LinearGradient` 做 alpha 遮罩（顶部 16dp / 底部 24dp），让列表内容淡出到透明并露出真实氛围底，禁止叠加 `theme.colors.background` 等不透明纯色遮罩（会在氛围渐变上形成黑带硬边）。
- 跟随/手动：只有用户触摸拖动才触发 `manualScroll`（`userTouchingRef`），程序滚动不关闭跟随；`pinnedCueIndex` 点击跳转后定位；`onScrollToIndexFailed` 先 `scrollToOffset` 估算再 120ms 间隔重试（最多 3 次），修复首次进入/窗口切换时活跃句未滚动。
- 性能：`FlatList` `initialNumToRender=16`、`maxToRenderPerBatch=16`、`windowSize=7`；`TranscriptRow` memo；非活跃行不订阅时钟。

### 6.4 性能设计（B7 验收依据）

- 快慢分离：`PlayerState` 只放离散状态；`timeSec`/`buffered`/`karaoke` 走外部 store；`ProgressRail` 只订阅 clock/buffer/seek；`ActiveSentenceText` 只订阅 karaoke 时钟；`VideoStage` 不因 tick 重渲染。
- 不整 state 订阅：`usePlayerSelector` 按 selector + 相等比较缓存；`useSyncExternalStore` 订阅 controller。
- 窗口读取：字幕只读 ≤128 段窗口；搜索/导出/翻译走 captions-store / translation 门面；不持有全稿 `Cue[]`。
- 动效：只用 opacity/transform/boxShadow；`MOTION` 全部 ≤320ms；无布局动画。
- 交互：进度条 `PanResponder` 仅本地 `dragTarget` state；拖动预览不触发 seek 命令直到 release；`FlatList` 虚拟化。
- B7 验收项（真机量化）：字幕滚动与进度条拖动期间 janky frames < 10%、p95 帧时间 ≤ 16ms、触摸到首帧 ≤ 50ms；内存 PSS 记录基线。结果见 §8.2。

## 7. 设计系统与主题适配

UI 全程遵循 4 个技能：`expo-native-ui`、`frontend-design`、`emil-design-eng`、`accessibility-engineering`。主题工厂 `createPlayerTheme(mode, accent)` 基于 `src/themePalette.ts` 的 `getThemeColors(mode, accent)`（青蓝主色、明暗双主题、8 色 accent：blue/violet/red/amber/teal/rose/olive/cocoa），不复制参考项目配色、不修改 `core/foundation/tokens.ts` 与 `themePalette.ts`。

- **主题下发**：`PlayerScreen` 从 `state.settings.theme` + `useColorScheme()` 解析 mode，从 `state.settings.themeAccent` 取 accent，`PlayerThemeProvider` 下发；组件用 `usePlayerStyles(createStyles)` 生成主题化 StyleSheet。
- **onVideo 层**：视频舞台、全屏 chrome、overlay 字幕、广告/错误徽标始终使用暗色玻璃 + 白字 + 亮色 accent（`createOnVideoTheme` / `PlayerThemeScope`），保证浅色主题下视频上控件仍清晰。
- **字幕颜色**：视频上固定亮色（`SUBTITLE_COLORS`），逐句稿/精听卡映射到主题 token（`subtitleColorInTranscript`），避免浅色主题白字不可见。

### 7.1 语义色（`PlayerColors`）

| Token | 来源 / 规则 | 用途 |
|---|---|---|
| `background` | `playerBg` | 页面底色 |
| `surface` | `playerSurface` | 弹层底 |
| `elevated` | `bgElevated` | 选中行、按压态、输入框底、步进按钮底 |
| `hairline` | `glassBorder` | 玻璃控件/弹层/卡片 1px 分隔与描边 |
| `glass` | `glassTint` | 全屏顶栏/底栏玻璃底（onVideo 层固定暗色） |
| `glassStrong` | 暗色 `rgba(12,11,17,0.90)` / 浅色 `rgba(255,255,255,0.92)` | 状态卡、精听卡、Toast、徽标 |
| `accentSoft` | `primarySoft` | 主色浅底（激活图标、跟随徽标、睡眠徽标、精听图标底） |
| `amberSoft` | `warningSoft` | 警告浅底（错误图标、字幕问题图标） |
| `dangerSoft` / `successSoft` | `dangerSoft` / `successSoft` | Toast 图标底 |
| `scrim` / `scrimStrong` | `scrim` / 暗色 `rgba(0,0,0,0.78)`、浅色 `rgba(0,0,0,0.62)` | 弹层遮罩、舞台遮罩、字幕阴影 |
| `controlBg` / `chipBg` | 暗色 `rgba(20,19,24,0.72/0.86)`、浅色 `rgba(255,255,255,0.78/0.90)` | 头部玻璃按钮、工具栏、Chip |
| `text` / `textSecondary` / `textMuted` | `text` / `textSecondary` / `textTertiary` | 文字层级 |
| `primary` / `primaryDeep` / `onPrimary` | accent 预设 | 主色、按压、主色前景 |
| `danger` / `success` / `warning` / `overlay` | 主题状态色 | 状态与遮罩 |
| `transparent` | `transparent` | 逐句稿左侧强调条占位 |

### 7.2 阴影（`theme.shadow`，RN `boxShadow` 字符串）

| Token | 暗色 | 浅色 | 用途 |
|---|---|---|---|
| `knob` | `0 1px 4px rgba(0,0,0,0.45)` | `0 1px 3px rgba(15,23,42,0.18)` | 进度条滑块、开关滑块 |
| `play` | `0 6px 18px primary@0.28` | `0 6px 18px primary@0.22` | 主播放按钮光晕 |
| `sheet` | `0 -12px 32px rgba(0,0,0,0.45)` | `0 -10px 28px rgba(15,23,42,0.14)` | 底部弹层 |
| `toast` | `0 8px 24px rgba(0,0,0,0.4)` | `0 8px 24px rgba(15,23,42,0.16)` | 通知 Toast |
| `card` | `0 8px 24px rgba(0,0,0,0.35)` | `0 8px 24px rgba(15,23,42,0.12)` | 状态卡、精听卡 |

### 7.3 动效（`MOTION`，全部 ≤320ms）

| Token | 值 | 用途 |
|---|---|---|
| `press` | 140ms | 按压反馈（`PRESS_FEEDBACK_MS`，配合 `scale 0.96` / `opacity 0.86`） |
| `fade` | 180ms | 轻量淡入淡出 |
| `sheet` | 280ms | 弹层进出（`Modal animationType="slide"`） |

### 7.4 字体层级（`TYPE`）

| Token | 规格 | 用途 |
|---|---|---|
| `title` | `FONT_SIZE.title` / 700 / letterSpacing -0.2 | 头部标题、错误标题 |
| `body` | `FONT_SIZE.callout` / 500 | 正文 |
| `label` | `FONT_SIZE.small` / 600 | 控件标签、精听标题 |
| `caption` | `FONT_SIZE.caption` / 500 | 时间、元信息、徽标 |
| `section` | `FONT_SIZE.caption` / 700 / letterSpacing 0.6 | 分组标题（全大写感） |

### 7.5 适配（双端 / 屏幕尺寸 / 字号缩放）

- **双端**：`Platform.select` 字体族；`KeyboardAvoidingView` iOS `padding` / Android `height`；`NavigationBar` 仅 Android 调用；`BackHandler` 仅 Android 生效；`StatusBar.setHidden` 双端；`Share`/`expo-sharing` 由平台层封装。
- **屏幕尺寸**：header / progress / transcript `maxWidth: 720` 居中；dock / sheet `maxWidth: 560`；窄屏（<360dp）dock 图标 36pt、播放键 48pt；全屏（compact）控制条单行排列（播放/上一句/下一句 + 8 个工具图标）。
- **字号缩放**：系统 fontScale 1.3 实测不破版；chrome 文本 `maxFontSizeMultiplier` 1.3–1.4，逐句稿 1.6，overlay 1.3；行高/最小高度用 `minHeight` 自适应。
- **四态与可访问性**：默认/按压（`scale 0.96` + `opacity 0.86` 或 `elevated` 底）/禁用（`opacity 0.38` + `accessibilityState.disabled`）/空错（`TranscriptList` loading/error/empty、`VideoStage` loading/error/ended/ad/buffering、`CaptionSearch` hint/loading/failed/no-match）；所有可点元素带 `accessibilityRole`/`accessibilityLabel`/`accessibilityState`；图标按钮 36–44pt + `hitSlop`；进度条 `accessibilityRole="adjustable"` + `accessibilityValue` + `accessibilityActions`（±5s）；步进器增减按钮使用不同标签；Sheet 键盘避让；Toast 根级 `bottom: insets.bottom + 24`。
- **禁止默认样式**：不使用系统默认按钮/输入框外观；输入框有聚焦描边（`primary` + `surface` 底）；搜索匹配行有按压反馈；广告/字幕问题徽标使用玻璃底 + 语义色图标。

### 7.6 旧布局 → 新布局重设计决策表

| 区域 | 旧版布局 | 新版布局 | 依据（设计技能 / 大厂对标） |
|---|---|---|---|
| 页面结构 | 头部 + 视频 + 精听卡叠在视频上 + 进度 + 控制 + 逐句稿 | 头部（玻璃按钮）→ 16:9 舞台 → 精听卡（舞台下方，不再被裁切）→ 进度条 → 播放控制 → 8 工具 dock → 逐句稿 | expo-native-ui 的清晰层级；YouTube 移动端「视频 → 进度 → 播放 → 工具 → 字幕」信息架构 |
| 头部 | 返回 + 标题/作者 + 收藏/分享/更多 | 保留信息，玻璃圆形按钮 44pt，标题/作者单行截断，平板 maxWidth 720 | accessibility-engineering 触达目标 ≥44pt；emil-design-eng 按压反馈 |
| 舞台状态 | 加载/错误/广告/缓冲/结束各自样式，错误时 WebView 错误页透出 | 统一状态卡（玻璃底 + 语义图标 + 重试），错误时隐藏 WebView；广告徽标全屏 top 56；广告时隐藏 overlay 字幕/手势层/全屏底栏，让跳过广告可点 | 四态设计；不遮挡广告跳过按钮 |
| 进度条 | 时间 + 轨道 + 滑块；广告时右侧显示 00:00 | 时间行（左：当前/广告，右：总时长/广告时留空）+ 睡眠倒计时 chip + 轨道 + 滑块；`accessibilityActions` ±5s；拖动仅本地预览，松手才 seek | emil-design-eng 拖动跟手；accessibility-engineering |
| 播放控制 | 上一句/播放/下一句 + 8 图标 dock | 竖屏：居中 transport（56pt 主按钮 + 光晕）+ 8 图标玻璃 dock；全屏：单行 compact 控制条（36/44pt） | 大厂播放器控制密度；窄屏 360dp 不溢出 |
| 逐句稿 | 每 cue 一行、整行高亮、滚动跟随 | 断句分段（smart/whole/ai）；活跃句白色/抬升卡片 + 左侧主色强调条 + 逐词高亮；非活跃句纯文本；`top`/`page` 滚动；点击跳转 + 手动滚动后「回到当前句」 | dual-sub-replay 断句/逐词高亮/滚动策略；性能快慢分离 |
| 精听卡 | 绝对定位覆盖舞台，底部被裁切 | 舞台下方普通流式卡片，完整显示；样式跟随主题/字幕颜色 | 修复真机裁切；信息层级 |
| 弹层 | 底部弹层，搜索输入被键盘遮挡 | 统一 Sheet（handle + 标题 + 关闭 + 安全区 + 滚动 + KeyboardAvoidingView + 平板 maxWidth 560）；更多设置二级面板 | expo-native-ui 原生感；accessibility-engineering 键盘避让 |
| 全屏/横屏 | 全屏 chrome 与字幕重叠；返回键直接退页 | 全屏顶栏/底栏玻璃 chrome 3s 自动隐藏；overlay 字幕按 controlsVisible 抬高 184dp；返回键先退全屏；广告时隐藏底栏/字幕 | 大厂横屏播放器；Android 返回键习惯 |
| 主题 | 固定暗色 | 明暗双主题 × 8 色 accent（跟随 app 设置）；视频层始终暗色玻璃 | 用户方向：自有 token 体系；不复制参考项目配色 |
| 适配 | 固定尺寸 | 平板 maxWidth、窄屏缩放、全屏 compact、字号缩放上限、双端平台分支 | 双端/多尺寸/字号缩放要求 |

## 8. 质量门与验证

### 8.1 质量门

| 门 | 命令 | 结果 |
|---|---|---|
| 类型 | `npx tsc --noEmit` | 0 错（strict） |
| Lint / 格式 | `npm run lint` | 0 违规 |
| 单测 | `npm test` | 84 passed + 1 skipped suites / 1006 passed + 11 skipped tests（player 13 suites / 301 tests） |
| 覆盖率 | `npx jest --coverage && node scripts/quality/check-coverage.mjs` | `player-bridge` 100%（门 85%）、`player-state` 95.94%（门 80%），全模块 PASS |
| 架构 | `test/architecture/*` + `src/player/__tests__/architecture.test.ts` | 全绿 |
| 依赖 | 零新增第三方依赖（`package.json`/`package-lock.json` 无新增） | 无变更 |

### 8.2 B7 真机性能量化（2026-12-26，红米 K50 / 小米15 Pro）

| 场景 | 设备 | 采样 | 结果 | 判定 |
|---|---|---|---|---|
| 进度条拖动（暂停，3 次往返 swipe） | 红米 K50 | `dumpsys gfxinfo` | 401 帧；janky 16（3.99%）；p50 9ms / p90 13ms / p95 14ms / p99 25ms；missed vsync 3 | 通过（<10%，p95 ≤16ms） |
| 逐句稿手动滚动（暂停，3 次 swipe） | 红米 K50 | `dumpsys gfxinfo` | 168 帧；janky 10（5.95%）；p50 8ms / p90 10ms / p95 11ms / p99 12ms；missed vsync 0 | 通过 |
| 触摸到首帧（点击播放键） | 红米 K50 | `dumpsys gfxinfo framestats` | 输入帧 2 帧；input→FrameCompleted p50 24.2ms；帧耗时 p50 19.2ms | 通过（≤50ms） |
| 进度条拖动触摸响应（swipe） | 红米 K50 | `framestats` | 输入帧 18 帧；input→FrameCompleted p50 8.4ms / p95 12.5ms；帧耗时 p50 8.3ms / p95 12.0ms | 通过 |
| 播放中（字幕跟随 + 逐词高亮） | 红米 K50 | `dumpsys gfxinfo` 20s | 557 帧（27.9fps）；p50 22ms / p90 38ms / p95 57ms；janky 98.9% | 视频本身 30fps 节奏（见下） |
| 播放中（隐藏逐句稿，仅视频） | 红米 K50 | `dumpsys gfxinfo` 20s | 544 帧（27.2fps）；p50 24ms / p90 30ms / p95 34ms；janky 100% | 基线一致：UI 未增加视频播放卡顿 |
| 播放中拖动进度条 | 红米 K50 | `dumpsys gfxinfo` | 402 帧；janky 80（19.9%）；p50 10ms / p90 18ms / p95 29ms / p99 42ms | 受视频 30fps 帧节奏影响；p50 10ms 跟手 |
| 播放中（字幕跟随） | 小米15 Pro | `SurfaceFlinger --latency` | 126 帧 / 4.43s = 28.2fps；帧间隔 p50 41.6ms（24fps 视频节奏） | 视频节奏正常 |
| 内存 | 红米 K50 | `dumpsys meminfo` | TOTAL PSS 716,754 KB（Native 389,620 KB / Graphics 83,304 KB / Java 27,588 KB） | 记录基线 |

说明：K50 的 `gfxinfo` 在播放时 janky 比例高是因为视频本身以 ~28–30fps 输出（p50 22–24ms），并非 UI 丢帧；隐藏逐句稿后数据相同，证明字幕滚动/逐词高亮没有额外拖慢播放。UI 交互（进度条拖动、逐句稿滚动）单独测量均满足 B7 门槛；小米15 Pro 的 `gfxinfo` 不统计帧（HyperOS 渲染管线），改用 `SurfaceFlinger --latency` 记录视频帧节奏。

### 8.3 真机验证结果与修复记录

证据目录：`.artifacts/player-device-20261226/`（如仍在，历史真机截图与原始输出）。

真机发现并已修复：

1. 全屏状态栏未隐藏 → `setSystemBarsHidden` 增加 `StatusBar.setHidden(hidden, 'fade')`。
2. 返回键直接退出播放页 → `BackHandler` 在全屏时先退全屏。
3. 错误态 WebView 错误页透出 → 错误时隐藏 WebView，仅显示状态卡。
4. 精听卡被舞台 `overflow: hidden` 裁切 → 移到舞台下方 `portraitBody`。
5. Toast 盖住舞台错误卡 → 移到根级，`bottom: insets.bottom + 24`。
6. 搜索输入被键盘遮挡 → `Sheet` 增加 `KeyboardAvoidingView`。
7. 倍速显示 `1.0xx` → `formatRate` 修正。
8. 断句/占位符文案错误 → 修正 `more.fontSizeValue`、`more.fontOriginal`、`repeatIntervalValue`、`exportPdfDesc` 等插值变量。
9. 程序滚动误关跟随 → 仅用户触摸拖动触发 `manualScroll`。
10. 广告时手势层拦截跳过广告 → 广告时手势层返回 null；全屏广告隐藏底栏与 overlay 字幕；广告徽标全屏 top 56；进度条广告时右侧留空。
11. 全屏字幕与底栏重叠 → overlay 字幕按 `controlsVisible` 抬高 184dp。
12. 首次进入/窗口切换活跃句未滚动 → `onScrollToIndexFailed` 估算偏移 + 重试。
13. 浅色主题下逐句稿白字不可见 → `subtitleColorInTranscript` 映射主题 token；视频层保持亮色。
14. 主题/主题色不跟随 app 设置 → 从旧 `kissmobile.app` 读取 settings 并合并，主题/主题色跟随 app 级设置。
15. 旧历史/收藏/生词未导入 → 首次运行 `importLegacy` 四集合并写 `legacyImported` 标记。

跳过/受限项（如实记录）：

- 全屏广告态未在真机复现（YouTube 广告投放非确定；竖屏广告态已截图验证，全屏广告隐藏底栏/字幕由单测覆盖）。
- 小米15 Pro 的 `gfxinfo` 不统计帧，B7 帧率用 `SurfaceFlinger --latency`；触摸延迟量化以 K50 为准。
- iOS 无真机，双端适配以平台分支与单测/类型检查验证（未做 iOS 真机截图）。
- 旧 debug APK 壳的历史环境记录不再作为现状；当前路由、壳与播放器连接方式以源码为准。
- 播放器通过 `platform/legacy.ts` 读取旧设置做兼容初始化，其余平台适配收敛在 `platform/` 层。
- `google2ApiKey` 在仓库中被 redacted，平台适配层未传时 `google2` 引擎会被跳过（由 translation 路由自动降级）。
- 桥内手势段保留代码但默认关闭（D1），仅 RN 手势层生效。
- `playerQualityPref` 已注册在 settings 中；播放器按 settings 字段优先、旧 KV 键兜底（D15）。
- 播放中 `gfxinfo` 的 janky 比例受视频 30fps 节奏影响，B7 判定以 UI 交互单独采样与 framestats 触摸延迟为准。

## Wave9 竖屏 Trancy 重排（2026-12-30）

- 竖屏顺序：顶栏（返回 + 收藏 + 更多，plain 风格；分享/倍速移入更多面板可达）→ `VideoStage` → 中间滚动区（`PrecisionCard` + `TranscriptList` flex:1）→ 固定底栏（`ProgressRail` 轨道在上/时间在下 + `BottomActions` 5 主控 + 4 工具）。
- 逐句稿 `TranscriptList` header 左侧当前句时间戳、右侧收藏；`following=false` 时右侧底部渲染圆形悬浮回顶按钮（`transcript-follow`）；译文默认 `textSecondary`；S8 非激活句仍用主题 `text` 口径。
- 全屏横屏 `FullscreenChrome` 保留 compact 布局；循环单句 a11y 标签改用 `actions.loopSentence`（三语）。
