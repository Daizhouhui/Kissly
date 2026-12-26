# 播放页性能：未完成项与待测项（2026-12-26）

> 这份文档只保留**还没做好**和**还没验证**的内容。已经完成、已经达标的部分不再出现在这里，避免读的人把精力花在已经解决的事情上。
>
> 三份旧文档（`performance-jank-diagnosis.md`、`human-test-20261224-1931.md`、`human-test-20261225-0925.md`）已按用户要求删除，有效结论全部收进本文件。

---

## 0. 用户体感实测（2026-12-26，最重要的一条新数据）

问法：播放中分别做四件事，每件 30 秒，哪件最难受。

| 场景 | 用户回答 |
|---|---|
| 1. 什么都不碰，只看着画面 | 难受 |
| 2. 按住进度条慢慢拖 | **最难受** |
| 3. 上下滚动逐句稿 | **最难受** |
| 4. 打开「更多设置」并连续点几项 | 难受 |

**排序：2（拖进度条）≈ 3（滚逐句稿）> 4（设置连点）≈ 1（静止播放）**

### 这条数据推翻了什么

- 之前一直假设「静止播放（S0）是用户最痛的点」，所以把大量精力投在 WebView 合成上。**实际不是。**
- **S1 拖进度条的 gfxinfo 已经达标（38.73% → 9.87%，目标 <20%），但用户体感仍是最难受之一。** 这说明帧率类指标与体感脱钩——拖进度条的问题不在"掉了几帧"，更可能在**「拖动 → 松手 → seek → 画面重载」这条链路的响应延迟和画面跳变**，这类东西 `gfxinfo` 根本测不到。
- 滚逐句稿（场景 3）此前从未单独测过帧率，属于**完全未测量的区域**，而它和拖进度条并列最痛。

### 因此下一步的优先级要改

不要把 S0 静止播放当第一优先。先攻 **场景 2 和 3**。

---

## 1. 未完善：代码层可直接做（低风险）

### 1.0 本轮（2026-12-26 第二轮）已完成

| 项 | 结果 |
|---|---|
| **L12 登录探针重复注入** | 已删 `onLoadEnd` 里那次 `injectJavaScript(LOGIN_CHECK_SCRIPT)`（连带删掉只为它存在的 `webRef`），只保留 `injectedJavaScript` 一处。新增 `scripts/test-perf-hygiene.mjs` 守住 |
| **L3 翻译设置页输入被打断** | 根因找到：`app/settings/translation.tsx` 里有一个**无条件**的 1s `setInterval`，页面开着就每秒整页重渲染（`listProviderHealth` 八个引擎 + 全部行）。已改为只有存在冷却引擎时才挂 1s 定时器（`anyCooling`），日常输入 Key 时不再定时重渲染 |
| **L11 `VideoStage` memo 化** | **已证伪，代码已回退**，见第 4 节 |

### 1.1 本轮（2026-12-26 第四轮）已完成：S2 分批挂载 + 入场编排 + 防闪

| 项 | 结果 |
|---|---|
| **S2 面板分批挂载** | 「更多设置」按分组拆批挂载：竖屏 7 批（0/0/0/32/32/96/96ms，行数 2/3/4/5/3/5/1，合计 23 行）、横屏 4 批（0/0/32/32，行数 1/3/1/2）。新增 `src/ui/sheet-entrance.tsx`（`SheetEntranceProvider` / `SheetBatch` / `SheetEntranceItem` / `SheetGroupGhost`），`PlayerMainSettingsPanel` 改为逐批包 `SheetBatch`，设置项渲染结果逐字未改 |
| **入场动效（迪士尼法则 UI 版）** | 每批 40ms 错峰、单段 220ms、上浮 12px、`MOTION.easing.entrance`（快出慢收，禁 linear）、native driver。最慢一组 4×40+220=380ms，压在 500ms 入场预算内；零 overshoot（Corporate 人格） |
| **加载占位（骨架）** | 未到点的批次用同形状骨架（54 高行 + 30 图标 + 12px 短条）占位，卡片底色常亮、只有图标和短条在 0.35↔0.9 呼吸。第一版把整块 opacity 压到 0.55，浅色主题下和白色卡片糊成一片（录屏里就是一片空白），已改 |
| **卡片高度不再随入场长高** | 主面板 `minHeight: '92%'`：分批挂载时卡片不会一边往上滑一边边长，顶边不蹦 |
| **面板切换的"闪一下"** | 根因实测：92%→三成的那一帧，整帧亮度 209→121（-88 级），卡片让出来的区域一帧翻成遮罩。已在卡片背后垫卡片色「收拢影」并 160ms 化掉。**关键点**：影子必须在渲染期摆好（渲染期 setState 合并进同一次 commit），放 `useLayoutEffect` 会晚 5~6 帧上屏，变成"先闪黑再糊白" |
| **安卓弹层防黑底** | 弹层 `Animated.ScrollView` 显式 `backgroundColor: theme.colors.card`。安卓对被动画改透明度的无背景滚动容器会走离屏图层，首帧可能漏出窗口底色（深色主题下就是一下黑） |

