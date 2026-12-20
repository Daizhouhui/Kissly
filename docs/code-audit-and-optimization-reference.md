# 代码体检与优化参考文档 · Kissly mobile v1.3.16

> 体检日期：2026-12-19　范围：`mobile/app`、`mobile/src`、`mobile/modules`、`mobile/plugins`、`mobile/app.json`、`.github/workflows/mobile.yml`、`mobile/scripts/test-*.mjs`（47 个）。体检结论来自静态阅读（只读扫描，未运行测试、未连真机），行号对应当前工作区代码。
>
> **文档版本**：v4（2026-12-19，补充强制 Git 提交规范：commit 必须写明 BUG/F/O/A 编号；v3 追加用户个人新发现 BUG-U-1 ~ BUG-U-4）　**开发分支**：`dev1219`（基于 `dev` 的 `0e61bd3e` 创建）　**面向读者**：接手 Kissly 持续开发的 AI 与真人开发者
>
> 本文档分两部分：**第 1–4 节**是体检结论与修复清单；**第 5–7 节**是新功能提案库、AI 持续开发协作规范（必读）、参考手册与记录模板。AI 开工前必须完整阅读第 6 节，并按第 7.1 节进度看板持续更新状态。

## 目录

- 1. Bug 清单（P0 / P1 / P2 / 用户个人新发现 BUG-U-1 ~ BUG-U-4）
- 2. 优化建议（性能 / 安全 / 结构）
- 3. 核心专项（字幕解析 / 翻译限流 / 时间轴同步 / 缓存 / 合规）
- 4. 测试缺口与修复顺序
- 5. 新功能提案库（F-01 ~ F-24，含字幕长按取词）
- 6. AI 持续开发协作规范（必读）
- 7. 参考手册与记录模板（进度看板 / 验证命令 / 真人实测任务单 / 文件索引）

**总评**：核心字幕翻译链（窗口懒加载 → 分批 → 限流门 → 双层缓存 → 同步）设计成熟，注释密度高，还有 P0 级回退开关（`src/core/translate/config.ts:14-17`），47 个单元测试已接入 CI。主要风险集中在四类：**限流链在真实 429 下的行为、session 生命周期边界、两处同步/解析边界、WebView 与更新通道的加固**。结构上最大的债务是 `app/player.tsx` 单文件 8,815 行（62 个 `useState` / 40 个 `useEffect` / 75 个 `useRef`）。

| 维度 | 参考评分 | 一句话 |
|---|---|---|
| 核心翻译链 | 7.5/10 | 分层清晰，但有 2 个已确认的 P1 边界缺陷 |
| 字幕解析 | 8/10 | 词级时间保留做得细；VTT 序号行是明确缺口 |
| 时间轴同步 | 7/10 | 16ms 精度暂停可靠；回传与重渲染偏重 |
| 缓存 | 7.5/10 | 键设计严谨（含模型/思考开关）；启动清理读全量 |
| 合规 | 7/10 | 密钥入 SecureStore 做得对；WebDAV/更新/WebView 有加固点 |
| 可测性 | 6.5/10 | 纯逻辑覆盖好；player 的 4 个测试是“读源码字符串匹配” |
| 可维护性 | 5/10 | player.tsx 8,815 行是最大单点风险 |

---

## 1. Bug 清单

### P0（崩溃 / 数据丢失 / 凭据泄露 / 主链不可用）

**本次静态扫描未确认 P0 级缺陷。** 已核对的高危点均已有防护，列出备查：

- `player.tsx:4257-4264` WebView 消息 `JSON.parse` 有 `try/catch`，非法消息直接 return。
- `storage.ts:7-29` 读写全部包 `try/catch`。
- `modules/kissly-system-translate/.../SystemTranslateModule.kt` 与 `ios/SystemTranslateModule.swift` 的 `translate/prepare` 均有异常捕获并回传错误 `code`。
- API Key / WebDAV 密码走 SecureStore（`secrets.ts:45-58`），持久化时 `webdav.password` 被清空（`store.ts:445-449`）。

### P1（功能错误 / 限流失效 / 明显的资源与额度浪费）

---

**P1-1｜自动/兜底翻译链不会跳过冷却中的引擎，每批都会再试一次冷却引擎**
- 位置：`src/core/translate/requestGate.ts:60-96`、`src/core/translate/index.ts:200-233`、`src/core/translate/autoOrder.ts:86-100`
- 代码证据：
  - `requestGate.ts:66-76`：冷却期内 `pump` 先把 waiter 挂起，等冷却 timer 到期才放行。
  - `index.ts:221-232`：`translateTexts` 对 `tryList` 逐个调用 `translateWithProvider`，该引擎抛错，就直接 `catch` 换下一个；引擎链的顺序固定（`autoOrder.ts:97-100`）。
- 触发与影响：auto 模式或带付费兜底时，首个引擎（如 deepseek/google）返回 429 后进入冷却（上限 `MAX_COOLDOWN_MS = 30000`，`requestGate.ts:29`）。之后**每个 batch** 仍先调它 → 在 `withProviderGate` 里等冷却结束 → 再发一次请求 → 再 429 → 才降级。结果：限流期间字幕会按轮次变慢几十秒，配额也被重复消耗，`requestGate` 的全局冷却本意没有完全发挥出来。
- 修复：从 `requestGate` 导出 `isProviderCoolingDown(provider)`，`translateTexts` 循环里跳过 `cooldownUntil > Date.now()` 的引擎；再补一次“连续 429 本次会话内降权”。
- **【确认｜置信度 高】**（纯静态逻辑闭合）

---

**P1-2｜`session.stop()` 后仍在途的翻译结果会被静默丢弃（费额度 + 缓存缺块）**
- 位置：`src/core/translate/session.ts:440`、`:606-623`；`config.ts:50`；触发点 `app/player.tsx:3145-3173`
- 代码证据：
  - `session.ts:440`：`if (stopped) return;` 位于 `applyResult(indices, result.texts, result.provider)`（441 行）之前。
  - `session.ts:621-622`：`await Promise.race([waitForIdle(), wait(TRANSLATE_RETRY_DELAY_MS)]); await flush();`，而 `config.ts:50` `TRANSLATE_RETRY_DELAY_MS = 2000`。
  - `player.tsx:3148` 的 effect cleanup 调 `sessionRef.current?.stop()`，依赖数组 `3151-3173` 包含 `settings.provider / targetLang / deepseekModel / openaiBaseUrl …`——用户在设置页改引擎或切视频就会触发。
- 触发与影响：AI 批量请求正常都超过 2 秒（超时默认见 `settingsNormalize.ts:145-151`，允许 5–120 秒）。`stop()` 等 2 秒就强制 `flush()`；请求晚些返回时 `stopped` 已为 true，直接 return：结果既不显示也不入缓存（`queueCacheSave` 不会执行）。下次打开同一视频要重新付费请求。
- 修复：`runTask` 的 `await` 之后，无论 `stopped` 都执行 `applyResult` + 缓存写入，仅跳过 `emitProgress` / `pump` / 重试调度。
- **【确认｜置信度 高】**

---

### P2（边界缺陷 / 安全加固 / 可维护性）

---

**P2-1｜恢复点恰好为 0 时被 `positive()` 判为“无值”，同步后被远端旧位置覆盖**
- 位置：`src/core/sync/progress.ts:40-44`、`:109`、`:129`、`:199-211`；`src/core/watchProgress.ts:36-40`；`src/core/sync/index.ts:328-343`
- 代码证据：
  - `progress.ts:42`：`if (!Number.isFinite(parsed) || parsed <= 0) return undefined;`
  - `progress.ts:109`：`resumeAt: positive(item.resumeAt)`（本地回看到 0 → `undefined`）
  - `progress.ts:129`：`resumeAt: newer.resumeAt ?? older.resumeAt`（本地是 newer 却“没有 resumeAt”，回落到远端旧值）
  - `sync/index.ts:334-343`：`progressLocalChanged(...)` 为真 → `replaceHistorySync(history, ...)` 覆盖本地历史。
- 触发：设备 A 看过 10:00 并已同步（远端 resumeAt=600）；之后拖回 0:00 退出（`player.tsx:3177-3204` 会写入 resumeAt=0）；下一次同步本地被改回 600，再打开从 10:00 续播。仅 `resumeAt === 0` 精确命中的边界触发。
- 修复：`positive` 对 `resumeAt` 改用“非负”判断（0 合法），`duration`/`progress` 保持原规则；`mergeEntry` 中显式判断 `newer.resumeAt !== undefined`。
- **【确认｜置信度 高】**（概率低，但数据正确性问题）

---

**P2-2｜VTT 解析器遇到带序号行的标准 VTT 会产出“幽灵字幕”**
- 位置：`src/core/youtube/parse.ts:392`、`:441-444`、`:451-476`
- 代码证据：`parse.ts:469-474` 只过滤空行与 `WEBVTT/NOTE/Kind:/Language:`，纯数字序号行落入 `textLines.push(line.trim())`；而 `flush()` 只在 timing 行重置 `start/end`（455-466），下一条 timing 行进入时先 `flush()`（456），此时 `duration = end - start` 仍是上一条的（392 行判定通过）→ push 出内容为 `"2"`、时间等于上一条区间的段。
- 触发：YouTube 官方 timedtext VTT 不带序号行，**现状不触发**；`parseCaptionText`（491-505）作为通用入口解析播放器回读或外部 VTT 时才会命中。首个序号因为 `start=end=0` 不产出，从第 2 条开始逐条多出一行。
- 修复：timing 行前遇到“上一行为空且当前行纯数字”时丢弃，或把序号与 timing 行一起识别。
- **【确认｜置信度 高】（输入含序号行时必现；当前数据源不含）**

---

**P2-3｜WebDAV 地址不校验协议，明文 http 会把 Basic 凭据发出去**
- 位置：`src/core/webdavProfileModel.ts:17-19`；`src/core/sync/webdav.ts:82`、`:102-107`
- 代码证据：`normalizeWebdavServerUrl` 仅 `value.trim().replace(/\/+$/, '')`；`webdav.ts:82` 拼好 `Basic` 头，`104-106` 每次 `fetch` 都带 `Authorization: this.auth`。
- 影响：iOS 侧有 `app.json:17` `NSAllowsArbitraryLoads: false` 会拦掉 http；Android 发布包默认也会拦明文，但 dev/预览构建或系统改过的环境可直连 http → 账号密码明文过网。用户填错 `http://` 也没有任何提示。
- 修复：保存/同步前校验必须 `https://`（本地回环可豁免）并给中文提示。
- **【确认｜置信度 高】**

---

**P2-4｜APK 应用内更新下载后不校验 SHA256**
- 位置：`app/settings/more.tsx:225-265`
- 代码证据：`createDownloadResumable(release.downloadUrl, target, ...)`（240-253）→ 拿 `result.uri` 直接 `FileSystem.getContentUriAsync` + `IntentLauncher.startActivityAsync('android.intent.action.VIEW', ...)`（259-264），全程无摘要比对；而 CI 已在 release notes 输出 SHA256（`.github/workflows/mobile.yml` 的“校验值（SHA256）”步骤）。
- 影响：有 HTTPS + Android 同签名校验兜底，但下载内容完整性没有被应用自检，也无法发现半截包/被代理替换。
- 修复：从 release notes/tag 取 SHA256（或 release 资产校验文件），下载完成后用 `expo-crypto` 比对不一致则删包报错。
- **【确认｜置信度 高】**

---

**P2-5｜WebView `originWhitelist=['*']` 且 `__kiss` 桥接注入所有加载页面**
- 位置：`app/player.tsx:4949-4966`、`:5004-5033`、`:4257-4273`
- 代码证据：`originWhitelist={['*']}`（4949）+ `injectedJavaScript`（4961-4965）把 `window.__kiss`（seek/play/pause/captions/audioTrack/quality…）注入页面；导航白名单靠 `onShouldStartLoadWithRequest`（5004-5033）放行 `www.google.com`、`accounts.google.com` 等 9 个主机；`handleMessage` 按 `message.type` 分发但不校验 `event.nativeEvent.url` 来源。
- 影响：目前没有发现能直接利用的链路，但一旦白名单域内出现可被注入的内容，页面就拿到了播放控制桥。属于纵深防御缺口。
- 修复：`originWhitelist` 收紧为实际用到的 https 主机；WebView 传 `injectedJavaScriptForMainFrameOnly`；`handleMessage` 加来源 host 断言。
- **【确认｜置信度 中高】**

---

**P2-6｜`saveJson` 吞掉一切写入失败（含存储已满），缓存丢失无任何痕迹**
- 位置：`src/core/storage.ts:17-23`
- 代码证据：`catch { // Caching must never break the UI. }`，无日志、无计数。
- 影响：Android 的 SQLite 6MB 上限已被 `plugins/withAsyncStorageDbSize.js:3-4` 抬到 128MB，但 iOS 配额/磁盘满等写入失败时，译文缓存静默消失，用户只感知为“每次都要重新翻译”，排查不到原因。
- 修复：失败时 `console.warn` 一次（按 key 去重）+ 内存计数暴露给“关于/诊断”页。
- **【确认｜置信度 高】**

---

**P2-7｜`decodeEntities` 不处理十六进制实体与 astral 字符**
- 位置：`src/core/youtube/parse.ts:66-73`、`src/core/utils.ts:88-98`
- 代码证据：只有 `/&#(\d+);/g` + `String.fromCharCode`（70 行），`stripHtml` 也只解 `&quot; &#39; &lt; &gt; &amp;`。
- 影响：字幕里出现 `&#x27;`（单引号十六进制写法）会原样显示；大于 0xFFFF 的十进制实体经 `fromCharCode` 变成错乱代理对。低频但会在个别字幕轨上出现。
- 修复：加 `/&#x([0-9a-f]+);/gi` 并用 `String.fromCodePoint`。
- **【确认｜置信度 高】（触发依赖字幕源，概率低）**

