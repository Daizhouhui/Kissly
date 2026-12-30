# 本地真机调试指南（Android + iOS）

> 读取时机：只在任务涉及真机、Metro 热更新、adb、WebView CDP、Debug/Release 构建或产物归档时读取本文；普通 core/UI 开发不需要读。文档总路由见 [`index.md`](index.md)。
> 本文记录 Kissly 在本地 Android / iOS 真机上的构建、热更新、adb、WebView CDP 调试流程，以及构建产物的归档约定。AI 协作入口见根目录 [`AGENTS.md`](../AGENTS.md)，开发规范见 [`development.md`](development.md)。

配套脚本在 [`scripts/dev/`](../scripts/dev/)：

- `device.sh`：adb 封装，自动读取当前工作树 `.kissly-local.md`，选择绑定设备并添加 `-s`，支持截图、点击、滑动、按键、日志、重启、深链、安装、端口映射和 CDP 转发。
- `cdp.mjs`：WebView 的 Chrome DevTools Protocol 客户端，自动读取当前工作树的 `cdp_port`，支持执行 JS、抓网络、看 console。

> 这些脚本只用于开发调试，不会打进 App。WebView CDP 只在 **debug 构建** 中可用。

## 1. 工作树、设备与端口

每个工作树根目录都有不提交的 `.kissly-local.md`，保存当前工作树的 `workspace`、`branch`、`role`、`device_name`、`phone_model`、`serial`、`metro_port`、`cdp_port` 和 `shared_node_modules`。`device.sh` 和 `cdp.mjs` 都自动读取它。

- 固定中文设备名：`dev` 工作树优先 **小米15 Pro**，`dev-b` 工作树优先 **红米K50**；`dev-c` 工作树不绑定设备、不做真机调试（`.kissly-local.md` 的设备字段留空，`device.sh` 设备操作会直接停止）。具体型号、序列号和端口以 `.kissly-local.md` 为准。
- 双机并行热更新：小米15 Pro 与红米K50 可同时热更新测试。两台测同一份代码时可共用一个 Metro 端口，只要每台设备各自执行 `device.sh reverse`（`adb reverse` 按设备独立）；测不同分支时各自启动 Metro，用各自工作树 `.kissly-local.md` 的端口错开，手机侧 `tcp:8081` 会 reverse 到对应电脑端口。界面布局/样式对照优先以小米15 Pro 截图为准。
- 优先设备在线时使用优先设备；只有一台已授权设备在线时自动适配该设备；多台在线且无法唯一匹配时停止并提示，不自动猜设备。
- 每个工作树只使用自己的 Metro / CDP 端口；同一台手机不要同时被两个对话调试。

Windows PowerShell 中不要直接敲 `bash`（可能命中 WSL 存根）；先取 Git 自带 Bash：

```powershell
$bash = Join-Path (Split-Path (Split-Path (Get-Command git).Source -Parent) -Parent) 'bin\bash.exe'
& $bash scripts/dev/device.sh devices
```

`device.sh devices` 会打印当前工作树、绑定分支、优先设备、端口和所有在线设备。除 `devices` 外，所有设备操作都通过 `device.sh`（自动加 `-s`）或显式 `adb -s <序列号>` 执行，禁止不带 `-s` 的裸 adb 操作。

## 2. 前提

- Android SDK（`platform-tools`、`build-tools`、CMake）
- JDK 17+（推荐 Android Studio 自带 JBR 21；JDK 8 会直接失败）
- Node.js（项目已 `npm install`）
- 一台开启 USB 调试的 Android 设备（小米 / HyperOS 还需要开启 “USB 调试（安全设置）”）

Git Bash 常用环境变量：

```bash
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"          # Windows Git Bash
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
export PATH="$ANDROID_HOME/platform-tools:$PATH"

adb devices -l
```

Linux/macOS 把 `ANDROID_HOME` / `JAVA_HOME` 换成对应路径即可。

## 3. 一次性构建 debug 包

```bash
# 只构建当前手机需要的 ABI，能明显缩短编译时间
ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a \
  npx expo run:android --device <设备序列号> --no-bundler
```