**验证（真机 红米K50）**：`npx tsc --noEmit` 通过、`npm test` 109/109。逐帧亮度实测（`.artifacts/20261226/stats-l4.txt` 浅色、`stats-d2.txt` 深色）：打开弹层全程无亮度骤降帧（>12 级）；面板切换由一次 -88 级硬切变成 222→121 的 150ms 渐变；深色主题下切换只有 42.7→36.6→36.0 两级、无黑帧。分批生效见 `seqP/062.png`（前 3 组已实体、第 4 组半透明入场、下方为骨架）。

**验证限制**：深色主题是临时把 `src/ui/theme.ts` 的 mode 写死成 `dark` 测的（已还原）；外观页「显示模式」那一行点不动（`input tap` 无效，主题色一行正常），疑似该行存在触控热区问题，**与本轮改动无关**，未修。

### 1.2 本轮（2026-12-26 第三轮）已完成：松手 seek 的等待反馈

| 项 | 结果 |
|---|---|
| **场景 2 观感层（等待期加载反馈）** | 拖进度条松手到新位置真正出帧之间，视频底部出现「正在缓冲」小胶囊（spinner + 文案，200ms 才亮，短距离跳转不闪）。由 `commitSeekValue` 的 `pendingSeekRef` 生命周期驱动，确认消息 / 超时 / 页面卸载都会收起。改动：`app/player.tsx`、`src/ui/VideoStage.tsx`、`src/ui/playerStyles.ts` |

**验证限制（重要）**：`adb input swipe` / `motionevent` 驱动不了这条进度条——合成触摸的 `locationX` 等于 `pageX`，进度条按相对量换算后拖动幅度被压缩（873px 的实际拖动只前进 18s），所以「真实手指拖动 → 等待 → 提示出现」这条链路没法用 adb 复现。胶囊本身的样式与位置已用临时置真的开关截图确认（`.artifacts/20261226/seekpill-visible.png`）。真机手感仍需用户手指确认一次。
### 1.3 本轮（2026-12-26 第十轮）已完成：面板切矮改受控收拢

| 项 | 结果 |
|---|---|
| **卡片高度不再「硬切 + 溶解」** | 面板从高切矮时，一块卡片色影块按**旧高度**铺在卡片原位置，再随卡片新高度用**原生驱动 `translateY`**（旧高−新高）平移，`MOTION.duration.standard` + `MOTION.easing.inOut` 收拢；变高直接清影块。改动：`app/player.tsx`（`sheetShadeShift` / `collapseSheetShade` / `clearSheetShade`）、`src/ui/player/PlayerMoreSettingsSheet.tsx` |
| **实测帧序列**（红米K50，点「字体大小」那行） | 卡片顶边 192 → 736 → 1286 → 1426 → 1498 → 1517 → 1530，约 200ms / 5–6 帧收完，接触表中段是干净卡片色，无黑带 |

**两个坑**：① `Animated.timing` 动 View `height`（`useNativeDriver:false`）在 Fabric 下不生效，逐帧看是一帧跳到新高度，要动高度只能「固定高度 + transform 位移」；② 本地 Metro 曾连续数小时供旧 bundle，改代码在设备上毫无反应，真机验证前必须先验 bundle（见 §4）。
### 1.4 本轮（2026-12-26 第十一轮）已完成：从子面板返回主面板不再重播入场

| 项 | 结果 |
|---|---|
| **返回不重铺骨架** | `SheetEntranceProvider` 增加 `instant`，`SheetBatch`/`SheetEntranceItem` 在 `instant` 下直接落位（不铺骨架、不播 220ms 上浮）；`PlayerMoreSettingsSheet` 用 `mainPanelEnteredRef` 在渲染期判定"本轮弹层第一次出现主面板"，只有第一次为 `false`，把结果透传给 `PlayerMainSettingsPanel` |
| **实测**（红米K50，录屏逐帧） | 首次打开仍是分批：先 3 行 → 再 2 行 → 最后 3 行陆续上浮；`字体大小` → 返回时，卡片顶边 1530 → 192 一帧到位，主面板 12 行**同帧全部在位**，没有骨架、没有二次上浮 |

**S2 口径纠正（重要）**：§2 里"打开更多设置 78.45%"是**视频在播**时测的，按 §4 的纪律这条数被视频出帧污染。视频暂停后同口径复测：59 帧、Janky 15.25%（legacy 61%）、p50 11ms / p90 20ms；`framestats` 拆开看，重的只有挂载那 3 帧（GPU 29.5ms / 布局 8.2ms + GPU 9.5ms / GPU 23.3ms），其余帧 GPU 0.8–7ms。而挂载这 3 帧落在 `useSheetTransition` 的**两帧延迟窗口**里——此时卡片还在屏幕外、遮罩 opacity 为 0，用户看不到，所以打开弹层没有可感知的卡顿。**S2 可以作为"已解释、无需继续优化"结项**。