---

### 用户个人新发现（2026-12-19 追加，已确认·要求修复）

> 以下 4 条为用户本人实测新发现，原始描述**原封不动**保留；均标记【用户个人新发现 · 要求修复】。AI 接手时按「待修复」处理，修复要求见各条。初判定位为静态阅读线索，实际根因以修复时验证为准。

---

**BUG-U-1｜【iOS】检查更新时发现新版本直接跳转，未先弹窗确认**
- 标记：**【用户个人新发现 · 要求修复】**　优先级：**P1**　状态：待修复
- 用户原话（原封不动）：
  > iOS 更新APP时时会自动跳转，应该点击之后，如果检测到有新的版本，才进行跳转，像安卓那样，提示我有新版本；我点击“立即更新”才进行跳转；如果点击“取消”，那就取消，如果未检测到新版本，就弹出Toast提示“当前已是最新版本”
- 初判定位：`app/settings/more.tsx:326-347` `checkForIosUpdate()`——检测到新版本后第 339 行直接 `await Linking.openURL(release.downloadUrl)`，没有任何确认弹窗；无新版本时第 336 行是 `toast.info('已是最新版本 v...')`（文案不符）。对照安卓 `checkForAndroidUpdate`（`more.tsx:280-324`）：先 `Alert.alert('发现新版本', ..., [{ text: '稍后' }, { text: '下载并安装' }])`。
- 修复要求：
  1. 点击「检查更新」后先检测；**有新版本** → 弹窗提示新版本（参考安卓「发现新版本」+ 版本号），按钮「立即更新」/「取消」；点「立即更新」才执行 `Linking.openURL(...)`，点「取消」关闭弹窗不跳转。
  2. **未检测到新版本** → Toast 文案改为「当前已是最新版本」（不加版本号后缀，按用户原话）。
  3. 顺带核对是否存在页面进入即自动检查/自动跳转的路径，若有也一并改为先检测再确认。
  4. 只改 iOS 分支的更新逻辑（`checkForIosUpdate`），不动安卓逻辑；双端代码保持可编译。
- 验收：iOS 上有新版本 → 弹窗 → 取消无跳转；立即更新 → 跳转；无新版本 → Toast「当前已是最新版本」。

---

**BUG-U-2｜【iOS】全部频道（订阅）拖动结束后闪烁一下；以及画质选「自动」后固定 360P 不自适应**（用户编号 2，含两个独立问题 2a / 2b）

- 标记：**【用户个人新发现 · 要求修复】**　优先级：**2a = P2（iOS UI）｜2b = P1（画质核心体验）**　状态：待修复
- 用户原话（原封不动）：
  > 全部频道时，就是那个订阅那里，我拖动的时候，拖动完成之后，它还会闪烁一下，iOS。
  > 现在我选择那个自动，但是它视频播放的时候，它好像并不会自动调节。一直维持在 360P。我哪怕切换其他的高画质，然后又切回自动之后，然后它又还是 360P。按理来说它应该是自适应的，就是可能根据YouTube的情况，跳转到对应的画质，而不是像现在这样设置自动之后固定在360P

**2a｜全部频道（订阅列表）拖动完成后闪烁（仅 iOS）**
- 初判定位：`app/subscriptions.tsx` 使用 Reanimated 拖拽排序：`rowStyle` 的 `opacity: dragShared.from.value === index ? 0 : 1`（`subscriptions.tsx:394-395`），拖拽结束复位 `dragShared.from` 时 opacity 恢复疑似产生一帧可见闪烁；另见 `subscriptions.tsx:74` 注释（FlatList 重排偏移）。iOS 特有（Reanimated/iOS 上 opacity 复位或列表重排帧）。
- 修复要求：拖动/松手/重排完成后行透明度、位置、阴影切换无闪烁；Android 现状不得回归；只改订阅列表相关渲染逻辑，不动排序业务规则。
- 验收：iOS 上「全部频道」上下拖动并松手（含跨多行重排）观察无闪烁。

**2b｜画质「自动」固定 360P，不随 YouTube 自适应；切高画质再切回自动仍是 360P**
- 初判定位：`app/player.tsx:1554-1568`（桥接 `playerBridgeScript` 的 `applyQuality`）：`pref === 'auto'` 时只有 `force && bridge.qualityWasFixed` 才调用 `setPlaybackQualityRange('auto','auto')` / `setPlaybackQuality('default')` / `setPlaybackQuality('auto')`，否则只 `resetQualityState()` 直接 return；`enforceQualityIfNeeded`（`player.tsx:1645-1654`）在 auto 下直接 return；切换入口 `applyQualityPref`（`player.tsx:4130+`）。需实测确认：切回 auto 是否触发了 `force`、`'default'/'auto'` 是否误把画质锁在 360P，以及页面重载/横竖屏后 auto 是否恢复自适应。
- 修复要求：选择「自动」后恢复 YouTube 自身 ABR 自适应，随网络与播放器调整画质，不得固定在 360P；「高画质」等固定档位的现有行为不回退。若某 API 调用在移动端 web 播放器上导致锁 360P，应调整调用顺序或去掉该调用。
- 验收：设为自动 → 播放中画质随 YouTube 自适应上升；高画质 → 切回自动 → 不再固定 360P；重进视频后保持自动自适应。

---

**BUG-U-3｜【iOS】播放页横屏后返回竖屏、再退回视频主页，主页仍以横屏显示（即使开了方向锁定）**
- 标记：**【用户个人新发现 · 要求修复】**　优先级：**P1**　状态：待修复
- 用户原话（原封不动）：
  > 播放视频界面，我进入横屏之后，然后再返回，就是也是退出到竖屏界面。然后我又退出到那个视频主页，然后结果它显示的是横屏的那个视频主页。只有在 iOS 有这种现象。哪怕是我是开了锁定方向
- 初判定位：`app/player.tsx:3742-3764`（`exitFullscreen` 仅 `lockAsync(PORTRAIT_UP)` 后 `setFullscreen(false)`；`handleFullscreen` 进入时 `lockAsync(LANDSCAPE)`）；`app/player.tsx:3692-3699` 卸载清理只调 `ScreenOrientation.unlockAsync()`（`app.json:6` 为 `"orientation": "default"`，iOS 所有页面都允许横屏）。横屏态退出播放页时若主页/路由容器未重新锁定竖屏，就会以横屏布局渲染主页。
- 修复要求：仅 iOS 复现；确保退出播放页（返回/手势返回/卸载）时若已锁竖屏或处于全屏态，先把方向恢复到竖屏再离开；或主页/外层容器在 iOS 上锁定竖屏。不能只靠 `unlockAsync()`。Android 行为保持现状；尊重系统方向锁定设置。
- 验收：iOS：播放页横屏全屏 → 返回竖屏 → 再退出到视频主页，主页为竖屏显示；横屏直接点返回退出到主页时主页也应为竖屏（或与进入前一致）；开/关系统方向锁定都正常。

---

**BUG-U-4｜全局点击反馈水波纹不跟手，应从手指按下位置向外扩散**
- 标记：**【用户个人新发现 · 要求修复】**　优先级：**P2**　状态：待修复
- 用户原话（原封不动）：
  > 整个软件的点击反馈的那个水波纹不跟手，应该说，按来说应该从我手指点击的那个地方开始扩散，而不是随机或者是从某一个方向开始扩散。
- 初判定位：`src/ui/app-pressable.tsx:157-188` 的 `handlePressIn`，波纹圆心取 `event.nativeEvent.locationX ?? 0` / `locationY ?? 0`（162-163 行）。RN 中 `locationX/Y` 在 iOS 上可能相对“实际命中的子视图”（如嵌套的 Text/图标）而不是 Pressable 容器自身，导致圆心偏移、看起来像随机或固定从某侧扩散；另有 `src/ui/ripple-pressable.tsx` 需一并核对是否同一实现。
- 修复要求：全应用所有 `AppPressable` / `ripple-pressable` 的波纹统一从手指按下点（相对容器左上角）为圆心扩散；用容器测量坐标（如 `onTouchStart` 的 `pageX/pageY` − 容器 `measureInWindow` 坐标，或确保事件坐标相对容器）替代不可靠的 `locationX/Y`；Android/iOS 都要准确；不改按压时长、颜色、圆角裁剪等其它交互。
- 验收：双端分别点击按钮/列表项/卡片的左上、右上、中心、边缘位置，波纹圆心均在手指落点；快速连点不残留错位波纹。

---

## 2. 优化建议

### 性能

| # | 建议 | 位置与依据 | 收益 | 成本 | 风险 |
|---|---|---|---|---|---|
| O-1 | **播放器时间回传节流**：`timeupdate`（约每 250ms 一次）直接 `report()`，叠加 900ms `setInterval`；每条消息触发 `setCurrent/setDuration/setBuffered*/setPlaying/setQuality` 等 6–8 个 setState，整页（8,815 行组件）每秒重渲染 4–5 次 | `player.tsx:961-968`、`:1023`、`:4395-4457` | 中-高：降低 JS 线程占用与掉帧，长字幕列表滚动更稳 | 低：只改桥接 `report` 的触发策略 | 低：注意保留 `seeking/ended/cue-ended` 关键事件即时上报 |
| O-2 | **拆分 `player.tsx`**（8,815 行 / 62 useState / 40 useEffect / 75 useRef）：抽 `usePlayerBridge`、`useSubtitleSession`、`useTranscriptScroll`、`usePrecisionListening` 与 `VideoStage`、`TranscriptList`、控制栏组件 | `app/player.tsx` 全文 | 高：可测性、改动半径、渲染隔离（当前任何 state 变化都整页重渲） | 高：大重构，需真机双端回归 | 中高：状态耦合多，建议先抽纯函数 + 补测试再搬 JSX |
| O-3 | **winkNLP 懒加载**：`const winkClient = winkNLP(winkModel)`（第 5 行）是模块顶层同步执行，而 expo-router 会预加载路由模块 → 冷启动即付出英文模型初始化成本 | `src/ui/sentenceSegmentation.ts:1-6`、`469`、`1462` | 中：改善冷启动首帧 | 低-中：首次切到 smart/whole 模式时再初始化（可 `require` 延迟） | 低：需保证调用方接受首帧延迟（可先显示 cue 原文） |
| O-4 | **启动清理缓存改为延迟/轻量**：`pruneExpiredCaches` 启动后立刻对 `captions/cues/ai-seg/feed/channel:first/video-meta` 全部 `multiGet` 并 `JSON.parse` 判 `at` | `app/_layout.tsx:47-61`、`src/core/storage.ts:93-128` | 中：降低启动后 IO 与内存尖峰 | 低：`InteractionManager.runAfterInteractions` 或延迟 2–3 秒执行 | 低 |
| O-5 | **滚动动画迁到原生驱动**：`animateTranscriptTo` 用 JS `requestAnimationFrame` 每帧 `scrollToOffset`；`motion.ts` 用 RN `Animated`（已是原生驱动）。项目已装 `react-native-reanimated 4.7.1` + `worklets 0.13.0`，可直接用于新动效与迁移 | `player.tsx:3287-3312`、`src/ui/motion.ts` | 中：中低端机字幕跟随更顺滑 | 中：需处理 `FlatList` 与 Reanimated 的 scroll 协同 | 中：动效改动必须真机验证（可用性 > 炫技） |
| O-6 | **标题缓存整表写盘 debounce**：每次标题翻译完成都 `saveJson('title-cache', titleCache)` 序列化最多 3000 条 | `src/core/translate/index.ts:70`、`:617` | 低-中：减少无谓大 JSON 写入 | 低：加 1–2 秒 debounce / 节流 | 低 |
| O-7 | **缓存全清改 LRU**：`analyzeEnglishText` 512 条、`cueSegmentCache` 2400 条满了一律 `clear()`，会周期性抖动重算 | `sentenceSegmentation.ts:62-63`、`:1457` | 低-中：滚动长视频时少抖动 | 低：Map 删除首键做 LRU | 低 |

### 安全

| # | 建议 | 依据 | 收益 | 成本 | 风险 |
|---|---|---|---|---|---|
| S-1 | 收紧 WebView 来源（见 P2-5） | `player.tsx:4949` | 纵深防御 | 低 | 低：需回归横屏/登录页跳转（`accounts.google.com` 等在白名单里） |
| S-2 | WebDAV 强制 https（见 P2-3） | `webdavProfileModel.ts:17-19` | 消除明文凭据路径 | 低 | 低：会影响把自建 http WebDAV 当默认的用户，需要清晰提示 |
| S-3 | APK 更新校验 SHA256（见 P2-4） | `more.tsx:225-265` | 完整性可验证 | 低-中 | 低：需确认 GitHub release notes 抓取路径稳定 |
| S-4 | `REQUEST_INSTALL_PACKAGES` 仅用于应用内更新（已在 `app.json:24-26` 声明），建议在“关于/更新”页加一句“仅用于安装 Kissly 更新包”的说明 | `app.json:24-26` | 过审/用户信任 | 低 | 无 |
| S-5 | iOS ATS `NSAllowsArbitraryLoads: false`（`app.json:17`）保持现状 ✅；`YoutubeLoginProbe` 复用了 YouTube 登录 Cookie（`youtube-login-probe.tsx:11`，`sharedCookiesEnabled` `player.tsx:4958`），隐私说明里应写明“内置浏览器复用你的 YouTube 登录态” | — | 合规清晰 | 低 | 无 |

