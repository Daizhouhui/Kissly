import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const geometrySource = readFileSync(
  new URL('../src/core/playerFullscreen.ts', import.meta.url),
  'utf8'
);
const stageSource = readFileSync(new URL('../src/ui/VideoStage.tsx', import.meta.url), 'utf8');
const playerSource = readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');
const webScriptSource = readFileSync(
  new URL('../src/core/playerWebScript.ts', import.meta.url),
  'utf8'
);

// 用项目自带的 TypeScript 转译纯函数模块后做行为验证。
function loadGeometry() {
  const js = ts.transpileModule(geometrySource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports });
  return module.exports;
}

const {
  isLandscapeWindow,
  isFullscreenLayoutActive,
  shouldFinishFullscreenExit,
} = loadGeometry();

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const PORTRAIT = { width: 393, height: 852 };
const LANDSCAPE = { width: 852, height: 393 };

check('isLandscapeWindow: 按宽高判断横竖屏', () => {
  assert.equal(isLandscapeWindow(PORTRAIT.width, PORTRAIT.height), false);
  assert.equal(isLandscapeWindow(LANDSCAPE.width, LANDSCAPE.height), true);
  assert.equal(isLandscapeWindow(400, 400), false);
});

check('进入全屏：竖屏窗口提交时先渲染根级全屏媒体层（视频居中）', () => {
  assert.equal(
    isFullscreenLayoutActive({
      fullscreen: true,
      exiting: false,
      windowWidth: PORTRAIT.width,
      windowHeight: PORTRAIT.height,
    }),
    true,
    '竖屏过渡窗口也要渲染全屏媒体层'
  );
  assert.equal(
    isFullscreenLayoutActive({
      fullscreen: true,
      exiting: false,
      windowWidth: LANDSCAPE.width,
      windowHeight: LANDSCAPE.height,
    }),
    true,
    '系统横屏后的真实横屏窗口继续渲染全屏媒体层'
  );
  assert.equal(
    isFullscreenLayoutActive({
      fullscreen: false,
      exiting: false,
      windowWidth: PORTRAIT.width,
      windowHeight: PORTRAIT.height,
    }),
    false,
    '非全屏渲染竖屏阅读页'
  );
});

check('退出全屏：系统还在横屏时保持横屏全屏画面，转回竖屏的那一帧立刻切回阅读页', () => {
  assert.equal(
    isFullscreenLayoutActive({
      fullscreen: true,
      exiting: true,
      windowWidth: LANDSCAPE.width,
      windowHeight: LANDSCAPE.height,
    }),
    true,
    '退出请求发出后、系统尚未转完时仍保持横屏全屏画面'
  );
  assert.equal(
    isFullscreenLayoutActive({
      fullscreen: true,
      exiting: true,
      windowWidth: PORTRAIT.width,
      windowHeight: PORTRAIT.height,
    }),
    false,
    '窗口变回竖屏时立刻渲染竖屏阅读页'
  );
});

check('shouldFinishFullscreenExit: 只有退出请求且窗口已回竖屏才清理 fullscreen 状态', () => {
  assert.equal(
    shouldFinishFullscreenExit({
      fullscreen: true,
      exiting: true,
      windowWidth: LANDSCAPE.width,
      windowHeight: LANDSCAPE.height,
    }),
    false,
    '仍在横屏窗口不能提前清理状态'
  );
  assert.equal(
    shouldFinishFullscreenExit({
      fullscreen: true,
      exiting: true,
      windowWidth: PORTRAIT.width,
      windowHeight: PORTRAIT.height,
    }),
    true,
    '转回竖屏后清理状态'
  );
  assert.equal(
    shouldFinishFullscreenExit({
      fullscreen: true,
      exiting: false,
      windowWidth: PORTRAIT.width,
      windowHeight: PORTRAIT.height,
    }),
    false,
    '进入过程中（非退出）竖屏窗口不清理状态'
  );
  assert.equal(
    shouldFinishFullscreenExit({
      fullscreen: false,
      exiting: true,
      windowWidth: PORTRAIT.width,
      windowHeight: PORTRAIT.height,
    }),
    false
  );
});

check('player.tsx: 不再使用伪旋转/缩放/mediaStage 内嵌横屏控件', () => {
  assert.ok(
    !playerSource.includes('stageFullscreenTransform'),
    '不再使用伪旋转 transform'
  );
  assert.ok(
    !playerSource.includes('portraitExitTransform'),
    '不再做竖屏阅读页反向旋转'
  );
  assert.ok(!playerSource.includes('fakeCanvas'), '不再使用旋转 90° 的伪横屏画布');
  assert.ok(
    !playerSource.includes("transform: [{ rotate: '90deg' }]"),
    '弹层/媒体层不再 rotate 90deg 伪装横屏'
  );
  assert.ok(
    !playerSource.includes('landscapeChrome={landscapeOverlay}'),
    '横屏控件不再塞进 VideoStage 媒体层'
  );
  assert.ok(
    !playerSource.includes('landscapeContainCanvasLayout'),
    '不再用反向缩放补偿横屏控件'
  );
  assert.ok(
    !playerSource.includes('realContainScale'),
    '全屏媒体层不再 scale 竖屏视频区'
  );
});