### 1.5 本轮（2026-12-26 第十三轮）已完成：「更多设置」弹层改常驻

| 项 | 结果 |
|---|---|
| **为什么改** | 内存 A/B 测出「每次挂载/卸载稳定留下约 5MB 原生内存」，反复开关就是线性涨（见 3.3） |
| **怎么改** | 页面用 `sheetEverOpenedRef` 记「打开过一次」，之后不再卸载 `<PlayerMoreSettingsSheet>`；开关只走 `useSheetTransition` 的位移。弹层新增 `interactive` 开关：关闭时遮罩层 `pointerEvents="none"`、`importantForAccessibility="no-hide-descendants"`，收拢影也不再画（影子画在屏幕坐标系，卡片已经滑出去了）；关闭后 300ms 把面板栈收回 `main`（录音/搜索这类面板不在屏幕外继续活着）、同时 `Keyboard.dismiss()` |
| **内存**（同一进程连续采样，红米K50 / debug） | 卸载重挂：**+49MB/min**（2 分钟 +97MB）→ 常驻：第一 3 分钟 +46MB（中间 −8 回落）、第二 3 分钟 +28MB，量级降到 **+9~15MB/min**。**残余增长还没定性**，怀疑与「每次打开仍会重渲染整页（含 69KB 注入脚本字符串拼接）、启动 3 个原生动画」有关 |
| **观感** | 第二次及以后打开，卡片上滑时主面板 23 行已经全在位（首次打开仍走分批入场）；关闭后点视频区正常响应，弹层不吞点击 |
| **代价** | 常驻一份弹层子树（约几十 MB 的 PSS 里的一部分），换来不再随开关累积 |

---

## 2. 未达标：需要架构决策，改几行解决不了

| 场景 | 实测 | 目标 | 瓶颈 |
|---|---|---|---|
| S0 竖屏静止播放 | 68.5% 掉帧 | — | WebView 每帧合成，RN 层无解 |
| S0 横屏全屏 | 98.2% 掉帧 | — | 同上，更极端 |
| S2 打开「更多设置」 | 78.45% → 74.85% | — | 面板首帧 mount 成本高 |
| S3 设置项连点 ×8 | 75.00% → **47.76%**（复测 58.72%） | <20% | **整页 commit 45–143ms**，页面体 render 只 2–3ms，成本在"子组件全量重渲染 + 原生布局/提交"（见下方实测） |

### 单帧成本（60Hz，RenderThread 下发 p50）

| 组成 | 耗时 | 可动性 |
|---|---|---|
| WebView 区 | 3.44ms | 圆角 0.81ms 可动（**用户已否决，保持圆角 14**）；**WebView 本体 2.63ms 纯 RN 无解** |
| 逐词 Text | 0.77ms | 可动，但会牺牲长按查词 |
| 列表 + 叠层 + 页面其余 | 1.55ms | 已接近首页水平（1.81ms），无空间 |
| **合计** | **16.16ms** | 全部可动项做掉约 14.6ms |

### S3 成本实测（2026-12-26 第五轮，红米K50 / 120Hz / 更多设置面板打开状态）

临时在 `app/player.tsx` 里插了两个探针（测完已删，仓库里没有残留）：页面体从函数开头到 `return` 的耗时、以及页面体开头到 commit 后第一次 `useEffect` 的耗时。

| 指标 | 实测 |
|---|---|
| 页面体 render（JS） | **2–3ms** |
| 页面体开头 → commit 完成（含子组件 render、属性下发、原生布局提交） | **45ms / 59ms**，首次点开关 143ms |
| 8 次连点 gfxinfo | 172 帧，Janky 58.72%（legacy 75%），p50 12ms / p90 18ms / p99 48ms |

**结论（推翻了原来「单次 render 约 80ms」的判断）**：贵的不在 JS 渲染，而在**整棵页面树跟着设置项一起重新提交**——任何一个开关变化都会让 header、视频区、进度条、逐句稿、各种浮层全部拿到新属性，原生侧随之做一次大范围布局/属性下发。

**因此拆 `player.tsx` 的函数体 JSX 没用**（2–3ms 里没什么可挖的）。真正有效的是缩小"跟着设置项重渲染"的节点范围：

1. 逐词高亮 / 生词高亮这类**只有逐句稿关心**的字段，从页面订阅里拿掉，改由逐句稿子树自己用窄选择器订阅。这样点它时页面体不重渲染，commit 只走逐句稿那块。
2. 播放手势 / 常亮这类**只在事件或 effect 里读**的字段，改成 `getState()` 读，彻底不进入渲染订阅。
3. 剩下的（显示翻译、隐藏视频等真的改变页面输出的）无法避免整页重提交，只能靠"把不相关的子树 memo 住 + props 引用稳定"来降低 commit 范围，改写量最大，放最后。

### 为什么"只收窄订阅"这一招不够（2026-12-26 第五轮踩到的约束）

想在 `app/player.tsx` 里把 `const settings = useAppStore(s => s.settings)` 换成窄选择器，会立刻撞上两堵墙：