### 结构

| # | 建议 | 依据 | 收益 | 成本 | 风险 |
|---|---|---|---|---|---|
| A-1 | 把 `handleMessage`（`4257-4470`）的业务分支抽成纯函数 `applyBridgeMessage(msg, state)`，便于单测（目前 player 相关测试只能读源码做字符串匹配） | `player.tsx:4257-4470` | 高：关键消息逻辑可回归 | 中 | 中：触碰核心播放流程，需分批验证 |
| A-2 | `translateTexts` 的引擎链抽为“候选引擎迭代器”，把冷却/熔断/跳过逻辑收进 `autoOrder.ts` 或新的 `engineHealth.ts` | `index.ts:188-235` | 中：P1-1 的修复有落点、可测 | 低 | 低 |
| A-3 | 给 `session.ts` 补一个 `stopped` 状态下的“结果仍入缓存”契约测试（见 4.1） | `session.ts:440` | 中 | 低 | 低 |

---

## 3. 核心专项

### 3.1 字幕解析

**现状（做得好的）**
- 三种源统一入口 `parseCaptionText`（`parse.ts:491-505`）：JSON → `parseJson3`，`<transcript|<timedtext` → `parseSrv3`，其余 → `parseVtt`。
- 词级时间保留：`flattenCaptionEvents` + `groupCaptionSegments`（`parse.ts:118-337`），利用 `tOffsetMs`；自适应停顿 `median + 2.2×1.4826×MAD`，约束在 550–1000ms（`44-64`）；长句阈值 120 字符、最长 10s（`32-35`）；清理 `>>` 说话人标记（`86-92`）和 `[Music]` 类非语音（`31`）；保留 `precision: 'word'|'cue'`。
- 字幕分段 `sentenceSegmentation.ts`：winkNLP 词性判断逗号是否从句边界（`107+`），译文按源句对齐切分（`619-735`），逐 cue 记忆化 `cueSegmentCache`（`1436-1460`），解决过“每 300ms 重切全部 1400 句卡死播放器”的问题（`1429-1434` 注释）。
- 测试已有：`test-subtitle-timing`、`test-sentence-segmentation`、`test-caption-fetch`。

**缺口与建议**
1. VTT 序号行缺陷（P2-2）——建议补 golden 用例（带序号、BOM、CRLF、NOTE 块、内联时间标签）。
2. 实体解码不完整（P2-7）。
3. `analysisCache`/`cueSegmentCache` 满即全清（O-7）。
4. 未发现滚动字幕/双语行内对齐相关的解析级缺陷；`smartBoundaries`、`splitAtBoundaries` 依赖 wink 词性结果，CJK 直接回退标点规则（`analyzeEnglishText` 第 27 行），行为符合设计。

### 3.2 翻译限流

**架构**：`requestGate.ts` 按引擎全局：`maxInFlight=2`、`minIntervalMs` 100–200ms（`17-27`）、429 解析 `Retry-After`（秒或 HTTP 日期，`105-117`），冷却上限 30s（`29`、`148-155`）；`withProviderGate` 排队后才启动请求超时计时（`157-180`）。调度层：`TRANSLATE_CONCURRENCY=2`（`config.ts:48`），前景 6 句 / 后台 12 句（免费）、12/18 句（AI）（`38-41`），窗口回看 15s / 前瞻 120s / 最多 40 句（`23-28`），覆盖率 90% 后后台补全（`44-45`）。AI 层：`batches()` 1600 字符 / 18 条（`ai.ts:232-250`），超时或 5xx 对半拆分、条数不匹配最多拆 3 层（`252-302`），失败重试一次（`166-227`）。

**结论**
- 单引擎限流本身正确、有 `test-request-gate` 覆盖。**真正的漏洞在多引擎降级链**：冷却不跳过（P1-1）、stop 后结果丢弃（P1-2）。
- `translateTexts` 对缺失 Key 的引擎在循环里逐个 `await getSecret`（`index.ts:205-220`），每批 4 次 Keychain 读取——低端机可忽略，属微优化。
- `LAZY_TRANSLATION_ENABLED` 等 4 个回退开关集中在 `config.ts:14-17`，建议在 `docs/` 里写明“线上出问题先翻哪个开关”。

### 3.3 时间轴同步

**链路**：`injectedJavaScript` 首次注入（`player.tsx:4961-4965`）+ `onLoadEnd` 再注入兜底（`4981-4988`）→ 桥内 `report()` 每 900ms `setInterval` 及 video 事件触发（`1023`、`961-982`）→ `postMessage` JSON → `handleMessage('time')`（`4395-4457`）更新 `progressRef`、`setCurrent`、`session.setAnchor(current)`（4412）→ `session` 1000ms 节流重建窗口（`config.ts:52`、`session.ts:543-557`）。精听：`pauseAt(target)` 在 WebView 内 16ms 轮询到点精确 `pause()` 并回传 `cue-ended`（`1726-1742`），React 侧 `runPrecisionBoundary(true)`（`4265-4273`）或 0.08s 越界兜底（`4237-4255`）。字幕滚动：`findCueIndexAt` 二分 + `measureCueTopOffset/pinCueAtTop/animateTranscriptTo`（`3243-3447`），拖动进度条时 70–360ms 合并请求（`3427-3446`）。

**观察**
- 桥接脚本的 `installPauseGuard` 会改写 `v.pause`，只允许在 `userPaused/ended/不可见` 时真正暂停（`881-901`）。这个控制力很强，若 YouTube 前端以后调整播放器 API，是首要回归点——已有 `test-player-loading-guard` 等文本检查但覆盖不到运行时。
- `yt-navigate-finish` 监听是 `document.addEventListener`（`1892`），重注入时旧监听靠 `bridge.alive` 短路，但监听器本身不 `removeEventListener`，同一文档内会累积，量小但可顺手加具名函数移除。
- 频率/渲染问题见 O-1；滚动动画 JS 帧驱动见 O-5。

### 3.4 缓存

**设计评估（良好）**
- 键空间：`cues:v4:{videoId}:{trackKey}:{source}:{target}:{providerScope}`（`cacheKey.ts:65-77`）；`providerCacheScope` 把 AI 模型、OpenAI baseUrl/model、auto 顺序与 thinking 开关都纳入（`30-63`），source/target 也在键里——换模型/换语言不会串缓存。
- TTL：字幕/译文 30 天（`config.ts:20`、`index.ts:49`），启动统一清理覆盖 7 类前缀（`_layout.tsx:47-61`）；title-cache 无 TTL 但有 3000 条硬上限（`index.ts:70`、`99-109`）。
- 写节流：会话快照 3s（`config.ts:54`）、进度回调 300ms（`56`），符合注释中的设计意图。
- 读缓存选优 `pickBestCueCache` + 自动模式可跨引擎复用完整译文（`index.ts:326-329` 注释、`cacheSelection.ts`）。

**缺口**
- 启动清理全量 `multiGet`（O-4）；`saveJson` 静默失败（P2-6）；`title-cache` 整表写盘（O-6）。
- 没有缓存体积统计/单类清理的界面入口（已有 `removeKeysByPrefixes`，`storage.ts:36-48`，和 `GLOBAL_CACHE_PREFIXES`，`cacheKeys.ts:6-14`，只差一个 size 统计函数）。

### 3.5 合规

| 项 | 现状 | 结论 |
|---|---|---|
| 凭据存储 | API Key / WebDAV 密码 → `expo-secure-store`（`secrets.ts:45-58`）；持久化剔除 webdav 密码（`store.ts:448`）；WebDAV 同步只带 `sourceLang/targetLang/learningLang` 三个字段，注释明确排除主题与凭据（`settingsSync.ts:11-18`） | ✅ 设计正确 |
| 传输 | iOS `NSAllowsArbitraryLoads:false`（`app.json:17`）；WebDAV 允许填 http（P2-3）；更新走 HTTPS 但无摘要校验（P2-4） | ⚠ 加固 |
| 权限 | 仅声明 `REQUEST_INSTALL_PACKAGES`（`app.json:24-26`），用途是应用内更新（`more.tsx:225-265`） | ⚠ 建议加用途说明 |
| 登录态 | Player 与 `YoutubeLoginProbe` 的 WebView 共享 YouTube Cookie（`player.tsx:4958`、`youtube-login-probe.tsx:11`） | ⚠ 隐私说明需披露 |
| 数据出境/第三方 | `progress.json` 上传到用户自有 WebDAV（标题/作者/进度，不加密）；`package.json` 未发现任何统计/广告 SDK | ✅ 基本合规 |
| 接口合规 | 使用 innertube 固定 Web client key（`channelVideos.ts:15-16`、`innertube.ts`）抓频道与视频信息，属非官方接口，有 ToS 与失效风险 | ⚠ 已有降级（RSS / 播放器回读 / WebView 字幕），建议持续保留 |

---

## 4. 测试缺口与新功能提案

### 4.1 测试缺口（按重要程度）

**现状**：47 个 `scripts/test-*.mjs`（纯函数/模块级断言，Node 22 直接跑 TS），CI 双端构建前执行 `typecheck + 全部 test-*.mjs`（`.github/workflows/mobile.yml`）。`player.tsx` 的 4 个测试是 `readFileSync` 后做字符串/正则匹配（`test-player-buffer.mjs:4`、`test-precision-pause.mjs:4` 等），不是行为测试。

**P1（建议下批次补）**
1. **翻译链 × 冷却门集成测试**：mock `fetch` 返回 A 引擎 429（带 `Retry-After`）→ 断言 `translateTexts` 后续 batch 不再先等 A 的冷却（直接命中 P1-1 修复）。现有 `test-request-gate.mjs` 只测单门，`test-auto-translation-order.mjs` 只测排序。
2. **`session` 停止边界**：mock `translateTexts` 延迟 3s resolve，在 0.5s 调 `stop()`，断言结果仍进缓存且不再 emit 进度。`test-auto-complete.mjs` 已能加载 `session.ts`，可扩展。
3. **VTT 边界集**：序号行、BOM、CRLF、NOTE、内联 `<00:00:01.000>`、无尾空行。当前 `test-caption-fetch.mjs`/`test-subtitle-timing.mjs` 未覆盖序号行。
4. **`progress.ts` 的 `resumeAt=0` 往返用例**（P2-1）。
5. **WebDAV 客户端**：PUT 412 冲突重试、服务端不返回 ETag 时的行为（目前无脚本直接 import `sync/index.ts`）。
6. **`handleMessage` 纯函数化后的 schema 用例**（未知 type、错 videoId、缺字段、超大 cues 数组）。

**P2**
7. 组件/渲染测试为零（无 jest/vitest）：至少给 `useFeed` 的加载/取消、`usePopoverTransition`/`useSheetTransition` 的开关竞态加测试。
8. 原生模块（Kotlin/Swift）无测试，依赖真机手测；建议在 `docs/local-debug.md` 附一份“系统翻译双端冒烟清单”。
9. `npm test` 脚本缺失（只有 CI 的 shell 循环），本地开发要手敲 `for` 循环；建议在 `package.json` 加 `"test": "node scripts/run-tests.mjs"`。

### 4.2 新功能提案

已扩展为第 5 节的完整《新功能提案库》（F-01 ~ F-24，含字幕长按取词、生词本、字幕导出、缓存面板、播放器手势等）。所有功能默认状态为「候选」，只有用户明确点名的才会转为「已确认」并开工——见 5.0 与 6.2 第 10 条。

### 4.3 建议修复顺序（Top 9）

**用户个人新发现、已要求修复（优先）：**
1. BUG-U-1 iOS 检查更新：新版本先弹窗确认（立即更新/取消），无新版 Toast「当前已是最新版本」
2. BUG-U-2b 画质「自动」固定 360P 不自适应
3. BUG-U-4 点击水波纹从手指按下点扩散（全应用）
4. BUG-U-2a iOS 全部频道（订阅）拖动结束闪烁
5. BUG-U-3 iOS 横屏退出播放页后主页仍横屏

**体检已确认（P1/P2）：**
6. P1-1 冷却跳过（改动小、直接改善限流体验）
7. P1-2 stop 后结果入缓存（改动小、止损付费额度）
8. P2-1 resumeAt=0 同步边界（改动极小）
9. P2-2 VTT 序号行（解析器健壮性）＋ P2-3 / P2-4 安全加固（WebDAV https、APK 摘要）

---

## 5. 新功能提案库

> **使用规则**：本节所有功能初始状态均为「候选」。**只有用户在对话中明确点名要做的功能，才把状态改为「已确认」并开始开发**；AI 不得擅自开工候选功能。优先级（P1/P2/P3）只代表建议顺序与价值判断，不构成开工许可。用户点名某个功能后，AI 可在此文档中把该功能状态改为「开发中」，完成后改「待验收」，用户确认后改「完成」。
>
> **产品基准**：Kissly 的主体功能已基本完善（YouTube 双语字幕翻译 + 精听学习），本节的增量功能应围绕「把学习闭环做厚」而不是重写已有能力。拿不准的交互参照 Trancy（用户手机已安装）与同类成熟产品，但不照搬，保留 Kissly 自己的视觉与取舍。

### 5.0 提案总览