- Expo Go 不包含本地原生模块 `modules/kissly-system-translate`（系统内置翻译不可用），也无法可靠测试播放器 WebView；真机调试请使用本地 debug 构建。
- 设备序列号用 `& $bash scripts/dev/device.sh devices` 查看。
- `--no-bundler` 让构建命令结束后退出；Metro 在第 4 步单独启动。
- 项目 release 与 debug 包都使用同一 debug keystore 签名，因此 `adb -s <序列号> install -r` 可以覆盖安装并保留数据。
- 原生代码、`app.json` 或插件改动后需要重新构建；只改 JS 不需要。

### 复用已有 Debug 包（免重新构建）

只改 JS/TS，且当前工作树没有改原生代码、`app.json` 或 `plugins/` 时，不需要重复构建 Debug 包：

- 目标设备已经装过匹配的 debug 包：直接执行第 4 节的 Metro、`device.sh reverse` 和 `device.sh reload`。
- 新设备还没装过：可直接安装本机已有的 `app-debug.apk`（例如由 `dev` 工作树构建的 `<dev工作树>/android/app/build/outputs/apk/debug/app-debug.apk`，路径以实际工作树为准）：

```powershell
& $bash scripts/dev/device.sh install "<已有 app-debug.apk 的绝对路径>"
```

  `device.sh install` 只读取该 APK，不会修改另一个工作树的源码；安装后执行 `device.sh reverse`，设备上的 `tcp:8081` 会映射到**当前工作树**的 `metro_port`，因此加载的是当前分支的 JS，不会串到另一个工作树。
- 如果当前分支改了原生代码、`app.json` 或插件，仍必须在当前工作树重新执行 `npx expo run:android --device <序列号> --no-bundler`。

### Windows 构建常见问题

**路径超过 260 字符**：

```text
ninja: error: mkdir(CMakeFiles/worklets.dir/C_/Users/.../Networking): No such file or directory
```

解决：把 SDK 里 CMake 3.22.1 自带的 Ninja 1.10.2 换成 4.1.2 自带的 1.12.1（先备份）：

```bash
SDK="$LOCALAPPDATA/Android/Sdk"
cp "$SDK/cmake/3.22.1/bin/ninja.exe" "$SDK/cmake/3.22.1/bin/ninja.exe.1.10.2.bak"
cp "$SDK/cmake/4.1.2/bin/ninja.exe" "$SDK/cmake/3.22.1/bin/ninja.exe"
"$SDK/cmake/3.22.1/bin/ninja.exe" --version   # 1.12.1
```

**Google Maven 无法访问**（`dl.google.com` 超时 / SSL 失败）：

用 init script 注入国内镜像，不改仓库文件：

```groovy
// /path/to/aliyun.init.gradle
allprojects {
  repositories {
    maven { url 'https://maven.aliyun.com/repository/google' }
    maven { url 'https://maven.aliyun.com/repository/public' }
  }
}
```

```bash
cd android
./gradlew app:assembleDebug -x lint -x test \
  -PreactNativeArchitectures=arm64-v8a \
  -PreactNativeDevServerPort=8081 \
  --init-script /path/to/aliyun.init.gradle
adb -s <序列号> install -r app/build/outputs/apk/debug/app-debug.apk
```

## 4. 热更新（日常迭代）

```powershell
# 端口以当前工作树 .kissly-local.md 的 metro_port 为准，先用 device.sh devices 查看
npx expo start --port <metro_port>

& $bash scripts/dev/device.sh reverse
& $bash scripts/dev/device.sh reload
```

`device.sh reverse` 会自动把手机的 `tcp:8081` 映射到当前工作树的 `metro_port`，并打印当前使用的设备中文名，无需手动区分手机。

改 `app/*.tsx`、`src/**/*.ts` 后，Metro 自动重打包，手机上 Fast Refresh 立即生效（首次约 10–15 秒，之后通常 100ms 内）。

注意事项：

- **不要设置 `CI=1`**，否则 Metro 进入 CI 模式，文件监听和热更新会被禁用。
- Fast Refresh 不会重新执行已经注入到 WebView 的 `playerBridgeScript`。改 bridge 后需要重载 WebView：
  - 简单：`& $bash scripts/dev/device.sh reload` 或重进播放页；
  - 精确：`node scripts/dev/cdp.mjs reload`。
- debug 包性能低于 release；判断 “卡不卡” 最好最终用 release 包复核。