1. **设置弹层和横屏字幕浮层都写在页面体里**，而且它们自己就在显示这些开关的当前值（逐词高亮开关、生词高亮开关、手势开关……）。字段一旦移出页面的订阅，弹层里的开关就会读到旧值——用户点了不翻、或者翻回去。所以"移出页面订阅"必须先让**弹层/浮层自己订阅**，也就是先把它们从 `player.tsx` 里拆出去。
2. 用自定义 `equalityFn` 忽略某些字段（一行改完、不动调用点）会引入**闭包读旧值**的隐患：玩家开着播放页，去「翻译引擎」改了 provider 再回来点「重新翻译」，处理器里读到的是旧 provider。这类 bug 比卡顿更难查，不能这么省事。

**因此 S3 的施工顺序是**：先把「设置弹层」和「横屏字幕浮层」拆成独立组件并由它们自己订阅设置 → 页面体才可能只订阅真正影响布局的那几个字段 → 最后才是 memo/引用稳定那一层。只做前面任何一步而跳过拆分，都会漏出上面两种问题。

**进度（2026-12-26 第六轮）**：第一步已落地——`sheetOverlay()` 整体搬到 `src/ui/player/PlayerMoreSettingsSheet.tsx`（约 1030 行，提交 `969cba6`），`settings` / `patchSettings` / `theme` 改由该组件自己订阅，页面只传弹层位置、动画值和各子面板用到的局部状态；`player.tsx` 从 5395 行降到 4410 行。注意：**这一步本身不掉帧改善**（实测连点 8 次仍 76% janky，旧基线 58–75% 波动，口径不同不可直接比），它是"页面体收窄订阅"的前置条件；横屏字幕浮层（`LandscapeSubtitleOverlay` 已在 `src/ui/player/` 但设置仍由页面读）尚未处理。

**进度（2026-12-26 第八轮）：逐词高亮 / 生词高亮两个开关已下沉，S3 的「收窄订阅」第一次量到收益。**

- `src/ui/player/OverlayCueTokens.tsx`（新增）：横屏字幕的逐词着色、生词下划线、10Hz 卡拉OK 时钟整块搬进这个组件，它自己订阅 `karaokeHighlight` / `vocabularyHighlight` / `vocabulary`。页面体不再跑时钟，也不再读这两个开关。
- `src/ui/player/usePlayerSettings.ts`（新增）：页面体的设置订阅改成「只在这两个字段之外发生变化时才算新对象」，这两个字段变化时返回旧引用，页面体直接跳过渲染。`subtitle` 等子树引用由 store 的 `stabilizeSettings` 复用，所以只需比较顶层键。
- `src/ui/TranscriptList.tsx`：改由列表自己订阅这两个开关（值放 ref 给稳定的 `renderItem` 读，`extraData` 负责通知 cell），不再从页面透传。
- 守卫：`scripts/test-player-settings-subscription.mjs` 断言 `app/player.tsx` 里不再出现 `settings.karaokeHighlight` / `settings.vocabularyHighlight`、页面用 `usePlayerSettings()`、字幕层与逐句稿各自订阅、页面不再跑 `useKaraokeClock`。这条守卫很重要——一旦有人把这两个字段读回页面体，拿到的会是旧值（开关"点了不生效"）。

实测（红米K50 / 120Hz / 同一个 `逐词高亮` 开关单点，`framestats`）：

| 指标 | 下沉前 | 下沉后 |
|---|---|---|
| 点击那一帧的布局 | **10–12ms**（framestats3/4/5 三轮都是 9.9–11.6ms） | **0.3ms 常态，最差 6.5ms** |
| 该帧合计 | 31–46ms | 8.8–22ms |

顺带拿到的第二个收益：横屏播放时那 10Hz 的 `setState` 现在只重渲染字幕这一层，不再每 100ms 让整个播放页重渲染。

**进度（2026-12-26 第九轮）：`playerGestures` 也下沉完成，S3 的三个可下沉开关全部收窄。**

- `src/ui/PlayerGestureLayer.tsx`：自己订阅 `playerGestures`；prop `gestureEnabled` 改名 `gestureAllowed`，语义变成「手势层自身的其它前提（广告/错误页/可点区）」，不再包含设置里的开关。
- `src/ui/VideoStage.tsx`：删掉 `gestureEnabled` 的类型项、解构与透传（手势层自己订阅）。
- `src/ui/player/PlayerLandscapeLayer.tsx`：`GestureProps.gestureEnabled` → `gestureAllowed`，转发给手势层。
- `src/ui/player/PlayerGestureBridge.tsx`（新增）：渲染 `null`，自己订阅 `playerGestures` 并往 WebView 注入 `window.__kissGesturesEnabled`。注入必须留在子组件——挂到页面体就又变成整页重渲染。
- `app/player.tsx`：删掉原来的注入 effect；bridge 脚本的实参改成 `playerGesturesOn()`（内部 `useAppStore.getState()` 现取，不产生订阅）；`usePlayerSettings` 的 `SINKED_KEYS` 增加 `playerGestures`。
- 守卫：`scripts/test-player-settings-subscription.mjs` 增 3 条（页面不得读 `settings.playerGestures`、手势层自订阅、bridge 存在且被渲染），`scripts/test-f-batch2.mjs` 的 F-11 改读新文件。