| 编号 | 功能 | 分类 | 优先级 | 成本 | 主要复用点 | 状态 |
|---|---|---|---|---|---|---|
| F-01 | 字幕长按取词卡片（发音/释义/收藏/片段回播） | 词汇学习 | P1 | 中 | `Cue.tokens`、翻译链、`expo-speech`、sheet 面板、store | 候选（用户已举例，待确认开工） |
| F-02 | 生词本与复习队列 | 词汇学习 | P1 | 中 | `sentenceFavorites` 模式、store、`learning.tsx` | 候选 |
| F-03 | 字幕导出（SRT/VTT，单语/双语） | 工具 | P1 | 低 | `translatedCues`、`Cue.tokens`、`expo-file-system`、`expo-sharing` | 候选 |
| F-04 | 缓存管理面板 | 工具/设置 | P1 | 低 | `storage.ts`、`cacheKeys.ts`、`settings/more.tsx` | 候选 |
| F-05 | 引擎健康与冷却可视化 | 翻译 | P1 | 低 | `requestGate.ts`、`settings/translation.tsx` | 候选 |
| F-06 | 播放页字幕搜索与跳转 | 播放器 | P1 | 低 | `cues`、`seekTo`、transcript 列表 | 候选 |
| F-07 | 逐词高亮跟随（karaoke） | 字幕显示 | P1 | 中 | `Cue.tokens`、字幕渲染段、时间回传 | 候选 |
| F-08 | 播客 Tab 完善 | 内容板块 | P1 | 中 | `useFeed`、`feedPolicy`、history | 候选 |
| F-09 | 学习 Tab 完善（今日待学） | 学习板块 | P1 | 中 | F-02 数据模型、`sentenceFavorites`、history | 候选 |
| F-10 | A-B 片段循环复读 | 精听 | P2 | 中 | `loopSentence`、`repeatPass`、桥接 `pauseAt` | 候选 |
| F-11 | 播放器手势（长按 2× 倍速、双击快进快退） | 播放器 | P2 | 中 | `player.tsx` 手势层、桥接 `seek/play/pause` | 候选 |
| F-12 | 睡眠定时 | 播放器/播客 | P2 | 低 | 桥接 `pause()`、播放状态 | 候选 |
| F-13 | AI 详解单词（词根词缀/例句） | 词汇学习 | P2 | 中 | F-01、`ai.ts` 聊天函数、缓存 | 候选 |
| F-14 | 生词本 WebDAV 同步 | 同步 | P2 | 中 | `sync/collection.ts`、`webdav.ts`、F-02 | 候选 |
| F-15 | AI 句子切分入口补齐 | 字幕 | P2 | 低 | `aiAnalyzeSentence`、`segmentCueByChunks`、`ai-seg:v1:` 缓存 | 候选 |
| F-16 | 学习统计 | 学习板块 | P2 | 低-中 | history、`sentenceFavorites`、F-02 | 候选 |
| F-17 | 精听挖空听写（blindMode 增强） | 精听 | P2 | 中 | `blindMode`、`tokens`、subtitleOptions | 候选 |
| F-18 | 动效升级（Reanimated 4） | UI/动效 | P2 | 中 | `motion.ts`、`react-native-reanimated 4.7.1` 已装 | 候选 |
| F-19 | 生词本导出（CSV / Anki 文本） | 词汇学习 | P2 | 低 | `expo-file-system`、`expo-sharing`、F-02 | 候选 |
| F-20 | 跟读录音与回放（不含评分） | 口语 | P3 | 中 | 原生录音能力（需评估依赖） | 候选 |
| F-21 | 学习计划与本地提醒 | 学习板块 | P3 | 中 | 本地通知能力（需评估依赖） | 候选 |
| F-22 | 生词自动标记与高亮 | 词汇学习 | P3 | 中 | F-01/F-02、tokens | 候选 |
| F-23 | 平板 / 横屏 / 大屏适配增强 | 适配 | P3 | 中 | `orientation`、现有布局 | 候选 |
| F-24 | 多语言界面（i18n） | 工程 | P3 | 高 | 全量文案抽取 | 完成 |

### 5.1 P1 重点提案（详细）

---

#### F-01｜字幕长按取词卡片（用户示例：长按字幕单词 → 发音、具体翻译、收藏单词等）

**目标体验**：在播放页（视频叠加字幕层 + transcript 列表行）长按英文单词 → 底部滑出取词卡片（沿用现有 `sheetPanel` 面板风格）：
1. 单词头部：原词 + 词形还原（lemma，可选）+ 音标（美/英，数据可得时显示）+ 🔊 发音按钮（再次点击/拖动可连续朗读）。
2. 释义区：该词在**当前句语境下**的中文翻译/词义（加载态 / 错误态 / 离线文本「网络不可用」三种状态齐全）。
3. 操作区：⭐ 收藏单词（已收藏则显示实心，可取消）、▶ 重播该词片段（用 `CueToken.start/end` seek 到词并播放；无词级时间时回退整句）、「查看整句解析」（复用现有 analysis 面板 `sheetPanel === 'analysis'`）。
4. 可扩展区（预留，不在 P1 一次做完）：AI 详解（F-13）、加入句子收藏、复制单词/释义、生词高亮（F-22）。

**现状与可复用地基（已核对代码）**
- `CueToken` 结构：`{ text, start, end }`（`src/core/types.ts:189-193`）；`Cue.tokens?: CueToken[]` 仅在自动字幕（词级时间）存在，`timingPrecision: 'word' | 'cue'` 标记精度（`types.ts:195-208`）。无 tokens 的 cue-only 字幕用空格/标点切词，此时无单词语音区间。
- 视频叠加字幕在 `app/player.tsx:5698-5790`（RN 层 `<Text>`，可直接包嵌套 `Text onLongPress` 或外层 `Pressable`）；transcript 列表行在 `player.tsx:6054+`；底部面板已有 `sheetPanel` 模式与 `'analysis'` 面板（`player.tsx:7570+`）可直接仿写。
- 翻译必须走统一链路 `src/core/translate/index.ts` 的 `translateTexts()`（自带引擎链、`requestGate` 限流、缓存、重试）；**禁止**在 UI 里直接调用任何引擎/`fetch`。
- 发音：`expo-speech` 已在依赖（`app/settings/voice.tsx:68-69` 有 `Speech.stop()` + `Speech.speak()` 的用法示例）；沿用当前语音与语速设置。
- 收藏/生词持久化：`src/core/store.ts` 的 zustand store（参考 `toggleSentenceFavorite` 的写法与 `sentenceFavorites` 的持久化方式），新增独立 slice，不要让取词逻辑污染既有收藏数据结构。

**建议新增模块（便于扩展与测试）**
- `src/core/vocabulary.ts`：纯逻辑（切词、词形还原、`vocabularyKey`、增删改查、复习间隔计算），全部可被 `scripts/test-vocabulary.mjs` 断言。
- `src/core/wordLookup.ts`：`lookupWord(word, sentence, opts)` 组合「翻译链 + 缓存 + 状态」；缓存键前缀建议 `words:v1:`（按 targetLang + 归一化后的 word 生成，需登记到 `cacheKeys.ts`、`cacheExpiry.ts`、`app/_layout.tsx` 清理列表）。
- `src/ui/WordLookupSheet.tsx`：只负责渲染，props 化（`word / phonetic / meaning / loading / error / isSaved / onSpeak / onToggleSave / onReplay`），后续 F-13 只加按钮与字段。
- store 新增：`vocabulary: WordEntry[]`，建议字段：`id`、`word`、`lemma?`、`phoneticUs?`、`phoneticUk?`、`meaning`、`sentence`、`sentenceTranslation?`、`videoId`、`videoTitle?`、`tokenStart?`、`tokenEnd?`、`createdAt`、`mastery: 'new' | 'learning' | 'known'`。actions：`addVocabulary / removeVocabulary / toggleVocabulary / updateVocabulary`。

**边界与验收（Android + iOS 双端代码一致）**
- 长按只对英文单词生效；不拦截单击播放/暂停、横竖屏切换、transcript 滚动、双击手势。
- 连续长按不重复弹层；切视频/退出播放页时关闭卡片并停止发音。
- 验收：长按出现卡片 → 发音可播且不卡顿 → 译文返回并写入缓存（第二次秒出）→ 收藏后生词本可见、再次长按显示已收藏 → 重播片段跳到该词（tokens 存在时）→ 关闭卡片后播放不中断。
- 成本：中（1–2 天）｜风险：中低（面板层级、手势冲突需真机回归）。

---

#### F-02｜生词本与复习队列（学习闭环）

- **目标**：把 F-01 收藏的单词变成可复习资产。新页 `app/vocabulary.tsx`（或 `(tabs)` 子路由）：按时间/来源视频/掌握度筛选、搜索、删除；「复习」模式：先看单词回忆 → 点开看释义与例句 → 标记「认识/模糊/不认识」，按简单间隔（1/3/7/15 天）排下次到期。
- **复用**：`sentenceFavorites` 的 store 模式与列表渲染；`src/ui/components.tsx` 的列表项、`AppPressable` 水波纹、`Skeleton` 加载态；间隔计算写进 `src/core/srs.ts` 纯函数并加测试。
- **验收**：增删词、标记、到期列表正确、重启持久化、`learning.tsx` 现有内容不回归。
- 成本：中｜风险：低。

#### F-03｜字幕导出（SRT / VTT）

- **目标**：播放页菜单提供「导出字幕」：可选原文 / 译文 / 双语，生成 `.srt` 或 `.vtt` 文件并通过系统分享面板保存/发送。
- **实现**：`src/core/subtitleExport.ts` 纯函数（`toSrt(cues)` / `toVtt(cues)`，时间格式 `HH:MM:SS,mmm`，双语时原文一行译文一行）；文件写入 `expo-file-system`，分享用 `expo-sharing`（均已在依赖）；文件名 `<videoTitle>.<lang>.srt`（做字符清洗）。
- **边界**：无字幕禁用并提示；译文未完成时提示「仅导出已翻译部分」；**不导出任何受版权限制的视频本体**。
- **验收**：导出文件可被 VLC/剪映等正确读取（VTT 首行 `WEBVTT`）；双端分享拉起成功。
- 成本：低｜风险：低。

#### F-04｜缓存管理面板

- **目标**：设置「更多」页显示各类缓存占用（字幕/译文、AI 切分、feed、video-meta、title-cache、自定义词条等），支持单类清理与全部缓存清理（**不动**用户数据：历史、收藏、生词本、设置、密钥）。
- **复用**：`storage.ts` 的 `removeKeysByPrefixes`、`cacheKeys.ts` 的 `GLOBAL_CACHE_PREFIXES`（已有 `clearAllCaches`）、`settings/more.tsx` 的分组卡片样式。
- **验收**：体积数字与清理后变化一致；清理后播放/翻译自动重建缓存无报错。
- 成本：低｜风险：低。

#### F-05｜引擎健康与冷却可视化

- **目标**：配合 P1-1 修复，在设置 → 翻译引擎里显示每个引擎的状态（正常 / 冷却中 还剩 N 秒 / 未配置 Key），auto 模式展示当前生效顺序（已有 `autoFreeOrder/autoPaidOrder` 设置）；字幕加载时若发生过降级，用 toast 轻提示一次「DeepSeek 冷却中，已自动切到 Google」。
- **落点**：`requestGate.ts` 暴露 `getProviderGateSnapshot()`（只读快照，不得破坏现有 API）；`settings/translation.tsx` 展示；`translate/index.ts` 降级时上报事件。
- **验收**：模拟 429 后卡片显示冷却倒计时并自动消失；不影响正常翻译。
- 成本：低｜风险：低。

#### F-06｜播放页字幕搜索与跳转

- **目标**：播放页内搜索当前视频字幕（原文+译文关键词，不区分大小写），结果列表显示时间码与片段，点击 `seekTo(cue.start)` 并滚动定位。
- **实现**：纯函数 `searchCues(cues, query)` 放 `src/core/cueIndex.ts` 或新文件并加单测；UI 复用现有搜索框样式（首页 sticky 搜索栏的样式基准）。
- **验收**：空态/无结果/清空恢复正确；跳转后当前句高亮与滚动一致。
- 成本：低｜风险：低。

#### F-07｜逐词高亮跟随（karaoke）

- **目标**：在 `Cue.tokens` 存在且 `timingPrecision === 'word'` 时，当前句内按 `token.start/end` 给「已读 / 正在读」的词着色或下划线；cue-only 字幕自动退化为整句高亮。
- **依赖与权衡**：当前 `current` 由桥接 `report()` 提供（`timeupdate` + 900ms 定时，`player.tsx:961-982`、`:1023`）；若启用逐词高亮，需要评估 O-1 节流与高亮粒度的平衡（可在词级精度字幕下保留更密的上报，或接受 ~0.5s 粒度）。
- **验收**：时间推进高亮正确、seek 后立即校正、低端机不明显掉帧（掉帧则回退样式为整句高亮）。
- 成本：中｜风险：中（性能，必要时回退）。

#### F-08｜播客 Tab 完善

- **目标**：当前 `app/(tabs)/podcast.tsx:38-66` 只是「首页池 + duration ≥ 12min 过滤」的占位实现。补齐：顶部「继续收听」卡片（取 `history` 中带 `resumeAt` 的长视频）、频道筛选横向 chip（复用 `channelFilter` 数据源）、卡片显示时长 badge、空态/骨架屏。
- **边界与接口**：不改 `useFeed` 核心逻辑；页面层过滤/排序优先（`feedPolicy.ts` 已有纯函数与测试）。接口需求若超出，先写进文档再改 hooks。
- **验收**：列表可滚动加载更多（`loadMore` 现成）、点开进入 player 正常、与首页频道筛选互不影响。
- 成本：中｜风险：低-中。

