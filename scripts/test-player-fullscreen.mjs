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
  stageFullscreenTransform,
  stageWebViewLayout,
  fakeCanvasLayout,
  screenPointToCanvasPoint,
  fakeCanvasInsets,
} = loadGeometry();

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

function near(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: ${actual} != ${expected}`);
}
// vm 里创建的对象原型与主上下文不同，deepEqual 前转成普通对象。
const plain = (value) => JSON.parse(JSON.stringify(value));

// 1080x2400 竖屏，视频区 20 边距、16:9。
const rect = { x: 20, y: 120, width: 1040, height: 585 };
const W = 1080;
const H = 2400;

check('stageFullscreenTransform: progress=0 为原位', () => {
  const t = stageFullscreenTransform(rect, W, H, 0);
  assert.deepEqual(plain(t), { translateX: 0, translateY: 0, rotateDeg: 0, scale: 1 });
});

check('stageFullscreenTransform: progress=1 旋转 90° 并让短边贴齐屏幕宽', () => {
  const t = stageFullscreenTransform(rect, W, H, 1);
  near(t.rotateDeg, 90, 'rotateDeg');
  near(t.scale, W / rect.height, 'scale');
  // 容器中心被平移到屏幕中心。
  near(rect.x + rect.width / 2 + t.translateX, W / 2, 'centerX');
  near(rect.y + rect.height / 2 + t.translateY, H / 2, 'centerY');
});

check('stageFullscreenTransform: 中间进度线性插值且非法进度被夹紧', () => {
  const full = stageFullscreenTransform(rect, W, H, 1);
  const half = stageFullscreenTransform(rect, W, H, 0.5);
  near(half.rotateDeg, 45, 'rotateDeg');
  near(half.translateX, full.translateX / 2, 'translateX');
  near(half.scale, 1 + (full.scale - 1) / 2, 'scale');
  assert.deepEqual(plain(stageFullscreenTransform(rect, W, H, 2)), plain(full));
  assert.deepEqual(stageFullscreenTransform(rect, W, H, -1).rotateDeg, 0);
});

check('stageFullscreenTransform: 未测量到播放区时回退原位', () => {
  assert.deepEqual(plain(stageFullscreenTransform({ x: 0, y: 0, width: 0, height: 0 }, W, H, 1)), {
    translateX: 0,
    translateY: 0,
    rotateDeg: 0,
    scale: 1,
  });
});

check('stageWebViewLayout: WebView 恒定按横屏全屏尺寸布局，按播放区高度缩放并居中', () => {
  const layout = stageWebViewLayout(1040, 585, 2400, 1080);
  assert.equal(layout.width, 2400);
  assert.equal(layout.height, 1080);
  near(layout.scale, 585 / 1080, 'scale');
  near(layout.left, (1040 - 2400) / 2, 'left');
  near(layout.top, (585 - 1080) / 2, 'top');
  // 关键：竖屏与伪全屏下播放区高度一致时，WebView 布局参数完全不变 → 不重排。
  const same = stageWebViewLayout(1040, 585, 2400, 1080);
  assert.deepEqual(plain(same), plain(layout));
});

check('fakeCanvasLayout: 顺时针旋转 90° 后恰好覆盖整屏', () => {
  const canvas = fakeCanvasLayout(W, H);
  assert.equal(canvas.width, H);
  assert.equal(canvas.height, W);
  assert.equal(canvas.left, (W - H) / 2);
  assert.equal(canvas.top, (H - W) / 2);
  // 旋转后中心仍是屏幕中心。
  near(canvas.left + canvas.width / 2, W / 2, 'centerX');
  near(canvas.top + canvas.height / 2, H / 2, 'centerY');
});

check('screenPointToCanvasPoint: 旋转 90° 坐标映射一致', () => {
  assert.deepEqual(plain(screenPointToCanvasPoint(W / 2, H / 2, W, H)), { x: H / 2, y: W / 2 });
  // 屏幕左上角 → 画布左下角；屏幕右上角 → 画布左上角。
  assert.deepEqual(plain(screenPointToCanvasPoint(0, 0, W, H)), { x: 0, y: W });
  assert.deepEqual(plain(screenPointToCanvasPoint(W, 0, W, H)), { x: 0, y: 0 });
  assert.deepEqual(plain(screenPointToCanvasPoint(0, H, W, H)), { x: H, y: W });
});

check('fakeCanvasInsets: 画布顶部/左侧/右侧对应屏幕右/上/下安全区', () => {
  const mapped = fakeCanvasInsets({ top: 30, bottom: 20, left: 0, right: 12 });
  assert.deepEqual(plain(mapped), { top: 12, bottom: 0, left: 30, right: 20 });
});

check('player.tsx: 全屏不再触发系统横屏锁，也不再定时多次注入 resume', () => {
  assert.ok(!/OrientationLock\.LANDSCAPE/.test(playerSource), '不应再锁 LANDSCAPE');
  assert.ok(!playerSource.includes('scheduleOrientationResume'), '应删除 scheduleOrientationResume');
  assert.ok(!/\[450,\s*1200,\s*2400\]/.test(playerSource), '不应保留三次定时 resume');
  const start = playerSource.indexOf('const handleFullscreen = async () => {');
  assert.ok(start >= 0, '应存在 handleFullscreen');
  const block = playerSource.slice(start, start + 700);
  assert.ok(block.includes('PORTRAIT_UP'), '伪全屏期间应锁竖屏');
  assert.ok(block.includes('setFakeFullscreen(true)'), '应进入伪全屏状态');
});

check('player.tsx: 退出伪全屏走动画回调再卸载横屏层，返回键/离开页面均可退出', () => {
  const start = playerSource.indexOf('const exitFakeFullscreen = () => {');
  assert.ok(start >= 0, '应存在 exitFakeFullscreen');
  const block = playerSource.slice(start, start + 420);
  assert.ok(block.includes('withTiming'), '退出应有过渡动画');
  assert.ok(block.includes('runOnJS(setFakeFullscreen)(false)'), '动画结束再退出伪全屏');
  assert.ok(
    /if \(fakeFullscreen \|\| landscape\) \{\s*exitFullscreen\(\);\s*return true;/.test(playerSource),
    '返回键应先退出全屏'
  );
  assert.ok(playerSource.includes('fakeFullscreen && (hideVideo || videoProblem)'), '出错/隐藏画面应自动退出');
});

check('player.tsx: 横屏覆盖层与弹层挂在旋转 90° 的伪横屏画布里', () => {
  assert.ok(playerSource.includes('landscapeLayer'), '应渲染 landscapeLayer');
  assert.ok(/landscapeOverlay = immersive \?/.test(playerSource), '横屏覆盖层应按沉浸态启用');
  assert.ok(playerSource.includes("{ rotate: '90deg' }"), '画布应静态顺时针旋转 90°');
  assert.ok(
    /transform: immersive\s*\?\s*\[\{ scale: rateSheetScale \}\]/.test(playerSource),
    '沉浸态下倍速弹层使用缩放动画'
  );
});

check('VideoStage: WebView 尺寸来自恒定布局函数，伪全屏不再渲染竖屏叠层', () => {
  assert.ok(stageSource.includes('stageWebViewLayout(', '应使用 stageWebViewLayout'));
  assert.ok(stageSource.includes('fakeFullscreen'), 'VideoStage 应接收 fakeFullscreen');
  assert.ok(stageSource.includes('stageAnimatedStyle'), '播放层应接收全屏变换动画样式');
  // 伪全屏下竖屏叠层（手势/海报/全屏按钮）不渲染。
  assert.ok(stageSource.includes('{!fakeFullscreen ? ('), '伪全屏应隐藏竖屏叠层');
  assert.ok(!stageSource.includes('setVideoStageSize'), '不再上报视频尺寸');
  // 伪全屏期间冻结播放区测量结果，退出动画不会回落到错误位置。
  assert.ok(/onLayout=\{\(event\) => \{\s*\/\/[^\n]*\n\s*if \(fakeFullscreen\) return;/.test(stageSource), '伪全屏期间应忽略 onLayout 更新');
});

check('player.tsx: 伪全屏不隐藏 header 占位（避免退出时视频先回到顶部再被拉下）', () => {
  // header 用 opacity:0 占位，不再用 display:'none' 让播放区上移。
  assert.ok(/fakeFs && \{ opacity: 0 \}/.test(playerSource), 'header 应以 opacity:0 隐藏占位');
  assert.ok(!/immersive && \{ display: 'none' \}/.test(playerSource), 'header 不应在伪全屏时 display:none');
  assert.ok(playerSource.includes('portraitTopInsetRef'), '应冻结竖屏顶部 inset 保持 header 高度稳定');
  assert.ok(/paddingTop: headerPadTop/.test(playerSource), 'header 应使用冻结后的 paddingTop');
});

check('player.tsx: 伪全屏隐藏系统状态栏与底部手势条', () => {
  assert.ok(playerSource.includes("NavigationBar.setVisibilityAsync('hidden')"), '伪全屏应隐藏导航栏');
  assert.ok(playerSource.includes("NavigationBar.setVisibilityAsync('visible')"), '退出伪全屏应恢复导航栏');
  assert.ok(playerSource.includes("setStatusBarHidden(true, 'fade')"), '伪全屏应隐藏状态栏');
  assert.ok(playerSource.includes("setStatusBarHidden(false, 'fade')"), '退出伪全屏应恢复状态栏');
});

console.log(`\nplayer-fullscreen: ${count} checks passed`);