真机（红米K50）：关掉「播放手势」后双击视频右侧 → 时间停在 0:14 不动；打开后同样双击 → 0:14 → 0:36（+10 秒 two taps + 恢复播放）。横屏手势层本轮未真机复核（只过了类型检查与守卫测试）。

**还没做的**：`显示翻译`、`隐藏视频` 这类真的改变页面输出的字段仍然整页提交，属于不可避免。

### 逐帧成本拆解（2026-12-26 第七轮，`gfxinfo framestats`）

把 `dumpsys gfxinfo com.kissly.app framestats` 的单帧时间戳拆成「布局/录制/GPU」三段后，S3 的真实构成和之前「整棵树重提交」的判断能对上，但**瓶颈位置和原来想的不一样**：

| 场景 | 布局（PerformTraversals→DrawStart） | 录制 | GPU（SyncStart→GpuCompleted） | 单帧合计 |
|---|---|---|---|---|
| 点开关第 1 帧（状态提交那一帧） | **10–12ms** | 0.4ms | 8–20ms | **31–46ms** |
| 之后滑块动画的帧（视频隐藏） | 0.2–0.5ms | 0.1–0.3ms | **4.4–10ms** | 6–14ms |
| 之后滑块动画的帧（视频可见） | 0.3–0.5ms | 0.2–0.4ms | **7–12ms** | 9–13ms |

两条结论：

1. **JS/布局只在「按下去那一帧」贵**（10–12ms），滑块后续帧的 UI 线程几乎是空的（0.3ms）；后续帧全部卡在 GPU。所以「连点卡顿」的体感 = 每次点下去丢 1 帧 + 滑块动画本身在 GPU 上跑不到 120fps，不是持续重渲染。
2. **GPU 不是被内容复杂度撑起来的**：给弹层卡片加 `renderToHardwareTextureAndroid`（缓存图层）后，滑块帧 GPU 仍是 6–7ms，无收益，已回退。剩余 GPU 时间更像 1080×2400@120Hz 的合成底噪（视频可见时再 +2–3ms）。

**因此**：S3 还能挖的只剩「按下去那一帧的 10ms 布局」；这 10ms 来自页面体 + 弹层 + 面板三层一起重新提交，彻底解法是把「只有逐句稿关心的字段」（逐词高亮/生词高亮）和「只在事件里读的字段」（播放手势）分别下沉到逐句稿子树与 `getState()`，让点这些开关时页面体根本不提交。逐句稿自身的 props 引用已先做过一轮稳定化（`TranscriptList` 的 style/keyExtractor/滚动回调/ListEmpty 全部钉死引用 + `extraData` 补齐），这一步只降低了逐句稿子树的 diff，**不足以单独体现在 gfxinfo 上**（8 次连点 A/B 在 35%~60% 之间抖动，噪声大于收益）。

用户要求「能用 120fps 就用 120fps」。但 120Hz 下单帧预算只有 **8.33ms**，当前 **16.16ms**，差接近一倍。

在现有架构（视频跑在 WebView 里）下，**120fps 不可达**。这不是优化力度问题，是每帧合成成本决定的。要真正达到 120fps，只有三条路：

1. 接受现状（60fps 级别）；
2. 拆分 `player.tsx` 单组件（5277 行）以降低 JS 侧 render 成本——能改善 S3，但改善不了 WebView 合成；
3. 重新评估原生播放器——用户已否决，除非他改口。

**接手的人不要承诺能做到 120fps，要先把这条边界讲清楚。**

---

## 3. 需要测试：缺数据，不是缺代码

按优先级排列。

### 3.1 已测（2026-12-26 第二轮，红米K50 / 120Hz / 竖屏 / 有网 0.5–2MB/s）

**场景 3：播放中滚动逐句稿 30 秒（29–30 次上下来回滑动）**

| 轮次 | 代码状态 | 总帧数 | Janky（现代） | Janky（legacy） | p50 | p90 | p99 |
|---|---|---|---|---|---|---|---|
| 1 | 基线（未改） | 2661 | 6.46% | 30.51% | 8ms | 11ms | 18ms |
| 2 | 基线（未改） | 2721 | 6.47% | 33.66% | 8ms | 11ms | 17ms |
| 3 | `VideoStage` memo | 2662 | 9.50% | 48.80% | 9ms | 12ms | 19ms |
| 4 | `VideoStage` memo | 2728 | 7.07% | 36.18% | 8ms | 11ms | 19ms |

结论：
- 滚逐句稿本身**已经比静止播放（S0 68.5%）好一个量级**，两轮基线高度一致（6.46% / 6.47%），说明这个口径可复现。
- p50 恰好卡在 8ms（120Hz 预算 8.33ms）线上，所以 120Hz 下仍会零星掉帧；60Hz 视角下已经是 30% 左右的 legacy 计数。
- **memo 方案在这一场景没有收益**（甚至两轮都略差），已回退，不再重复尝试。