#### F-09｜学习 Tab 完善（今日待学）

- **目标**：`app/(tabs)/learning.tsx:27-46` 目前仅展示收藏前 2 条 + 历史前 10 条。改为：顶部「今日待学」卡片（到期生词数 / 句收藏数 / 继续学习入口），下方入口卡片「生词本（F-02）」「句收藏」「学习统计（F-16）」；现有收藏/历史预览保留。
- **数据先行**：先定 `vocabulary` 与复习状态数据模型（随 F-01/F-02），再接页面，避免返工。
- **验收**：计数准确、空态友好、纯样式改动可交用户自测。
- 成本：中｜风险：低。

### 5.2 P2 提案（成熟产品常见能力，简表）

| 编号 | 功能 | 要点与落点 |
|---|---|---|
| F-10 | A-B 片段循环复读 | 任意起止点循环（现有 `loopSentence`、`repeatPass`、`precisionRange.ts` 可复用）；两个手柄/±0.2s 微调；桥接 `pauseAt`/`seekTo` 已有 |
| F-11 | 播放器手势 | 长按 2× 倍速（松开恢复）、双击左/右 10s 快退/快进；不改现有按钮；手势层加在 WebView 上层且不阻挡 WebView 交互区域，双端真机回归 |
| F-12 | 睡眠定时 | 5/10/15/30 分钟或「播完当前视频」，到点经桥接 `pause()`；入口放播放页/播客页菜单 |
| F-13 | AI 详解单词 | 复用 F-01 卡片 + `src/core/translate/ai.ts` 的聊天调用与统一限流/缓存；无 AI Key 时按钮降级为提示；输出词根词缀、2 个例句、常见搭配 |
| F-14 | 生词本 WebDAV 同步 | 沿用 `sync/collection.ts` 的并集 + 删除标记模式；`progress.json` 同级的 `vocabulary.json`；补 merge 单测；默认关闭，随 WebDAV 设置开启 |
| F-15 | AI 句子切分入口补齐 | 核对 `settings.subtitle.sentenceMode === 'ai'` 的 UI 触发链路是否打通；底层 `aiAnalyzeSentence`（`ai.ts:468`）、`segmentCueByChunks`（`sentenceSegmentation.ts:1481`）、`ai-seg:v1:` 缓存与清理规则（`_layout.tsx:52`）已存在 |
| F-16 | 学习统计 | 连续学习天数、今日词汇/句数、每周学习时长；数据来自 `history` 与 `vocabulary`，纯统计函数可单测 |
| F-17 | 精听挖空听写 | 在 `blindMode` 基础上对当前句挖空生词/关键词（挖空规则纯函数 + 测试）；错了高亮提示；不影响现有精听流程 |
| F-18 | 动效升级（Reanimated 4） | `react-native-reanimated 4.7.1` + `worklets 0.13.0` 已装：当前字幕句切换淡入/上移、Tab 切换过渡、卡片展开；`motion.ts` 已有可复用弹层/弹窗 hook；单次只做一个动效，卡顿即回退 |
| F-19 | 生词本导出 | 导出 CSV 或 Anki 可导入文本，经系统分享发送；纯函数生成内容并单测 |

### 5.3 P3 远期提案（需先调研/确认依赖与合规）

- **F-20 跟读录音与回放**：先只做「录音 → 回放自己」；评分/ASR 后续评估。需要新增录音权限与原生能力，双端都要处理权限被拒状态。
- **F-21 学习计划与本地提醒**：每日目标（词数/句数）+ 本地通知（需评估 Expo 通知模块/权限）。
- **F-22 生词自动标记与高亮**：字幕/transcript 中高亮生词本里的词（依托 `Cue.tokens` 切词）；阅读负担重时需提供开关。
- **F-23 平板 / 横屏 / 大屏适配增强**：列表双列、字幕字号上限、折叠屏；先做真机截图盘点再动。
- **F-24 多语言界面（i18n）**：文案全量抽取，成本高，非近期目标。

### 5.4 新功能通用实施规范（所有 F-xx 适用）

1. **先定义再写码**：开工前把「用户场景 / 入口 / 落点文件 / 验收标准 / 不做什么」写进进度看板或提交说明。
2. **复用优先**：先搜 `src/ui` 现有组件（`AppPressable`、`ripple-pressable`、`app-toast`、`app-alert`、`Skeleton`、`weight-picker`、`VideoCard`/`VideoListCard` 等）与 `src/core` 现有工具；同类功能抽共享模块，不得复制粘贴第二套实现。查词/翻译只走 `src/core/translate/index.ts`；同步只走 `src/core/sync`；缓存只走 `storage.ts + cacheKeys.ts + cacheExpiry.ts`。
3. **界面风格一致**：颜色/圆角/间距只取 `useAppTheme()`（`src/ui/theme.ts`）与 `src/tokens.ts`；沿用现有圆角 surface 分组、`radiusStyle`、底部面板与 toast 风格；不引入新 UI 库、新字体、新图标集（图标优先 `player-icons.tsx`/`PopIcon`/`@expo/vector-icons`）。
4. **状态完整**：加载态（骨架或 ActivityIndicator）、空态（一句话说明 + 行动按钮）、错误态（可重试）、离线态（可读缓存或明确提示）；操作反馈用现有 toast。
5. **新设置项**：`src/core/types.ts` → `src/core/defaults.ts` → `settingsNormalize.ts`（边界/默认）→ 需要时 `settingsMigration.ts`、`settingsSync.ts` → `app/settings/*` 控件。
6. **新持久化数据**：store slice + actions + 单测（若有 merge/迁移逻辑必须写测试）；确认 `partialize` 不会把敏感字段落盘。
7. **新缓存**：登记 `cacheKeys.ts` 前缀 + `cacheExpiry.ts` TTL 规则 + `app/_layout.tsx` 启动清理列表 + 单测。
8. **新同步**：沿用 `sync/collection.ts` 的 `mergeCollection` 模式（并集 + tombstone），补齐冲突测试；默认关闭，走设置的 WebDAV 开关。
9. **双端**：`Platform.OS` 差异显式写出；iOS 无返回键（提供页面返回），Android 处理物理返回键（`BackHandler` 或路由默认）；安全区、键盘避让、横竖屏均需检查。
10. **验收与提交**：`npx tsc --noEmit` + 全部 `test-*.mjs` + 新增单测；涉及交互的功能做 Android 真机实测（iOS 按 6.6 说明）；**纯样式改动可交用户自测**。每个功能至少一个独立 commit（`feat(scope): 中文摘要`），并更新 7.1 进度看板。

---

## 6. AI 持续开发协作规范（必读）

本节是用户对接下来长时间（可能 10+ 小时）持续 AI 开发的明确要求与工作约定。**每次开工先读完本节；与其它说明冲突时，以本节为准。**

### 6.1 角色与成熟产品思维

- 你是在维护一款**已上线、有真实用户的成熟产品**：每个改动都要按「可发布」标准执行——用户路径最短、状态完整、视觉一致、可回退。
- **拿不准就参考成熟产品**：
  - **Trancy**（用户手机上已安装，可在对话中请用户提供截图或描述）：字幕交互、查词卡片、精听/学习模式的信息架构可重点参考。
  - 其它对标：YouTube 官方 App（播放器手势、字幕/音轨菜单）、Anki（复习队列与间隔）、欧路/有道（取词卡片结构）、小宇宙 / Apple Podcasts（播客续播、睡眠定时）。
  - 参考的是**交互范式与信息架构**，不是像素级照抄，更不要复制其品牌文案/素材/实现。允许并有意识地保留 Kissly 自己的差异点，并在提交/交付说明里写一句「参考了 X 的 Y，我们的差异是 Z」。
- **不为了做而做**：先问「解决什么场景、怎么验收」，再写代码；能复用就不新造轮子。
- 事实与推断分开写，不确定就标明「待确认」，不编造接口/行号/测试结果。

### 6.2 硬性规则（用户明确要求，违反即需返工）

1. **双端兼容**：Kissly 的开发与 bug 修复必须**同时兼容 Android 和 iOS**。只用跨端 API；平台差异显式处理（`Platform.OS === 'ios' ? ... : ...`）；涉及原生能力（模块 `modules/kissly-system-translate`、`app.json` 权限、iOS ATS、安全区、返回键）两端都要检查。本机若只能跑 Android 真机，iOS 侧以代码走查 + 类型检查 + 共享逻辑单测保证，并在交付说明写明「iOS 未真机验证」。
2. **最小改动**：修复指定 bug 时**只改相关代码，不改动未提及的其他业务逻辑**；不顺手重构/格式化/改文案/动无关文件；必要但超出范围的发现写进进度看板「备注」，不擅自实施。
3. **真机只测相关**：真机修 bug 时**只测试相关功能，不打开无关界面**（例如修字幕翻译就进 `player` 看字幕，不点进设置/首页/我的）。
4. **热更新监控**：开发会话期间**至少每 5 分钟检测一次热更新服务（Metro）或真机连接是否中断、是否报错**（可按更严格的 1 分钟执行）；发现中断立即按 6.4/6.5 恢复并记录。检测项见 6.4「健康检查」。
5. **三次无效果必须记录**：真机调试某项测试连续 **3 次无效果** → 停止同一路径的重复尝试，完整记录现象、命令、日志/截图路径与已尝试假设；在阶段收尾时**整理成《真人实测任务单》文档（模板见 7.3，文件名 `mobile/docs/human-test-<YYYYMMDD-HHmm>.md`）**，写清测试方法，交给真人实测。
6. **允许真机实测**：所有功能除了跑断言/单元测试之外，**有必要时都可以也应当做真机实测**（真机能验证的交互/性能/兼容问题不要只看断言）。例外：纯样式改动（不涉及业务逻辑）默认由用户自行测试，无需助手代测；是否代测以用户当次指令为准。
7. **风格一致**：新界面/新弹层/新卡片一律维持项目现有视觉风格（`src/tokens.ts`、`src/ui/theme.ts`、`radiusStyle`、`AppPressable` 水波纹、PopIcon/player-icons、圆角 surface 分组、toast/alert 样式）；不引入新的视觉体系。
8. **代码复用**：涉及相同内容的功能必须复用共享模块/组件/工具（例如查词走统一 `wordLookup` + 翻译链，不直接 fetch；列表卡片用 `VideoCard`/`VideoListCard`；弹层走统一 sheet 模式；同步走 `sync/collection.ts`）；发现重复逻辑抽公共函数并补单测。
9. **成熟产品思维 + 参考 Trancy/大厂产品**（见 6.1），不照抄、可有自己的理解与差异。
10. **开工边界**：AI 只能修第 1 节的 Bug/优化项和开发第 5 节中**被用户明确点名**（状态改为「已确认」）的新功能；候选功能不得擅自开工；需要扩大改动范围时先在进度看板/回复中提出等确认。
11. **Git 纪律**：只在 `dev1219` 分支开发与提交；不推送远程、不改写历史、不 force push（除非用户明确要求）；**不 commit 与当前任务无关的已有改动**（例如工作区里用户自己的 `mobile/docs/local-debug.md` 未提交修改）；不提交密钥/cookie/keystore/`.env`；不删除用户文件。**无论 Bug 修复、新功能还是优化项，每一处改动都必须有 Git 提交，且 commit 标题与正文必须写明对应编号（如 `BUG-U-1` / `BUG-P1-1` / `F-01` / `O-1` / `A-1`），便于后期按编号定位与回滚——详见 6.7。**
12. **安全与隐私**：日志/文档/提交里不出现 API Key、WebDAV 密码、Cookie；不把 debug 包当发布包；不引入第三方统计/广告 SDK。

### 6.3 每轮迭代 SOP（按序执行）

- **Step 0　环境与状态检查（开工时 + 每 5 分钟心跳）**
  ```powershell
  cd C:\Users\KNNY\Desktop\Code\Kissly
  git branch --show-current            # 期望 dev1219
  git status --short                   # 了解工作区；不要覆盖无关改动
  git log --oneline -5
  adb devices -l                       # 手机在线
  curl.exe -s http://127.0.0.1:8081/status   # 期望 packager-status:running
  adb reverse --list                   # 含 tcp:8081
  ```
- **Step 1　选任务**：优先级——用户当次指定 > P1 Bug（P1-1、P1-2）> 已确认的新功能 > P2 Bug/优化。**一次只做一个主题**，先写 3–5 条 todo。
- **Step 2　读证据与计划**：读相关文件与行号 → 列出「要改的文件清单（尽量少）」→ 更新 7.1 进度看板状态为「开发中」。
- **Step 3　实现**：按最小改动原则；同步补纯逻辑与新单测（脚本命名 `scripts/test-<topic>.mjs`）。
- **Step 4　静态验证（必做）**：`npx tsc --noEmit` + 全部 `scripts/test-*.mjs`（命令见 7.2）。失败就修到绿，不带病提交。
- **Step 5　真机验证（按需/相关页面）**：只打开相关界面；截图/logs/CDP 留证（见 6.4/6.6）。改到 `playerBridgeScript` 必须 `node scripts/dev/cdp.mjs reload`。
- **Step 6　提交（强制）**：`git add <只加本次相关文件>`；`git commit -m "<type>(<scope>): <编号> <中文摘要>"`（标题必须带 `BUG-xx` / `F-xx` / `O-x` / `A-x` 编号，正文写关联/改动/验证/回退，格式见 6.7）；把提交号填入 7.1 进度看板并更新状态，看板更新一并提交。
- **Step 7　交付回复**：结论先行 → 改动点（文件:行）→ 验证结果（命令与状态：已通过/失败已修复/未执行及原因）→ 未验证项 → 回退方式。