## 5. 常用真机操作

```powershell
& $bash scripts/dev/device.sh devices
& $bash scripts/dev/device.sh screenshot .artifacts/screen.png
& $bash scripts/dev/device.sh tap 500 1200
& $bash scripts/dev/device.sh swipe 100 800 100 300 300
& $bash scripts/dev/device.sh key 4
& $bash scripts/dev/device.sh logs 500
& $bash scripts/dev/device.sh reload
& $bash scripts/dev/device.sh open "player?videoId=4i4TqW9LR2Q"
& $bash scripts/dev/device.sh open "watch?v=4i4TqW9LR2Q"
& $bash scripts/dev/device.sh install
```

配合 agent 使用时，`screenshot` 的输出图片可以直接交给能读图的模型；`logs` 用来抓 React Native 和 WebView 的 console / 崩溃。

## 6. WebView 内部调试（CDP）

debug 构建会自动开启 WebView 调试。每次 App 重启后 pid 会变，需要重新 forward：

```powershell
& $bash scripts/dev/device.sh forward
# 输出 http://127.0.0.1:<cdp_port>/json 和当前页面列表
```

`cdp.mjs` 会自动读取 `.kissly-local.md` 的 `cdp_port`，无需手动设置 `KISSLY_CDP_PORT`；如需临时覆盖再设置该环境变量。

然后：

```bash
node scripts/dev/cdp.mjs targets
node scripts/dev/cdp.mjs eval "document.title"
# 同时存在多个 WebView（账户页 + 播放器）时用 --match 选择
node scripts/dev/cdp.mjs eval "document.title" --match youtube.com/watch
node scripts/dev/cdp.mjs eval "(()=>{const v=document.querySelector('#movie_player video');return JSON.stringify({paused:v.paused,ct:v.currentTime})})()"
node scripts/dev/cdp.mjs reload
node scripts/dev/cdp.mjs navigate "https://m.youtube.com/watch?v=4i4TqW9LR2Q"
node scripts/dev/cdp.mjs net 10          # 重载并抓失败请求
node scripts/dev/cdp.mjs console 10      # 监听 10 秒 console/异常
```

`eval` 默认带 `userGesture: true`，所以在页面里调用 `video.play()` 等是被允许的；`awaitPromise` 也默认开启，可以直接写 `(async()=>{...})()`。

典型用途：

- 读取真实播放状态：`video.paused`、`player.getPlayerState()`、`currentTime`
- 拦截 `HTMLMediaElement.prototype.pause`，用调用栈定位 “谁在暂停”
- 注入采样器，记录旋转 / 全屏过程中的状态变化
- 用 `Network.enable` 定位到底哪个域名 / 请求失败（例如 gstatic 连不上）
- 用 `Page.reload` / `Page.navigate` 在不重启 App 的情况下重载页面

人类也可以直接在电脑 Chrome 打开 `chrome://inspect` 查看同一个 WebView。

## 7. 常见问题

| 现象 | 原因 / 处理 |
|---|---|
| `Unable to load script` 红屏 | Metro 没启动或端口映射丢失：用 `device.sh devices` 确认 `metro_port`，启动 Metro 后执行 `device.sh reverse` 和 `device.sh reload` |
| 热更新不生效 | 检查是否设置了 `CI=1`；改的是 WebView 注入脚本时需要重载 WebView |
| `adb devices` 看不到设备 | 换数据线 / 端口，确认 USB 调试和 “USB 调试（安全设置）” 已开 |
| `device.sh forward` 后 `/json` 为空 | App/WebView 未显示，或 App 重启后 pid 变了，重新 forward |
| `dl.google.com` 超时 | 使用阿里云 init script，或改用 GitHub Actions 构建 |
| Gradle 报 JDK 版本错误 | `JAVA_HOME` 指向旧 JDK；改成 JDK 17+ 或 Android Studio 的 JBR 21 |
| ninja `mkdir ... No such file` | Windows 260 字符限制：换 Ninja 1.12.1（见第 3 节） |

## 8. 安全提醒

- debug 包开启了 WebView 调试，不要发布 debug 包。
- adb 权限等同于设备控制权，只在可信电脑上使用。
- 不要把 keystore、`.env`、cookie 导出文件提交到仓库。