**场景 2：拖进度条端到端延迟（WebView 内探针 + 屏幕连拍，2 次有效样本）**

| 分段 | 样本 A | 样本 B | 说明 |
|---|---|---|---|
| 手指抬起 → 页面 `__kiss.seek` 被调用 | ≈0.29s | ≈0.27s | 含 `adb input swipe` 命令返回开销，实际值偏小 |
| `__kiss.seek` → `seeking` 事件 | 23ms | 23ms | 桥接下发到播放器响应很快，不是瓶颈 |
| `seeking` → `seeked`（可播新位置） | 1284ms | 1501ms | **主要成本**：YouTube 重新拉分段；当时网速 0.5–2MB/s |
| `seeked` → 新位置首帧 | 5ms | 4ms | 可忽略 |

结论：
- 松手后 **轨道、时间、逐句稿在 1s 内已跳到目标位置**（`seekTo` 里的 `publishCurrentTime` 是乐观更新，截图证实），所以「页面像卡死」不是 RN 侧的问题。
- 真正等的是**视频画面**：1.3–1.5s 的分段拉流，换网速才会变，RN 层无法缩短。
- 若之后还要继续优化这条链路，方向只剩「等待期间给更强的加载反馈」这类观感优化，不动帧率。

### 3.2 次优先

| 项 | 现状 |
|---|---|
| **「更多设置」反复开关的内存增长** | 已定性到「只有这块弹层的挂载/卸载循环会涨」，约 5MB/次、`+42~53MB/min`，停下不回落。**具体节点未定位**，见 3.3 |
| **冷启动首屏** | 2026-12-26 补了一次冷启（force-stop → `am start -W`）：TotalTime **3587ms**，前 6s 47 帧、Janky 25.53%（p50 5ms / p90 69ms / p99 300ms）。**但这是连 Metro 的 debug 包**，数字含开发包拉 bundle 的开销，不能当 Release 基线；要评估需出 Release 包再测。 |
| **iOS 播放页** | 0 次真机测量。iOS 走 `shouldRasterizeIOS`，机制与 Android 不同，不能套用 Android 结论 |

### 3.3 长时内存：已定性（2026-12-26 第十二轮，红米K50 / debug 包 / 单样本 `dumpsys meminfo`）

结论先说：**不是「越播越涨」，是「越开关越多设置越涨」。** 播放本身、滚稿、简单小弹层都不涨，只有「更多设置」这块复合弹层的挂载/卸载循环会稳定吃掉内存，而且不可回收。

所有样本都是 `Native Heap` 行的 PSS（KB），采样脚本在 `.artifacts/20261226/memwatch*.ps1`，原始 `dumpsys` 输出在同目录 `mem*/`。

| 场景 | 时长 | 变化 | 读数 |
|---|---|---|---|
| 视频卡在 buffering、纯 idle | 12 min | **平** | 433,002 → 433,829（+0.8MB） |
| 滚动逐句稿 | 3 min | 一次性预热后平 | 694,981 → 755,533（第一分钟 +57MB，之后不动） |
| 开关「更多设置」 | 3 min | **线性涨** | 755,637 → 914,229（+159MB ≈ +53MB/min） |
| 上一条停下后静置 | 3 min | **不回落** | 899,821 → 900,493 |
| 开关「清晰度」小弹层（对照） | 3 min | 震荡不涨 | 900,209 → 871,496（±35MB 噪声） |
| 弹层打开后一直不关 | 2 min | **不涨** | 421,318 → 426,412 |
| 弹层不关，只在「更多设置 ↔ 字体大小」来回切 | 3 min | 涨一波后平 | 426,492 → 467,114（+40MB 后走平） |
| 强制 `instant`（无骨架、无入场动画）后开关弹层 | 3 min | **仍然线性涨** | 408,168 → 533,974（+126MB） |
| 上一条之后 `am send-trim-memory COMPLETE` / `RUNNING_LOW` | — | **回收不掉** | 533,974 → 549,354 → 555,162 |

已经排除的方向（都有数据，不要重跑）：

1. **不是视频播放/解码**：idle 12 分钟完全平，`WebViews` 2 个、`Views` 879 个、`Graphics` 57MB 全程不变。
2. **不是滚稿**：滚稿只有第一分钟一次 +57MB 预热（逐句稿批量上屏），之后走平。
3. **不是弹层打开状态本身**：打开后 2 分钟不涨，涨在「挂载那一瞬间」。
4. **不是分批入场的动画/骨架**：强制 `instant` 把 7 批骨架 + 23 条 `Animated.timing` 全部关掉，涨幅只从 +53MB/min 降到 +42MB/min，量级没变。
5. **不是面板内容**：弹层不关、只反复重挂主面板（约 80 次），只涨 40MB 就平了，远低于整层开关。
6. **不是可回收垃圾**：系统 `COMPLETE` 级 trim 之后不降反升。
7. **不是原生 View 泄漏**：`Views`/`AppContexts`/`Activities`/`WebViews` 全程恒定。