### 6.4 热更新与真机命令速查（Windows PowerShell）

> 脚本 `scripts/dev/device.sh` 是 bash 脚本：本机有 Git Bash 时用 `bash scripts/dev/device.sh <cmd>`；没有 bash 时用下表等价的 adb 命令。详见 `docs/local-debug.md`。

**热更新启动 / 恢复**
```powershell
cd C:\Users\KNNY\Desktop\Code\Kissly
npx expo start --port 8081          # 不要设置 CI=1；长时任务用后台运行
adb reverse tcp:8081 tcp:8081
adb shell am start -n com.knny.kisssubtitle/.MainActivity
```
- 改了 `app/*.tsx`、`src/**/*.ts`：Metro 自动重打包 + Fast Refresh（首次 10–15s，之后通常 100ms 内）。
- 改了 `playerBridgeScript`（WebView 注入脚本）：Fast Refresh 不生效，需重载 WebView：
  ```powershell
  bash scripts/dev/device.sh forward
  node scripts/dev/cdp.mjs reload
  ```
- 改了原生代码 / `app.json` / `plugins/`：需要重新构建 debug 包（`npx expo run:android --device <序列号> --no-bundler`，或按 `docs/local-debug.md` 第 2 节）。

**健康检查（至少每 5 分钟一次，推荐每 1 分钟）**
```powershell
# 1) Metro 存活：期望输出 packager-status:running
curl.exe -s --max-time 5 http://127.0.0.1:8081/status
# 2) 设备与端口转发
adb devices -l
adb reverse --list        # 期望含 tcp:8081
# 3) 最近日志有无热更新/加载/崩溃错误（无输出即健康）
adb logcat -d -t 200 | Select-String -Pattern 'Unable to load script|Could not connect to development server|FATAL EXCEPTION|ReactNativeJS.*(Error|Warning)|Invariant Violation|RedBox'
# 4) 可选：截图确认不是红屏（把 png 交给能读图的模型查看）
adb exec-out screencap -p > "$env:TEMP\kissly-health.png"
```
**常见故障恢复**
| 现象 | 处理 |
|---|---|
| Metro 进程退出 / status 非 running | 在 `mobile` 重新 `npx expo start --port 8081`（后台运行），再 `adb reverse tcp:8081 tcp:8081` |
| 手机红屏 `Unable to load script` | 先确认 Metro 在跑 + reverse 存在 → `bash scripts/dev/device.sh reload`（force-stop 重启 App） |
| 改了 bridge 不生效 | `bash scripts/dev/device.sh forward` → `node scripts/dev/cdp.mjs reload` |
| `adb devices` 为空 | 换线/重插、确认 USB 调试开；连续 3 次无效按规则 5 记录并转人工 |
| 原生改动未生效 | 重新构建 debug 包（见 `docs/local-debug.md` 第 2 节） |

**真机常用操作**
```powershell
bash scripts/dev/device.sh screenshot "$env:TEMP\screen.png"
bash scripts/dev/device.sh tap 500 1200
bash scripts/dev/device.sh logs 400
bash scripts/dev/device.sh reload
bash scripts/dev/device.sh open "player?videoId=4i4TqW9LR2Q"
node scripts/dev/cdp.mjs eval "(()=>{const v=document.querySelector('#movie_player video');return JSON.stringify({paused:v.paused,ct:v.currentTime})})()" --match youtube.com/watch
```
（无 bash 时等价：`adb exec-out screencap -p > screen.png`、`adb shell input tap x y`、`adb logcat -d -t 400`。）

### 6.5 长会话容错与恢复（10+ 小时不中断）

1. **状态落盘是防断线的核心**：每完成一个小任务立刻 commit；7.1 节进度看板是唯一事实来源，**每轮都要更新**。任何新会话/上下文丢失后，只需读：7.1 进度看板 → `git log --oneline -10` → `git diff HEAD~1` → 本节，即可无损接续。
2. **心跳循环**：每完成一个步骤或每 5 分钟（取更短者）执行 6.4 健康检查；心跳结果异常时才在进度看板备注（正常不必刷屏）。
3. **故障分级处理**：
   - 命令失败：读错误信息 → 针对性修复重试（同一问题最多 3 次，符合规则 5）。
   - Metro/热更新中断：按 6.4 恢复（一次重启 + reverse + reload）；若 3 次恢复无效 → 记录并切换「纯代码 + 单测」模式（仍可继续 `tsc`/`test-*.mjs` 能覆盖的任务），在交付回复中明确告知需要用户人工恢复 Metro；不要原地空转等待。
   - 真机离线：继续不依赖真机的任务（逻辑/单测/审读），下次心跳重试 `adb devices`；3 次失败写入真人实测任务单。
   - 需求不清/需要决策：写入进度看板「待确认」，跳到下一个独立任务，不空等、不猜着做大改。
4. **禁止动作**：为了让测试变绿而删改既有断言；为省事跳过 `tsc`；新增 `any`/`@ts-ignore`（除非有注释说明且经用户同意）；在 `dev` 或其它分支提交；提交与任务无关的脏文件；把半成品留成无法编译的状态。
5. **周期体检**：每完成 3 个任务或每 1 小时，跑一次全量 `npx tsc --noEmit` + 全部 `test-*.mjs` + 截图确认 App 没红屏；结果记入进度看板。
6. **遇到大改动**：先拆成 2–3 个可独立编译/验证的小步，每步一提交；任何一步「修改后旧功能坏了」立即 `git checkout -- <file>` 回退该文件再定位，不叠加猜测。

### 6.6 真机测试规范与双端兼容

- **只测相关页面**（规则 3）：测试路径写在任务备注里，例如「F-01：进 player → 长按字幕单词 → 卡片 → 收藏 → 退出播放器」。不要顺手点开设置、首页、我的等无关界面。
- **证据**：每个真机验证至少留一张截图（或 cdp eval 输出）与必要日志片段，路径写进进度看板备注。
- **双端**：
  - 本机可测 Android（`adb` + debug 包）；iOS 无法在本 Windows 环境真机验证。
  - iOS 兼容检查清单：无 `Platform.OS` 未覆盖分支；无 Android-only API（`BackHandler`、`ToastAndroid`、`IntentLauncher` 等需 `Platform.OS === 'android'` 守卫）；安全区（`SafeAreaView`/`useSafeAreaInsets`）正常；`expo-secure-store`、`expo-file-system`、`expo-speech` 等 Expo 模块双端支持；iOS 上 `Speech`/分享/文件选择行为差异；提交说明注明「iOS 未真机验证」。
  - 有条件（macOS / CI）时应跑 iOS 构建。
- **三次无效规则**：同一测试/同一个 bug 的真机验证连续 3 次没有预期效果 → 记录（时间、设备、操作步骤、每条命令与输出/截图路径、已经试过的原因假设）→ 停止该路径，把剩余问题写进《真人实测任务单》（7.3 模板，文件 `mobile/docs/human-test-<YYYYMMDD-HHmm>.md`）→ 继续其他任务，最后在交付回复中汇总文档路径。
- **收尾**：测试完把 App 恢复竖屏/退出全屏/关闭弹层；不要在手机上留下测试用脏数据（非必要不新增测试账号数据）。

### 6.7 Git 分支与提交规范

- 分支：`dev1219`（已创建，基于 `dev@0e61bd3e`）。**AI 所有开发/文档提交都在此分支**；不要切回 `dev` 提交，不要 push（除非用户明确要求）。
- **每次任务必须有 Git 提交（强制，用户明确要求）**：无论是**修复 Bug**（`BUG-U-x` / `P1-x` / `P2-x`）、**新增功能**（`F-xx`）、**优化项**（`O-x` / `A-x`），还是文档/测试改动，完成后都必须在 `dev1219` 上提交；禁止只改文件不提交；禁止把多个无关任务揉进同一个 commit（一个任务 = 一个或多个可独立回退的小提交）。提交记录就是后期「改错了要改回来」的定位依据。
- **Commit 标题必须写明编号**（用户明确要求，方便按编号搜索与回滚）：
  - 格式：`<type>(<scope>): <编号> <中文摘要>`；涉及多个编号用逗号并列。
  - 示例：
    - `fix(player): BUG-U-2b 自动画质不再固定 360P`
    - `fix(settings): BUG-U-1 iOS 检查更新改为弹窗确认，无新版 Toast「当前已是最新版本」`
    - `fix(ui): BUG-U-4 水波纹从手指按下点扩散`
    - `fix(player): BUG-U-3 iOS 横屏退出后主页方向恢复竖屏`
    - `fix(subscriptions): BUG-U-2a iOS 全部频道拖动结束不再闪烁`
    - `fix(translate): BUG-P1-1 自动链跳过冷却中的引擎`
    - `feat(vocab): F-01 字幕长按取词卡片`
    - `perf(player): O-1 播放器时间回传节流`
    - `refactor(player): A-1 handleMessage 抽纯函数`
    - `test(translate): 补充冷却链集成测试（BUG-P1-1）`
  - 没有对应编号的杂项才用 `chore(...)`，并在正文写明原因。
  - 编号必须与本文档 1 / 2 / 5 / 7.1 节中的编号一致，不得自造新编号（新增项先写进 7.1 看板再开工）。
- **Commit 正文写清四件事**（`-m` 写多段即可）：
  ```
  <type>(<scope>): <编号> <中文摘要>

  关联：BUG-U-2b（用户个人新发现）
  改动：<关键文件:行> — <一句话>
  验证：tsc 通过；全部 test-*.mjs 通过；真机验证（页面/截图路径）或「iOS 未真机验证」
  回退：git revert <本次提交哈希>（或 git checkout <上一提交> -- <file>）
  ```
- **可检索**：任何编号都能用 `git log --oneline --grep="BUG-U-2b"` 或 `git log --oneline --grep="F-01"` 秒查；`git show <hash>` 可看本次全部改动。
- **提交后登记**：把 commit hash 填入 7.1 进度看板对应行的「提交」列，并把状态改为「待验收/待真机验收/完成」（看板更新随本次提交或紧邻的下一次文档提交落库）。
- **提交前自检**：`git diff --cached --stat` 只包含本任务相关文件；`git status --short` 中用户自己的未提交改动（如 `mobile/docs/local-debug.md`）绝不能被 `git add`；`git branch --show-current` 必须是 `dev1219`。
- 常用 type：`feat` 新功能｜`fix` 修 Bug｜`perf` 性能优化｜`refactor` 结构优化｜`style` 纯样式｜`test` 测试｜`docs` 文档｜`chore` 杂项。
- 常用 scope：`player` `translate` `subtitle` `sync` `home` `channel` `subscriptions` `settings` `learning` `podcast` `ui` `vocab` `build` `docs`。
- 每次 commit 只包含本任务相关文件：`git add <file1> <file2>`（不要 `git add -A`，除非确认工作区只有你的改动）。
- 不跟踪：密钥、`.env`、keystore、导出的 cookie、`android/` 下构建产物（按仓库既有 `.gitignore`）。

### 6.8 交付回复格式（每次结束前检查）

1. **结论先行**：做了什么 / 状态（完成 / 部分 / 被阻塞）。
2. **改动点**：文件 + 行号 + 一句话。
3. **验证结果**：命令 + 状态（已通过 / 失败已修复 / 未执行 + 原因）；真机验证写明设备、页面、截图路径。
4. **未验证项**：如「iOS 未真机验证」。
5. **回退方式**：`git checkout <hash> -- <file>` 或 `git revert <hash>`。
6. **下一步建议**：只提 1 条。

---

## 7. 参考手册与记录模板

### 7.1 进度看板（活文档：AI 每轮必须更新）

> 状态取值：待修复 / 待确认 / 已确认 / 开发中 / 待真机验收 / 完成 / 已跳过（附原因）。开工第一步与收尾各更新一次。