check('player.tsx: 根级全屏媒体层与横屏控件为根节点兄弟层级，控件天然覆盖整屏', () => {
  assert.ok(
    playerSource.includes('const fullscreenLayout = isFullscreenLayoutActive(windowState)'),
    '全屏布局由状态机决定'
  );
  assert.ok(
    /const landscapeOverlay = realFs \? \([\s\S]{0,160}?style=\{styles\.landscapeOverlayRoot\}/.test(
      playerSource
    ),
    '横屏控件仅在真实横屏窗口渲染，并有独立顶层 zIndex'
  );
  assert.ok(
    /styles\.portraitLayer,\s*\{ backgroundColor: theme\.colors\.playerBg, opacity: fullscreenLayout \? 0 : 1 \}/.test(
      playerSource
    ),
    '竖屏阅读页保持挂载，全屏时仅隐藏'
  );
  assert.ok(
    /<\/View>\s*\{videoBlock\}\s*\{landscapeOverlay\}/.test(playerSource),
    'videoBlock 与 landscapeOverlay 是根节点下的兄弟节点'
  );
  assert.ok(
    /stageRect=\{stageRect\}[\s\S]{0,160}?windowSize=\{viewSize\}[\s\S]{0,160}?fullscreen=\{fullscreenLayout\}[\s\S]{0,120}?onFullscreenLayout=\{handleFullscreenLayout\}[\s\S]{0,120}?nativeVideo=\{nativeVideo\}/.test(
      playerSource
    ),
    'VideoStage 接收真实全屏布局态、窗口尺寸与布局后请求旋转回调'
  );
  assert.ok(
    /styles\.videoFrame[\s\S]{0,220}?onLayout=\{\(event\) => \{\s*if \(fullscreenLayout\) return;/.test(
      playerSource
    ),
    '全屏期间不覆盖已测量的竖屏视频槽位 rect'
  );
  assert.ok(
    /if \(!fullscreenLayout\) return;[\s\S]{0,280}?NavigationBar\.setVisibilityAsync\('hidden'\)/.test(
      playerSource
    ),
    '全屏流程一开始就隐藏系统栏，回竖屏后恢复'
  );
  assert.ok(
    /if \(!fullscreenLayout\) return;[\s\S]{0,280}?NavigationBar\.setVisibilityAsync\('visible'\)/.test(
      playerSource
    ),
    '退出流程回到竖屏后恢复导航栏'
  );
});

check('VideoStage: 全屏媒体层铺满窗口，WebView 使用固定横屏画布+缩放避免退出时重排闪黑', () => {
  assert.ok(stageSource.includes('styles.mediaStageFullscreen'), '全屏使用铺满窗口的媒体层样式');
  assert.ok(
    /fullscreen\s*\n?\s*\? styles\.mediaStageFullscreen/.test(stageSource),
    'fullscreen 时切换到 mediaStageFullscreen'
  );
  assert.ok(
    stageSource.includes('const surfaceW = Math.max(screenSize.width, screenSize.height)'),
    '固定渲染画布使用横屏宽高，不随横竖屏切换改变 WebView 布局尺寸'
  );
  assert.ok(
    /transform: \[\{ scale: surfaceScale \}\]/.test(stageSource),
    '竖屏槽位用 transform 缩放固定画布，WebView 内部视口不触发 resize'
  );
  assert.ok(
    /windowSize\.width >= windowSize\.height\s*\?\s*Math\.max\(windowSize\.width \/ surfaceW, windowSize\.height \/ surfaceH\)\s*:\s*Math\.min\(windowSize\.width \/ surfaceW, windowSize\.height \/ surfaceH\)/.test(
      stageSource
    ),
    '竖屏全屏保留居中 16:9 小画面（按窗口 contain 缩放），横屏窗口才按 cover 铺满'
  );
  assert.ok(
    stageSource.includes('onLayout={fullscreen ? onFullscreenLayout : undefined}'),
    '全屏根布局完成后回调，交由播放页请求系统横屏'
  );
  assert.equal((stageSource.match(/<AnyWebView/g) || []).length, 1, '保持单 WebView 常驻');
  assert.ok(
    !stageSource.includes('landscapeChrome'),
    'VideoStage 不再承载横屏控件'
  );
  assert.ok(
    !stageSource.includes('Reanimated'),
    'VideoStage 不再使用动画变换层'
  );
  assert.ok(
    /fullscreen\s*\n?\s*\? styles\.mediaStageFullscreen[\s\S]{0,400}?hideVideo && !fullscreen \? \{ opacity: 0 \}/.test(
      stageSource
    ),
    '全屏媒体层没有残留圆角/位移/透明度样式'
  );
});

check('播放器 Web 层：WebView 全屏尺寸变化后视频按 100vw/100vh + contain 完整显示', () => {
  assert.ok(
    /\.html5-video-player\{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;/.test(
      webScriptSource
    ),
    '播放器容器固定铺满视口'
  );
  assert.ok(
    /video\{object-fit:contain!important;background:#000!important;\}/.test(webScriptSource),
    '视频按完整比例 contain 居中，不裁切'
  );
});

check('player.tsx: 横屏弹层/控件使用真实窗口尺寸，不再做伪横屏坐标映射', () => {
  assert.ok(
    !playerSource.includes('screenPointToCanvasPoint'),
    '移除伪横屏坐标换算'
  );
  assert.ok(
    !playerSource.includes('fakeCanvasInsets'),
    '移除伪横屏安全区映射'
  );
  assert.ok(
    /const viewSize = \{ width: rawW, height: rawH \};/.test(playerSource),
    '横屏控件使用真实窗口宽高'
  );
  assert.ok(
    /const viewInsets = insets;/.test(playerSource),
    '横屏控件使用真实安全区'
  );
  assert.ok(
    /beginSeekDrag\([\s\S]{0,160}?event\.nativeEvent\.pageX/.test(playerSource),
    '横屏进度条拖动直接使用真实窗口 pageX'
  );
});

console.log(`\nplayer-fullscreen: ${count} checks passed`);