剩下的怀疑面：**弹层容器这一层**（`sheetMask` 全屏遮罩 + `sheetBackdrop` 全屏 `Animated` 透明层 + 卡片 + `Animated.ScrollView` 外壳）每挂一次留一点，以及 **Hermes 堆里被持有的 JS 对象**（Hermes 的 GC 堆记在 Native Heap 里，所以 Native 涨、Dalvik 不动这一形态两者都符合）。

下一步怎么定（选一条做）：

- ~~先分 dev / prod~~ 未做，但方向已被「常驻改造」部分覆盖（见 1.5）：常驻后涨幅从 +49MB/min 降到 +9~15MB/min，说明大头确实是挂载/卸载，但**残余还在**。
- **残余增长的嫌疑面**：①每次打开整页都会重渲染，`injectedJavaScript={playerBridgeScript(...)}` 每次重算一个 69KB 字符串（纯垃圾，可 `useMemo` 掉）；②`useSheetTransition` 每次开合启动 3 个原生驱动动画；③`setSheet(false)` 后的 300ms 面板栈回收会触发一次 panel 过渡。先用「打开时不做任何动画」而不是「挂载常驻」再跑一轮，就能把 ②③ 摘出去。
- 若要做 Release 对照：`expo start --no-dev` 无效（debug APK 自己带 `dev=true`），只能出 Release 包。

### 3.4 未测的技术假设

| 项 | 说明 |
|---|---|
| 静态子树纹理缓存 | `renderToHardwareTextureAndroid` 理论可把整窗重绘换成纹理拷贝，但滚动时缓存逐帧失效，收益/退化不明 |
| 弹层挂独立层级 | 若 S2/S3 来自层级叠加才有效——**现在用户明确说设置连点（场景 4）难受，这条的优先级上升** |
| 120Hz 主动锁 60Hz | `Surface.setFrameRate` 提示内容帧率，可能消除节奏不匹配。属原生模块范畴，未评估 |

---

## 4. 已知禁区：这些方向已验证无效，不要再试

| 方向 | 结论 |
|---|---|
| 去掉 `transform` 缩放 | 60Hz 同口径复核无收益（5.76ms vs 5.85ms），证伪 |
| `androidLayerType="hardware"` | **会破坏 WebView 触控**，实测连点 5 次无法暂停，禁止使用 |
| 逐词 Text 是绘制大头 | 只占 0.77ms，移除会牺牲长按查词，不值得 |
| 用方角换 0.81ms | 用户明确不能接受，圆角保持 `PLAYER_VIDEO_RADIUS = 14` |
| 换原生播放器 | 用户已否决，不得再提 |
| **`VideoStage` memo 化（L11）** | **证伪，代码已回退**。① `playerBridgeScript()` 拼接 69,008 字符只要 **0.009ms/次**（Node 500 次均值），所谓「每次重渲染重建 70KB 脚本」不是成本；② 场景 3 同口径 A/B：基线 6.46% / 6.47%，memo 后 9.50% / 7.07%，无收益且两轮都略差。不要再加 memo 包装 |

### 测量纪律（否则会得出错误结论）