| 编号 | 任务 | 类型 | 优先级 | 状态 | 提交 | 验证 | 备注 |
|---|---|---|---|---|---|---|---|
| BUG-U-1 | 【iOS】更新检测：有新版本先弹窗确认（立即更新/取消），无新版 Toast「当前已是最新版本」 | Bug（用户新发现） | P1 | 待真机验收 | 5d742f25 | tsc + 47 tests 通过；iOS 未真机验证 | 用户要求修复；`more.tsx` `checkForIosUpdate`；已核对无自动检查/自动跳转路径 |
| BUG-U-2a | 【iOS】全部频道（订阅）拖动结束闪烁 | Bug（用户新发现） | P2 | 待真机验收 | 9d99efe9 | tsc + 49 tests 通过；Android 真机连续拖拽实时截图渲染正确；iOS 未真机验证 | 根因：松手先在 JS 复位共享值，UI 线程按旧顺序露旧位置一帧再跳到新顺序；改为提交后 useLayoutEffect 归位 |
| BUG-U-2b | 画质「自动」固定 360P 不自适应 | Bug（用户新发现） | P1 | 待真机验收 | 8d482f60 | tsc + 48 tests 通过；Android 真机 CDP 实测自动档 720P→1080P、固定切回自动不回 360P；iOS 未真机验证 | 根因：YouTube 移动网页 auto 在 WebView 中恒为 360P，且旧重置序列调用 `setPlaybackQuality('default')` 会锁 360P；改为桥接自适应控制器 |
| BUG-U-3 | 【iOS】横屏退出播放页后视频主页仍为横屏 | Bug（用户新发现） | P1 | 待真机验收 | 0bba6ad2 | tsc + 50 tests 通过；Android 真机回归：全屏横屏→返回竖屏→回主页仍竖屏；iOS 未真机验证 | 根因：卸载时 `unlockAsync` 让 iOS 跟随设备方向；iOS 卸载/返回前显式 `lockAsync(PORTRAIT_UP)`，新增 `leavePlayer()` 与 `test-player-orientation.mjs` |
| BUG-U-4 | 点击水波纹不从手指按下点扩散 | Bug（用户新发现） | P2 | 待真机验收 | 0c4f8c96 | tsc + 49 tests 通过；Android 真机左右落点 160ms 截图验证通过；iOS 未真机验证 | 根因：iOS locationX/Y 相对命中的子视图；改为 pageX/pageY − measureInWindow，`rippleGeometry.ts` |
| BUG-P1-1 | 自动链跳过冷却中的引擎 | Bug | P1 | 待真机验收 | 3d350059 | tsc + 51 tests 通过（含新增 test-translate-cooldown-skip 集成断言） | `requestGate.ts` 新增 `isProviderCoolingDown` / `providerCooldownRemainingMs`；`translate/index.ts` 跳过冷却引擎，全部冷却时等最早恢复的 |
| BUG-P1-2 | `session.stop()` 后在途结果入缓存 | Bug | P1 | 待真机验收 | 49a7d4e2 | tsc + 52 tests 通过（新增 test-session-stop-cache） | `session.ts` runTask：返回后先 applyResult，stopped 时 flush 后退出，仅跳过 emitProgress/pump/重试 |
| BUG-P2-1 | resumeAt=0 同步回退 | Bug | P2 | 待真机验收 | 909f6979 | tsc + 52 tests 通过（test-progress-sync 新增 3 项 resumeAt=0 断言） | `progress.ts` 新增 `nonNegative`（0 合法、负值/缺失仍回退）；`mergeEntry` 显式 `!== undefined` 判断 |
| BUG-P2-2 | VTT 序号行幽灵字幕 | Bug | P2 | 待真机验收 | 6212285e | tsc + 53 tests 通过（新增 test-vtt-parse 5 项：序号行/BOM+CRLF+NOTE/无尾空行/内联标签/正文纯数字） | `parse.ts` parseVtt：跳过紧邻 timing 行的纯数字 cue 序号；flush 后清零 start/end 防 NOTE 正文复用旧时间；剥离 BOM |
| BUG-P2-3 | WebDAV 强制 https 校验 | Bug/安全 | P2 | 待真机验收 | a0609b3a | tsc + 53 tests 通过（test-webdav-profiles 新增 https/回环/保存入口校验 2 项） | `webdavProfileModel.ts` 新增 `webdavServerUrlError`（仅 https，localhost/127.0.0.1/::1 豁免，中文提示）；`WebdavClient` 构造与 `webdav.tsx persist()` 双入口拦截 |
| BUG-P2-4 | APK 更新校验 SHA256 | Bug/安全 | P2 | 待真机验收 | 19697b24 | tsc + 54 tests 通过（新增 test-update-integrity：标准向量/分片流式/Base64/提取校验值/链路断言） | `sha256.ts` 纯 JS 增量 SHA256 + `extractApkSha256`；`updateIntegrity.ts` 分片读取校验；`more.tsx` 从 API digest/release notes 取校验值，下载后校验、不一致删包报错（未引入原生依赖，无需重编译；未真机触发真实 APK 下载） |
| BUG-P2-5 | WebView 来源收紧 + bridge 来源校验 | Bug/安全 | P2 | 待真机验收 | ee4e35f7 | tsc + 55 tests 通过（新增 test-player-webview-hardening 5 项：白名单 origin/主框架注入/来源校验在分发前/导航复用/URL 放行与拒绝用例）；Android 真机播放 jNQXAC9IVRw 进度 0:03→0:15→结束，字幕与翻译正常；iOS 未真机验证 | 抽出 `WATCH_ALLOWED_HOSTS`/`WATCH_ORIGIN_WHITELIST`/`allowedWatchHost`；`originWhitelist` 收紧为白名单 https 来源并开启 `injectedJavaScriptForMainFrameOnly`；`handleMessage` 在消息分发前校验 `nativeEvent.url` 主机；`onShouldStartLoadWithRequest` 复用同一白名单 |
| BUG-P2-6 | `saveJson` 失败记录 | Bug | P2 | 待真机验收 | aa8ed8d5 | tsc + 56 tests 通过（新增 test-storage-write-failure 3 项：失败不抛/按 key 计数/只告警一次/恢复写入/关于页接线）；Android 真机打开关于页正常；iOS 未真机验证 | `storage.ts` 新增 `recordStorageWriteFailure`/`getStorageWriteFailureStats`/`resetStorageWriteFailureStats`，`saveJson` 失败按 key 累计并仅 `console.warn` 一次；`about.tsx` 聚焦时读取统计，有失败时显示「诊断」卡片 |
| BUG-P2-7 | 实体解码补全（hex / astral） | Bug | P2 | 待真机验收 | 8b8ba392 | tsc + 57 tests 通过（新增 test-html-entities 5 项：hex/astral/非法码点保留/单次解码不二次解码/VTT 正文实体）；逻辑层纯函数，未单独真机触发含实体字幕；iOS 未真机验证 | `utils.ts` 新增 `decodeHtmlEntities`（命名实体 + 十进制/十六进制数字实体，`String.fromCodePoint`，非法/孤立代理码点保留原文，`&amp;` 最后单次解码）并由 `stripHtml` 调用；`parse.ts` `decodeEntities` 移除 `fromCharCode` 逻辑 |
| OPT-O1 | 播放器时间回传节流 | 性能 | P2 | 待真机验收 | 7a61ded6 | tsc + 58 tests 通过（新增 test-player-time-throttle 3 项：850ms 节流与 force 行为/事件分类无裸 report()/RN 去重守卫）；Android 真机播放、暂停立即停住、恢复 1 秒内推进正常；iOS 未真机验证 | 桥 `report(force)` 非强制 850ms 节流（timeupdate/心跳共用 `lastReportAt`），关键事件与用户操作延时全部 `force=true`；RN time 消息逐字段比对后仅变化时 setState |
| OPT-O2 | 拆分 player.tsx | 性能/结构 | P2 | 完成（11 批） | 2094fcd0 / 261122b1 / 17ca6b3a / 48572e61 / cb101711 / fc74a970 / 902ea2c3 / 6ca16a18 / 3e054452 / 3578d880 / b6a694d6 | tsc + 68 tests 通过；player.tsx 8349→约 6458 行；第 7 批抽离 `usePlayerControls.ts`（控制栏显隐动画/活动计数/自动隐藏）；第 8 批抽离 `usePlayerSleepTimer.ts`（睡眠定时状态/倒计时/到点暂停/切视频重置），并移除第 7 批遗留的重复控制栏自动隐藏 effect；第 9 批抽离 `useSubtitleExport.ts`（SRT/VTT/PDF 导出状态、系统分享与打印）；第 10 批抽离 `useCueSearch.ts`（字幕搜索查询与视频切换重置）；第 11 批抽离 `useWordLookup.ts`（长按取词卡片、词典查询、生词保存、AI 详解与例句重播）；Android 真机冷启动深链进入播放页双语字幕与画面正常、无 JS/崩溃报错；iOS 未真机验证；剩余精听/字幕滚动状态机与播放页 JSX 紧耦合，保留内联以控回归风险 | 第 1 批 WebView 注入脚本迁至 `playerWebScript.ts`；第 2 批 `playerStyles.ts`、`playerChrome.tsx`、`playerSheets.tsx`、`playerHelpers.ts`；第 3 批 `usePlayerBuffering.ts`、`useSheetPanelTransition.ts`；第 4 批 `playerRuntime.tsx`；第 5 批 `VideoStage.tsx`；第 6 批 `TranscriptList.tsx`；第 7 批 `usePlayerControls.ts`；第 8 批 `usePlayerSleepTimer.ts`；第 9 批 `useSubtitleExport.ts`；第 10 批 `useCueSearch.ts`；第 11 批 `useWordLookup.ts` |
| OPT-S1 | 收紧 WebView 来源 | 安全 | P2 | 完成 | ee4e35f7 | 见 BUG-P2-5 | 已由 BUG-P2-5 覆盖 |
| OPT-S2 | WebDAV 强制 https | 安全 | P2 | 完成 | a0609b3a | 见 BUG-P2-3 | 已由 BUG-P2-3 覆盖 |
| OPT-S3 | APK 更新校验 SHA256 | 安全 | P2 | 完成 | 19697b24 | 见 BUG-P2-4 | 已由 BUG-P2-4 覆盖 |
| OPT-A1 | handleMessage 抽纯函数 | 结构 | P2 | 待真机验收 | 48655762 | tsc + 59 tests 通过（新增 test-player-bridge 7 项：消息解析/进度合并与变化标记/非法字段忽略/广告切换/字幕归一化与回退/源码接线）；Android 真机重开播放页视频字幕翻译进度正常；iOS 未真机验证 | 新增 `src/core/playerBridge.ts`：`parsePlayerBridgeMessage` / `applyTimeBridgeMessage` / `parseCaptionPayloadCues`；`handleMessage` 改用纯函数，UI 副作用仍留在组件内 |
| OPT-O3 | winkNLP 懒加载 | 性能 | P2 | 待真机验收 | 7d51f282 | tsc + 60 tests 通过（新增 test-sentence-segmentation-lazy 3 项：无顶层静态加载/中文不触发/英文首次加载一次并复用）；Android 真机冷启动深链打开播放页字幕翻译正常、无报错；iOS 未真机验证 | 移除顶层静态 import 与 `winkNLP(winkModel)`；`getWinkRuntime()` 首次英文分析时 `require` 并缓存，CJK/标点路径不触发 |
| OPT-O4 | 启动清理缓存延迟空闲执行 | 性能 | P2 | 待真机验收 | 7c988098 | tsc + 61 tests 通过（新增 test-startup-deferred-task 4 项：延迟/空闲调度/取消/只执行一次）；Android 真机冷启动首页正常、logcat 无报错；iOS 未真机验证 | RN 0.88.1 已移除 `InteractionManager`，新增 `src/core/startupTasks.ts` 的 `scheduleDeferredStartupTask`（2.5s 后 `requestIdleCallback`，缺失时 `setTimeout(0)` 兜底）；`_layout.tsx` 仅将 `pruneExpiredCaches` 延后，`maybeAutoSync()` 仍立即调用 |
| OPT-O6 | 标题缓存写盘 debounce | 性能 | P2 | 待真机验收 | 0a9156c9 | tsc + 62 tests 通过（新增 test-title-cache-debounce 4 项：合并写盘/重新计时/flush/退后台接线）；Android 真机冷启动首页正常；系统标题翻译默认关闭未真机触发批量翻译；iOS 未真机验证 | `translate/index.ts` 新增 1.5s trailing debounce `scheduleTitleCacheSave()` 与 `flushTitleCacheSave()`；`_layout.tsx` AppState 退后台先 flush 再 flushProgress；reset 丢弃脏数据 |
| OPT-O7 | 字幕分段/分析缓存改 LRU | 性能 | P2 | 待真机验收 | 2bf47081 | tsc + 63 tests 通过（新增 test-lru-cache 4 项：淘汰顺序/命中刷新/覆盖与非法 limit/源码接入）；Android 真机冷启动深链播放页字幕与翻译正常、无报错；iOS 未真机验证 | 新增 `src/core/lruMap.ts`（`touchLru`/`setLru`），`sentenceSegmentation.ts` 的 `analysisCache` 与 `cueSegmentCache` 满员仅淘汰最久未使用条目，移除 `clear()` |
| OPT-O5 | 字幕置顶滚动迁到原生动画 | 性能 | P2 | 待真机验收 | 4318735d | tsc + 66 tests 通过（新增 test-native-scroll-animation 3 项：原生 animated 滚动/无 JS 帧循环/调用路径保留）；Android 真机播放 dQw4w9WgXcQ 点击下一条字幕，27s 字幕行置顶高亮、进度与字幕同步正常、无报错；iOS 未真机验证 | `animateTranscriptTo` 移除 JS rAF 逐帧 `scrollToOffset` 与 ease-out 计算，改为单次 `scrollToOffset({ animated: true })` 平台原生滚动动画（FlatList 不暴露 Reanimated `scrollTo` 所需 `ScrollView.scrollTo`，选平台原生方案更稳）；移除 `tapScrollFrameRef`/`cancelTapScrollAnimation` |
| OPT-A3 | session 停止后在途结果入缓存契约测试 | 结构 | P2 | 完成 | 49a7d4e2 | 已由 BUG-P1-2 的 `test-session-stop-cache.mjs` 覆盖并通过 | 不重复改动代码，仅登记覆盖关系 |
| F-24 | 多语言界面（i18n） | 工程 | P3 | 完成（Android 已验证，iOS 待验） | a0c9b134 | `npx tsc --noEmit` + 69/69 `test-*.mjs` 通过；三语字典各 1033 条（zh-CN / zh-TW / en-US）；历史页、设置页、播放页、全部 UI 组件及 core 错误/提示文案已迁移；历史页面全量迁移已收口；iOS 未真机验证 | `src/core/i18n.ts` 新增 `tr`/`trIn` 原文键查表与 `{var}` 插值，新增 `i18n-source-en.ts` / `i18n-source-tw.ts`；LLM prompts、YouTube 搜索词与解析单位、WebView 注入脚本等有意保留不译；测试新增 `ts-module-loader.mjs` 及 VM i18n 桩；历史页切换语言即时刷新 |
| OPT-A2 | 自动翻译链冷却规划抽为候选健康模块 | 结构 | P2 | 待真机验收 | 805499d3 | tsc + 65 tests 通过（新增 test-translate-engine-health 4 项；冷却跳过/调度/标题缓存回归通过）；Android 真机冷启动深链播放 12s 字幕与中文翻译正常、无报错；iOS 未真机验证 | 新增 `translate/engineHealth.ts` 的 `planProviderAttempts`：逐引擎标记 cooling/剩余冷却，全部冷却时返回最早恢复等待时长；`translateTexts` 改用该函数并保留动态冷却跳过 |
| OPT-S4 | 安装权限用途说明 | 合规 | P2 | 待真机验收 | 73b6b372 | tsc 通过；新增 test-about-compliance-copy 通过；Android 真机关于页底部文案完整可见；iOS 未真机验证 | `about.tsx` 底部常驻说明「Android 安装权限仅用于安装 Kissly 更新包」，不依赖 showExplainer 开关 |
| OPT-S5 | 内置浏览器复用登录态隐私说明 | 合规 | P2 | 待真机验收 | 73b6b372 | 同上；iOS 未真机验证 | `about.tsx` 底部常驻说明「内置浏览器会复用你的 YouTube 登录态用于播放与字幕抓取」 |
| F-01 | 字幕长按取词卡片 | 功能 | P1 | 已实现（Android 已验证，iOS 待验） | ee807992 / 2359ce6f / 8965fbaf | tsc + test-f-batch1 通过；Android 真机长按 elephants 弹出取词卡片（发音/译文/重播/整句解析/收藏）；iOS 未真机验证 | `wordLookup.ts`/`wordDetail.ts`/`WordLookupSheet.tsx` + player 长按接线 |
| F-02 | 生词本与复习队列 | 功能 | P1 | 已实现（Android 部分验收，iOS 待验） | ee807992 / 4f1d35fc / 8965fbaf | test-f-batch1 通过；SRS 1/3/7/15 与回退、复习三档打分、搜索筛选；Android 真机收藏生词成功并显示已收藏，复习三档流待人工；iOS 未真机验证 | `vocabulary.ts`/`srs.ts`/`vocabulary.tsx` + store slice |
| F-03 | 字幕导出 SRT/VTT | 功能 | P1 | 已实现（Android 已验证，iOS 待验） | ee807992 / 2359ce6f / 90eb391b | tsc + 69 tests 通过（新增 test-f-export-full：translateAll 补齐全 70 句、空原文不误报缺失）；Android 真机 jNQXAC9IVRw 导出 `Me at the zoo.zh-CN.bilingual.vtt`，文件含 4 句原文+译文全量内容并调起系统分享；iOS 未真机验证 | `subtitleExport.ts` + 播放器导出面板；导出双语/译文前先 `ensureAllTranslated` 等待 `session.translateAll()` 补齐全视频，仍缺失时报错中止，不再导出局部译文 |
| F-04 | 缓存管理面板 | 功能 | P1 | 已实现（Android 已验证，iOS 待验） | ee807992 / 4f1d35fc / 8965fbaf | test-f-batch1 通过；Android 真机执行「字幕与翻译」单类清理，占用 1.30MB→502.1KB、该分类 9 项→0 项；分类文案支持 i18n；iOS 未真机验证 | `cacheStats.ts` + `settings/cache.tsx` |
| F-05 | 引擎健康与冷却可视化 | 功能 | P1 | 已实现（待真机验收） | ee807992 / 2359ce6f | tsc 通过；设置页显示冷却倒计时/未配置，播放器自动降级 toast | `requestGate.ts`/`engineHealth.ts`/`translation.tsx`/player |
| F-06 | 播放页字幕搜索 | 功能 | P1 | 已实现（Android 已验证，iOS 待验） | ee807992 / 2359ce6f | test-f-batch1 通过；Android 真机搜索 elephants 返回 1 条原文+译文结果，点击跳转到 0:01；iOS 未真机验证 | `cueSearch.ts` + 搜索面板 |
| F-07 | 逐词高亮跟随 | 功能 | P1 | 已实现（Android 已验证，iOS 待验） | ee807992 / 2359ce6f / 90eb391b | test-f-batch1 通过；Android 真机确认竖屏当前词圆角背景（独立词块 flex-wrap，非整块矩形）、无词级时间时整句不高亮；100ms 时钟下沉到 `OriginalTokens` 仅重渲当前行；横屏原文字幕默认白色；iOS 未真机验证 | player + `karaokeHighlight` 开关；`tokenKaraokeState(..., false)` 不再把无时间整句标 current |
| F-08 | 播客 Tab 完善 | 功能 | P1 | 已实现（待真机验收） | ee807992 / 4f1d35fc | test-f-batch1 通过；继续收听/频道筛选/时长角标/骨架屏/空态 | `podcastPolicy.ts` + `(tabs)/podcast.tsx` |
| F-09 | 学习 Tab 完善 | 功能 | P1 | 已实现（Android 部分验收，iOS 待验） | ee807992 / 4f1d35fc / 90eb391b | tsc + 69 tests 通过；今日待学卡片 + 生词本/学习统计入口；我的收藏页空态改居中卡片与等宽分段 Tab（Android 真机验证视频空态不拥挤，iOS 未真机验证） | `(tabs)/learning.tsx`、`favorites.tsx` |
| F-10 ~ F-19 | P2 提案（见 5.2） | 功能 | P2 | 已实现（Android 部分验收，iOS 待验） | ee807992 / 4f1d35fc / 2359ce6f / 8965fbaf / 90eb391b | tsc + 69 tests 通过；F-10 新增 A-B 双端点滑块，Android 真机拖动验证 A 9:47 / B 13:38；F-11 原生 responder 手势层，Android 真机双击右侧弹出「快进 10 秒」；F-18 竖屏 karaoke 时钟隔离到当前字幕行并在浅段落修复 flex 布局；F-12/F-13/F-17 既有验证保留；仍待人工：F-05 冷却倒计时、F-10 实际回跳听感、F-11 长按 2× 真机手感、F-12 到点暂停、F-14 WebDAV、F-15 有 Key 的 AI 切分；iOS 未真机验证 | 人工验证明细见 `mobile/docs/manual-device-test-checklist.md` |
| F-20 ~ F-24 | P3 提案（见 5.3） | 功能 | P3 | 已实现（Android 部分真机验收，iOS 待验） | ee807992 / 4f1d35fc / 2359ce6f / 8965fbaf | F-20 录音/回放/权限（Android 已验证开始/停止/回放与权限拒绝路径）、F-21 每日目标与本地提醒（Android 已验证排定与下次时间）、F-22 生词高亮（Android 真机收藏后 elephants 即时橙色下划线高亮）、F-23 响应式双列/内容限宽（Android 学习统计双列已修复验证）、F-24 i18n（zh-CN/zh-TW/en-US；底部导航、语言设置、学习计划、缓存管理及其分类/弹窗/Toast 已接入，Android 切换 en-US 验证缓存页布局正常）；原生模块需新 Debug 包；iOS 未真机验证 | 人工验证项：F-21 提醒实际到点、F-23 平板/折叠屏；F-24 历史页全量迁移已完成（a0c9b134），见 `mobile/docs/manual-device-test-checklist.md` |