## 9. 构建与调试产物归档（硬规则）

**所有**构建/调试产物一律落在仓库根的 `.artifacts/`，已写进 `.gitignore`（`/.artifacts/`），永远不会入库。

| 类别 | 去哪 | 说明 |
|---|---|---|
| APK / IPA | `.artifacts/<日期>/` 或 `.artifacts/ios-debug/<run>-<sha>/` | 需要留给用户下载、重签的产物 |
| 构建日志 | `.artifacts/<日期>/` | 含 gradle / xcodebuild 输出 |
| 截图、录屏 | `.artifacts/<日期>/` | 真机验证截图、对比图 |
| 解包目录、导出中间件 | `.artifacts/<日期>/tmp/` | 会话内用完即弃，任务结束删除 |
| git bundle / 发布备份 | `.artifacts/<日期>/` | 不当成仓库备份，只做短期回溯 |

禁止落在：桌面、`C:\Users\KNNY\Downloads`、用户主目录、仓库根目录（除 `.artifacts/` 内）。收尾前自查：

```powershell
Get-ChildItem $env:USERPROFILE\Desktop, $env:USERPROFILE\Downloads -File |
  Where-Object { $_.Name -like 'Kissly-*' -or $_.Extension -in '.ipa','.apk' }
Get-ChildItem "$env:TEMP" -Directory | Where-Object { $_.Name -match '^(kissly|tabframes)' }
```

任何一条有输出，就说明还有遗留，先归档或删除再结束任务。

## 10. iOS Debug 包（无 Mac 的云端构建 + 热重载）

Windows 上没有 Xcode，iOS 开发版包走 GitHub Actions 构建，链路是：**云端出未签名 Debug IPA → 下载到本地 → 万能签 + 自有证书重签安装 → 手机通过 WiFi 连本机 Metro 热重载**。

- 工作流：`.github/workflows/ios-debug.yml`（手动触发，或本文件自身变更触发；不参与发版）。
- 下载脚本：`scripts/dev/ios-debug-fetch.ps1`，产物落 `.artifacts/ios-debug/<run>-<sha>/`。

```powershell
# 等最近一次运行并下载
.\scripts\dev\ios-debug-fetch.ps1

# 换网络后重新触发，并指定本机新的内网 IP
.\scripts\dev\ios-debug-fetch.ps1 -Trigger -MetroHost 192.168.0.2
```

**最关键的一条：包内 `ip.txt` 必须是开发机的内网 IP。**

Debug 包的 `bundleURL()` 走 `RCTBundleURLProvider`，它启动时**优先读 app 包内的 `ip.txt`** 当 Metro 地址；只有在 `ip.txt` 不存在时才退回 `localhost`。而 RN 的构建脚本会把**构建机自己的局域网 IP** 自动写进这个文件——云端 runner 的 IP（例如 `192.168.64.5`）在你家里不可达，探测 6 秒失败后不会退回 localhost，而是回退去找内嵌 `main.jsbundle`（Debug 包里没有），于是启动即红屏：

```
No script URL provided. Make sure the packager is running or you have embedded a JS bundle...
unsanitizedScriptURLString = (null)
```

这个现象很容易被误判成网络问题或 Dev Menu 配置问题，实际根因在包内一个 13 字节的文件里。所以 `ios-debug.yml` 在打包 IPA 前会用 `metro_host` 输入覆盖它：

```yaml
printf '%s' "$METRO_HOST" > Payload/Kissly.app/ip.txt
```

排查手法（确认包里的地址）：解包 IPA 后直接读 `Payload/Kissly.app/ip.txt`。

其他注意：

- 真机上的 host 也可在 Dev Menu 手动覆盖，但**只对当前这次安装有效**，重签/重装可能被清空，不要依赖它。
- Release 包不受影响：Release 走 `#else` 分支读内嵌 `main.jsbundle`，完全不碰 Metro 和 `ip.txt`。
- 改原生代码/依赖才需要重出 iOS 包（云端约 20 分钟，Pods 无缓存）；只改 JS 直接热重载。
- 底栏用的是 `expo-router/native-tabs`（iOS 26 原生 Liquid Glass），图标为 27pt 模板图，资产在 `assets/images/tab-native/`，由 `scripts/gen-ios-tab-icons.mjs` 生成。