- **120Hz 与 60Hz 的帧阶段耗时不可横向对比**：同一份代码 120Hz 下 3.37ms、60Hz 下 5.85ms。跨刷新率只能比帧间隔和是否越线。
- **S0 单轮测量波动极大**（同一次运行内可从 4.59% 摆到 99.69%），必须多轮 + 同时段 A/B 对照。
- 判断「有没有改善」时，**gfxinfo 达标 ≠ 体感变好**，本次拖进度条就是反例。
- **测设置弹层/开关前先把视频暂停**：视频在播时 App 每秒都在出帧，这些帧几乎全部越 8.33ms 线，Janky% 会恒定贴在 80–100%，把真正的开关成本淹掉（本轮一开始就被这条骗了，误以为「手势开关 100% janky」）。暂停后再测，单次点击只会出 6–8 帧，信号才干净。
- **`gfxinfo reset` 之后要停 0.9s 再点，点完停 1.4s 再读**：reset 与采样撞在一起会读出 `Total frames rendered: 0` + `50th percentile: 4950ms` 的假数据。
- **开关坐标按截图换算要乘 1.2**（截图预览 900×2000、设备 1080×2400）：更多设置面板里「显示翻译 / 逐词高亮 / 生词高亮 / 播放手势」的开关中心 y 分别约 **422 / 756 / 931 / 1082**；「隐藏视频 / 隐藏标题 / 常亮」在滚动后的下半段，别沿用上排 y，否则点空或点到隔壁行。
- **真机验证前先验 bundle 是不是旧的**：`curl -s -o out.js "http://127.0.0.1:8081/.expo/.virtual-metro-entry.bundle?platform=android&dev=true&minify=false&transform.routerRoot=app"`，再 grep 一个「本轮新增符号」。全是 0 就是 Metro 在供旧 bundle（本例连跑数小时，`OverlayCueTokens`/`PlayerGestureBridge`/`sheetShadeShift` 全为 0），要把旧进程 `Stop-Process` 掉、`cd` 到主工作树后 `npx expo start --port 8081 --clear`。注意 `/index.bundle` 会报 `UnableToResolveError`，只能走 expo 虚拟入口。
- **`adb shell input tap` 在这台机器上有 2–5 秒延迟**：固定 `sleep` 时序录屏经常「录的时候还没发生」，会把没跑过的动画判成「没渲染」。做法是先 `screencap` 确认当前状态，再把点击放在录屏 1.5s 处、等满 `--time-limit` 再 pull。
- **内存采样看 `Native Heap` 不能直接推给「原生泄漏」**：Hermes 的 GC 堆就记在 Native Heap 里，Native 涨而 `Dalvik`/`Views` 不动，既可能是原生持有，也可能是 JS 对象被闭包/缓存攥住。
- **要区分「可回收垃圾」和「真持有」，用系统 trim 打一下**：`adb shell am send-trim-memory com.kissly.app COMPLETE`（再补一次 `RUNNING_LOW`），4 秒后重读 `dumpsys meminfo`。掉下去就是缓存/垃圾，不降反升才是持有。本轮「更多设置」开关后 trim 完全无效（533,974 → 555,162），才敢断定不是待回收。
- **`expo start --no-dev` 测不出 Release 行为**：debug APK 的 dev-client 自己带 `dev=true` 请求 bundle，`__DEV__` 仍是 true（LogBox 提示还在），内存/帧率都还是开发包口径。要 Release 数据只能出 Release 包。
- **`dumpsys meminfo` 单点采样要「同进程连续多轮」**：跨进程重启的数字没有可比性（新进程基线常在 400–430MB，老进程可到 900MB+），A/B 对比必须同一个进程内接着做。

---

## 5. 建议的动手顺序

> 2026-12-26 第二轮已按下面 1–3 做完（场景 3 有复现数据、场景 2 有分段时序、L11 证伪回退、L12 完成、L3 根因修复）。剩下的顺序从第 4 条接。

1. ~~先测场景 3（滚逐句稿帧率）~~ **已测**：基线 6.46% / 6.47%（p50 8ms），接近 120Hz 预算，列表侧没有明显可挖空间。
2. ~~再测场景 2（拖进度条端到端延迟）~~ **已测**：等待主要来自 YouTube 分段拉流（1.3–1.5s），RN 侧松手 1s 内已更新轨道/时间/逐句稿。
3. ~~L11 + L12~~ **L12 完成、L11 证伪回退**。
4. ~~若还想动场景 2，只做观感层（等待期间的加载反馈）~~ **已做**：松手 seek 到出帧之间显示「正在缓冲」胶囊（见 1.2）。
5. ~~S2 分批挂载~~ **已做**（见 1.1），入场编排与收拢影一起落地。
6. 还剩下的：~~逐词/生词高亮下沉~~ **已做**（第八轮，点击那帧布局 11ms → 0.3ms）；~~`playerGestures` 下沉~~ **已做**（第九轮，页面体不再为它重提交，手势层与注入桥各自订阅）；~~卡片高度改成受控动画~~ **已做**（第十轮，影块按旧高铺满 + 原生 `translateY` 收拢，替掉「硬切 + 160ms 溶解」）；~~长时内存定性~~ **已做**（见 3.3：只有「更多设置」开关循环会涨，约 5MB/次，入场动画与面板内容已排除）；最后只剩**内存增长的节点定位**（先出 Release 包复跑，再二分弹层外壳）和弹层独立层级（架构级，需单独排期）。

---

## 6. 相关文件

- 播放页：`app/player.tsx`（5277 行，S3 根源）
- 弹层入场编排：`src/ui/sheet-entrance.tsx`（`SheetBatch` / `SheetEntranceItem` / `SheetGroupGhost`，靠 `scripts/test-player-sheet-entrance.mjs` 守）
- 设置面板：`src/ui/player/PlayerMainSettingsPanel.tsx`（竖屏 7 批 / 横屏 4 批）
- 视频区：`src/ui/VideoStage.tsx`（**memo 已证伪，勿再加**）
- 登录探针：`src/ui/youtube-login-probe.tsx`（已删重复注入，靠 `scripts/test-perf-hygiene.mjs` 守）
- 翻译设置页：`app/settings/translation.tsx`（冷却倒计时才挂 1s 定时器）
- 样式常量：`src/ui/playerStyles.ts`（`PLAYER_VIDEO_RADIUS = 14`）
- 字幕行 / 布局：`src/ui/TranscriptCueRow.tsx`、`src/core/transcriptLayout.ts`
- 设置持久化：`src/core/persistStorage.ts`、`src/core/settingsStabilize.ts`

**验证命令**

```powershell
npx tsc --noEmit
npm test        # 当前 110/110
```