### 7.2 验证命令速查（PowerShell）

```powershell
cd C:\Users\KNNY\Desktop\Code\Kissly

# 类型检查（CI 同款）
npx tsc --noEmit

# 全量单元测试（CI 同款思路：逐个 node 运行，失败即停并输出文件名）
$failed = @()
Get-ChildItem scripts -Filter 'test-*.mjs' | Sort-Object Name | ForEach-Object {
  node $_.FullName
  if ($LASTEXITCODE -ne 0) { $failed += $_.Name }
}
if ($failed.Count -gt 0) { Write-Host "FAILED: $($failed -join ', ')" } else { Write-Host 'ALL TESTS PASSED' }

# 只跑某几个相关测试（例）
node scripts/test-request-gate.mjs
node scripts/test-auto-complete.mjs
```
> CI 原文见 `.github/workflows/mobile.yml`；测试脚本直接 import `src/core/*.ts`（Node 22+ 类型剥离），新增测试沿用这一风格：纯函数优先、无网络、无真机依赖、退出码 0/1。

### 7.3 真人实测任务单模板（三次无效时使用）

> 生成文件：`mobile/docs/human-test-<YYYYMMDD-HHmm>.md`，内容如下。

```markdown
# 真人实测任务单 · <YYYY-MM-DD HH:mm>

## 1. 任务
- 关联编号：<BUG-xx / F-xx>
- 一句话问题/功能：

## 2. 环境
- 设备与系统：Android <版本> / <机型>；iOS <版本>（如有）
- 分支与提交：dev1219 @ <commit hash>
- 应用版本：v1.3.16（debug / release）
- Metro / adb 状态：

## 3. 复现或验证步骤（请真人按此操作）
1. 
2. 
3. 

## 4. 预期结果


## 5. AI 已尝试的 3 次记录
| 次数 | 时间 | 操作/命令 | 观察到的现象 | 证据路径 |
|---|---|---|---|---|
| 1 |  |  |  |  |
| 2 |  |  |  |  |
| 3 |  |  |  |  |

## 6. 已排除的假设
- 

## 7. 建议真人重点检查
- 

## 8. AI 已做的临时处理
- （例如：功能开关默认关闭 / 已回退 / 保持现状）

## 9. 相关代码位置
- <file:line>
```

### 7.4 关键文件索引（按功能找文件）

| 领域 | 入口与核心文件 |
|---|---|
| 翻译引擎链 | `src/core/translate/index.ts`（`translateTexts/translateOne/translateCueList/translateTitles`）、`session.ts`、`requestGate.ts`、`config.ts`、`autoOrder.ts`、`cacheKey.ts`、`cacheSelection.ts`、`schedule.ts`、`window.ts`、`batching.ts`、`language.ts`、`openaiProfiles.ts` |
| 翻译提供方 | `translate/google.ts`、`googleBatch.ts`、`google2.ts`、`microsoft.ts`、`ai.ts`、`system.ts`、`credentials.ts`；原生：`modules/kissly-system-translate/` |
| 字幕解析与切分 | `src/core/youtube/parse.ts`、`src/core/cueIndex.ts`、`src/ui/sentenceSegmentation.ts`、`src/ui/subtitleStyle.ts`、`subtitleTypography.ts`、`subtitleOptions.ts`、`transcriptScroll.ts`、`precisionRange.ts` |
| 播放器 | `app/player.tsx`（页面 + 第 438–1927 行内嵌 `playerBridgeScript`）、`src/ui/player-icons.tsx`、`src/ui/motion.ts`、`use-popover-transition.ts` |
| 存储 / 缓存 / 设置 | `src/core/storage.ts`、`cacheKeys.ts`、`cacheExpiry.ts`、`secrets.ts`、`store.ts`、`defaults.ts`、`settingsNormalize.ts`、`settingsMigration.ts`、`settingsSync.ts`、`watchProgress.ts`、`titleTranslation.ts` |
| 同步 | `src/core/sync/index.ts`（`syncNow`、`syncProgressFile`、`syncSettingsFile`）、`webdav.ts`、`collection.ts`、`progress.ts`、`favorites.ts`、`sentences.ts`、`subscriptions.ts`、`src/core/webdavProfileModel.ts` |
| 内容源 / Feed | `src/core/youtube/`（`innertube.ts`、`channelVideos.ts`、`homeFeed.ts`、`channelFeed.ts`、`rss.ts`、`search.ts`、`takeout.ts`、`continuation.ts`、`videoInfo.ts`、`captionCache.ts`、`videoInfoCache.ts`、`audioTrackSelection.ts`、`channelMetadata.ts`、`constants.ts`）、`src/hooks/useFeed.ts`、`useChannelFeed.ts`、`useTranslatedTitles.ts`、`src/core/feedPolicy.ts`、`feedBatches.ts` |
| 页面 | `app/_layout.tsx`、`app/(tabs)/{index,podcast,learning,me}.tsx`、`app/player.tsx`、`app/channel.tsx`、`app/subscriptions.tsx`、`app/add-subscription.tsx`、`app/favorites.tsx`、`app/history.tsx`、`app/youtube-account.tsx`、`app/+not-found.tsx`、`app/settings/*`（10 页：about / appearance / export / language / more / playback / subtitle / translation / voice / webdav） |
| UI 基础 | `src/tokens.ts`、`src/ui/theme.ts`、`src/ui/app-pressable.tsx`、`ripple-pressable.tsx`、`app-toast.tsx`、`app-alert.tsx`、`components.tsx`、`squircle.tsx`、`PopIcon.tsx`、`Skeleton.tsx`、`VideoCard.tsx`、`VideoListCard.tsx`、`ContinueWatchingDeck.tsx`、`LoadTimeoutNotice.tsx`、`weight-picker.tsx`、`error-boundary.tsx` |
| 原生 / 构建 / 调试 | `modules/kissly-system-translate/`（Kotlin/Swift）、`plugins/withAsyncStorageDbSize.js`、`app.json`、`docs/local-debug.md`、`scripts/dev/device.sh`、`scripts/dev/cdp.mjs`、`scripts/test-*.mjs`、`.github/workflows/mobile.yml` |

---

*文档维护：每次完成修复/功能后同步更新 7.1 进度看板；新增 Bug 或优化项按现有编号顺延，并附 `文件:行号` 证据。*