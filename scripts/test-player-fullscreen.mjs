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
  stageBackdropOpacity,
  stageChromeOpacity,
  portraitExitTransform,
  fullscreenCoverScale,
  fullscreenContainScale,
  landscapeCanvasLayout,
  landscapeContainCanvasLayout,
  fakeCanvasLayout,
  screenPointToCanvasPoint,
  fakeCanvasInsets,
  FULLSCREEN_EXPAND_END,
  FULLSCREEN_ROTATE_START,
  FULLSCREEN_VIDEO_RADIUS,
} = loadGeometry();

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}
function near(actual, expected, message, eps = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${message}: ${actual} != ${expected}`
  );
}
const plain = (value) => JSON.parse(JSON.stringify(value));

// 393x852 竖屏逻辑尺寸，视频区左右 20 边距、16:9。
const W = 393;
const H = 852;
const rect = { x: 20, y: 104, width: 353, height: 353 * (9 / 16) };

check('stageFullscreenTransform: progress=0 完全回到竖屏原位', () => {
  const t = stageFullscreenTransform(rect, W, H, 0);
  assert.deepEqual(plain(t), {
    translateX: 0,
    translateY: 0,
    rotateDeg: 0,
    scale: 1,
    radius: FULLSCREEN_VIDEO_RADIUS,
  });
});

check('stageFullscreenTransform: 展开阶段先居中放大成满宽 16:9 预览卡', () => {
  const fitScale = W / rect.width;
  const t = stageFullscreenTransform(rect, W, H, FULLSCREEN_EXPAND_END);
  near(rect.x + rect.width / 2 + t.translateX, W / 2, 'centerX');
  near(rect.y + rect.height / 2 + t.translateY, H / 2, 'centerY');
  near(t.scale, fitScale, 'fitScale');
  near(t.rotateDeg, 0, '展开阶段尚未开始旋转');
  assert.ok(t.radius >= 0 && t.radius <= FULLSCREEN_VIDEO_RADIUS, '圆角逐步收窄');
});

check('stageFullscreenTransform: progress=1 旋转 90° 并覆盖整屏', () => {
  const t = stageFullscreenTransform(rect, W, H, 1);
  const coverScale = Math.max(W / rect.height, H / rect.width);
  near(t.rotateDeg, 90, 'rotateDeg');
  near(t.scale, coverScale, 'coverScale');
  near(fullscreenCoverScale(rect, W, H), coverScale, 'fullscreenCoverScale');
  near(rect.x + rect.width / 2 + t.translateX, W / 2, 'centerX');
  near(rect.y + rect.height / 2 + t.translateY, H / 2, 'centerY');
  near(t.radius, 0, '全屏无圆角');
  // 旋转后的媒体层在屏幕横向/纵向都要完全覆盖屏幕（长边不足时自然裁切）。
  assert.ok(rect.height * coverScale >= W - 1e-6, '覆盖屏幕宽度');
  assert.ok(rect.width * coverScale >= H - 1e-6, '覆盖屏幕高度');
  near(
    Math.min(rect.height * coverScale - W, rect.width * coverScale - H),
    0,
    '其中一个方向刚好贴满'
  );
});

check('stageFullscreenTransform: 中间进度单调递增且非法进度被夹紧', () => {
  let lastAngle = -1;
  let lastScale = -1;
  for (let i = 0; i <= 20; i += 1) {
    const p = i / 20;
    const t = stageFullscreenTransform(rect, W, H, p);
    assert.ok(t.rotateDeg >= lastAngle - 1e-9, `rotate monotonic at ${p}`);
    assert.ok(t.scale >= lastScale - 1e-9, `scale monotonic at ${p}`);
    assert.ok(t.radius >= 0 && t.radius <= FULLSCREEN_VIDEO_RADIUS, 'radius range');
    lastAngle = t.rotateDeg;
    lastScale = t.scale;
  }
  const full = stageFullscreenTransform(rect, W, H, 1);
  assert.deepEqual(plain(stageFullscreenTransform(rect, W, H, 2)), plain(full));
  assert.deepEqual(
    plain(stageFullscreenTransform(rect, W, H, -1)),
    plain(stageFullscreenTransform(rect, W, H, 0))
  );
  near(
    stageFullscreenTransform(rect, W, H, FULLSCREEN_ROTATE_START).rotateDeg,
    0,
    '旋转起点前角度为 0'
  );
});

check('stageFullscreenTransform: 未测量到播放区时回退原位', () => {
  assert.deepEqual(
    plain(stageFullscreenTransform({ x: 0, y: 0, width: 0, height: 0 }, W, H, 1)),
    {
      translateX: 0,
      translateY: 0,
      rotateDeg: 0,
      scale: 1,
      radius: FULLSCREEN_VIDEO_RADIUS,
    }
  );
});

check('stageBackdropOpacity / stageChromeOpacity: 遮罩先出现，横屏控件稍后淡入', () => {
  near(stageBackdropOpacity(0), 0, 'backdrop 0');
  near(stageBackdropOpacity(0.12), 1, 'backdrop 快速盖满');
  near(stageBackdropOpacity(1), 1, 'backdrop 1');
  near(stageChromeOpacity(0), 0, 'chrome 0');
  near(stageChromeOpacity(0.18), 0, 'chrome start');
  near(stageChromeOpacity(1), 1, 'chrome 1');
  assert.ok(stageChromeOpacity(0.3) > 0 && stageChromeOpacity(0.3) < 1, 'chrome 渐变中');
});

check('退出全屏：竖屏阅读页与播放层全程同角度同缩放且视频槽位严丝合缝', () => {
  const vx = rect.x + rect.width / 2;
  const vy = rect.y + rect.height / 2;
  const cx = W / 2;
  const cy = H / 2;
  for (const p of [0, 0.1, FULLSCREEN_EXPAND_END, 0.4, 0.6, 0.8, 1]) {
    const pf = portraitExitTransform(rect, W, H, p);
    const st = stageFullscreenTransform(rect, W, H, p);
    near(pf.rotateDeg, st.rotateDeg, `p=${p} 同角度`);
    near(pf.scale, st.scale, `p=${p} 同缩放`);
    const rad = (pf.rotateDeg * Math.PI) / 180;
    const dx = vx - cx;
    const dy = vy - cy;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    const mappedX = cx + pf.scale * rx + pf.translateX;
    const mappedY = cy + pf.scale * ry + pf.translateY;
    const stageX = vx + st.translateX;
    const stageY = vy + st.translateY;
    near(mappedX, stageX, `p=${p} 槽位中心 x 对齐播放层`);
    near(mappedY, stageY, `p=${p} 槽位中心 y 对齐播放层`);
  }
  const full = portraitExitTransform(rect, W, H, 1);
  near(full.rotateDeg, 90, 'p=1 旋回 90°');
  near(full.scale, fullscreenCoverScale(rect, W, H), 'p=1 覆盖缩放');
  const rest = portraitExitTransform(rect, W, H, 0);
  near(rest.rotateDeg, 0, 'p=0 无旋转');
  near(rest.scale, 1, 'p=0 缩放 1x');
  near(rest.translateX, 0, 'p=0 不位移 x');
  near(rest.translateY, 0, 'p=0 不位移 y');
  assert.ok(playerSource.includes('fsExit'), 'player 使用退出方向标记驱动阅读页归位');
  assert.ok(
    /portraitExitTransform\(stageRect, screenW, screenH, p\)/.test(playerSource),
    '阅读页复用同一组几何参数'
  );
});

check('landscapeCanvasLayout: 子画布反向补偿后静止全屏为 1:1 且完整覆盖屏幕', () => {
  const layout = landscapeCanvasLayout(rect, W, H);
  assert.equal(layout.width, H);
  assert.equal(layout.height, W);
  const coverScale = fullscreenCoverScale(rect, W, H);
  near(layout.coverScale, coverScale, 'coverScale');
  near(layout.scale, 1 / coverScale, '反向补偿缩放');
  near(layout.scale * layout.coverScale, 1, '净缩放 1:1');
  // 画布中心与播放层中心重合。
  near(layout.left + layout.width / 2, rect.width / 2, 'local centerX');
  near(layout.top + layout.height / 2, rect.height / 2, 'local centerY');
  // 外层旋转 90° 后，画布覆盖矩形正好是 393x852。
  near(layout.height * layout.scale * layout.coverScale, W, '画布旋转前高度');
  near(layout.width * layout.scale * layout.coverScale, H, '画布旋转前宽度');
});

check('fullscreenContainScale: 真横屏完整显示视频，两侧留黑不裁切', () => {
  const contain = fullscreenContainScale(rect, W, H);
  const cover = fullscreenCoverScale(rect, W, H);
  assert.ok(contain < cover, 'contain 缩放应小于 cover 填充缩放');
  near(contain, Math.min(H / rect.width, W / rect.height), 'contain 取两边较小值');
  // 横屏窗口可用区域为 H × W，完整视频必须落在窗口内且至少一边贴满。
  assert.ok(rect.width * contain <= H + 1e-6, '视频宽度不超出横屏宽度');
  assert.ok(rect.height * contain <= W + 1e-6, '视频高度不超出横屏高度');
  assert.ok(
    Math.abs(rect.width * contain - H) < 1e-6 ||
      Math.abs(rect.height * contain - W) < 1e-6,
    '至少一边贴满横屏窗口'
  );
  const layout = landscapeContainCanvasLayout(rect, W, H);
  assert.equal(layout.width, H);
  assert.equal(layout.height, W);
  near(layout.coverScale, contain, 'UI 画布使用 contain 缩放');
  near(layout.scale, 1 / contain, 'UI 画布反向补偿 contain 缩放');
  near(layout.scale * layout.coverScale, 1, '横屏控件净缩放 1:1');
});

check('fakeCanvasLayout: 顺时针旋转 90° 后恰好覆盖整屏', () => {
  const canvas = fakeCanvasLayout(W, H);
  assert.equal(canvas.width, H);
  assert.equal(canvas.height, W);
  assert.equal(canvas.left, (W - H) / 2);
  assert.equal(canvas.top, (H - W) / 2);
  near(canvas.left + canvas.width / 2, W / 2, 'centerX');
  near(canvas.top + canvas.height / 2, H / 2, 'centerY');
});

check('screenPointToCanvasPoint: 旋转 90° 坐标映射一致', () => {
  assert.deepEqual(plain(screenPointToCanvasPoint(W / 2, H / 2, W, H)), {
    x: H / 2,
    y: W / 2,
  });
  assert.deepEqual(plain(screenPointToCanvasPoint(0, 0, W, H)), { x: 0, y: W });
  assert.deepEqual(plain(screenPointToCanvasPoint(W, 0, W, H)), { x: 0, y: 0 });
  assert.deepEqual(plain(screenPointToCanvasPoint(0, H, W, H)), { x: H, y: W });
});

check('fakeCanvasInsets: 画布顶部/左侧/右侧对应屏幕右/上/下安全区', () => {
  const mapped = fakeCanvasInsets({ top: 30, bottom: 20, left: 0, right: 12 });
  assert.deepEqual(plain(mapped), { top: 12, bottom: 0, left: 30, right: 20 });
});

check('player.tsx: 视频瞬间居中后立即触发系统真横屏，横屏完整显示视频', () => {
  assert.ok(
    /const handleFullscreen = useCallback\(\(\) => \{[\s\S]{0,700}?setFullscreen\(true\);[\s\S]{0,500}?fsAnim\.value = FULLSCREEN_EXPAND_END;[\s\S]{0,180}?requestAnimationFrame\(\(\) => \{[\s\S]{0,160}?requestAnimationFrame\(\(\) => \{[\s\S]{0,120}?lockRealLandscape\(\);/.test(
      playerSource
    ),
    '进入全屏应瞬间把视频居中，约 1~2 帧后立即锁系统横屏'
  );
  assert.ok(
    /const lockRealLandscape = useCallback\(\(\) => \{[\s\S]{0,220}?OrientationLock\.LANDSCAPE/.test(
      playerSource
    ),
    '锁横屏走 OrientationLock.LANDSCAPE'
  );
  assert.ok(
    /const exitFullscreen = useCallback\(\(\) => \{[\s\S]{0,900}?OrientationLock\.PORTRAIT_UP[\s\S]{0,200}?setFullscreen\(false\)/.test(
      playerSource
    ),
    '退出全屏应请求系统竖屏并立即收起横屏层'
  );
  assert.ok(
    /if \(fullscreen\) \{[\s\S]{0,120}?exitFullscreen\(\);[\s\S]{0,80}?return true;/.test(playerSource),
    'Android 返回键先退出全屏'
  );
  assert.ok(
    /if \(!hideVideo && !videoProblem && !videoLoadIssue\) return;[\s\S]{0,520}?setFullscreen\(false\)/.test(
      playerSource
    ),
    '隐藏视频/播放出错应自动退出全屏'
  );
  assert.ok(
    playerSource.includes('landscapeContainCanvasLayout('),
    '真横屏控件画布按 contain 缩放反向补偿'
  );
  assert.ok(
    playerSource.includes('transform: [{ scale: realContainScale }]'),
    '真横屏媒体层只做 contain 缩放，不再填充裁切'
  );
  assert.ok(
    /opacity: realFs \? 1 : 0/.test(playerSource),
    '横屏控件只在真横屏显示'
  );
  assert.ok(!playerSource.includes('startExitAnimation'), '不再保留伪全屏退出补间');
});

check('VideoStage: 全屏时媒体层不裁剪，横屏控件可覆盖整屏', () => {
  assert.ok(
    /fullscreen \? \{ overflow: 'visible' \} : null/.test(stageSource),
    '全屏解除 mediaStage overflow:hidden，控件不被视频画面裁切'
  );
});

check('player.tsx: 竖屏层常驻挂载，媒体层独立渲染且不卸载阅读区', () => {
  assert.ok(playerSource.includes('styles.portraitLayer'), '应存在常驻竖屏层');
  assert.ok(
    /pointerEvents=\{fullscreen \? 'none' : 'auto'\}/.test(playerSource),
    '全屏期间竖屏层仅禁用交互，不卸载'
  );
  const headerIndex = playerSource.indexOf('styles.portraitLayer');
  const mediaIndex = playerSource.indexOf('{videoBlock}');
  assert.ok(headerIndex > 0 && mediaIndex > headerIndex, '媒体层应与竖屏层并列位于根节点');
  assert.ok(
    playerSource.includes('onLayout={(event) => {') && playerSource.includes('setStageRect'),
    '竖屏占位负责测量视频区 rect'
  );
  assert.ok(
    !/!fakeFs \? \([\s\S]{0,120}?\{transcriptVisible \? transcript/.test(playerSource),
    '阅读区不应按全屏状态条件卸载'
  );
  assert.ok(
    playerSource.includes("{ rotate: '90deg' }"),
    '静态弹层画布应顺时针旋转 90°'
  );
  assert.ok(playerSource.includes('fakeCanvasInsets(portraitDimsRef.current.insets)'), '全屏安全区应做 90° 映射');
});

check('player.tsx: 真横屏期间隐藏系统栏，退出后恢复', () => {
  assert.ok(/if \(!realFs\) return;/.test(playerSource), '真横屏态才隐藏系统栏');
  assert.ok(
    /if \(!realFs\) return;[\s\S]{0,260}?NavigationBar\.setVisibilityAsync\('hidden'\)/.test(
      playerSource
    ),
    '真横屏期间隐藏系统导航栏'
  );
  assert.ok(
    /setStatusBarHidden\(true, 'fade'\)/.test(playerSource) &&
      /setStatusBarHidden\(false, 'fade'\)/.test(playerSource),
    '状态栏隐藏与恢复'
  );
  assert.ok(
    /setStatusBarHidden\(false, 'fade'\);[\s\S]{0,120}?\}, \[realFs\]\)/.test(playerSource),
    '系统栏清理绑定 realFs'
  );
});

check('VideoStage: 单个 WebView 常驻媒体层，横屏 UI 随同一变换旋转', () => {
  assert.ok(stageSource.includes('<Reanimated.View'), '播放层根节点为动画节点');
  assert.ok(stageSource.includes('stageAnimatedStyle'), '接收根级变换样式');
  assert.ok(stageSource.includes('landscapeChrome'), '接收横屏 UI 节点');
  assert.ok(stageSource.includes('landscapeCanvas'), '接收横屏画布布局');
  assert.ok(
    /transform: \[\{ scale: landscapeCanvas\.scale \}\]/.test(stageSource),
    '横屏 UI 画布在媒体层内反向补偿缩放'
  );
  assert.equal((stageSource.match(/<AnyWebView/g) || []).length, 1, '保持单 WebView');
  assert.equal(
    (stageSource.match(/<ActivityIndicator/g) || []).length,
    1,
    'VideoStage 仍只保留一个居中缓冲指示器'
  );
  assert.ok(stageSource.includes('{!fullscreen ? ('), '全屏时隐藏竖屏手势与叠加按钮');
  assert.ok(!stageSource.includes('setVideoStageSize'), '不再上报视频尺寸');
  assert.ok(stageSource.includes('onError={handlePosterError}'), '保留海报候选回退');
});

console.log(`\nplayer-fullscreen: ${count} checks passed`);