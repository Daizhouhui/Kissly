import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const player = readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');
const rootLayout = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
const appConfig = JSON.parse(
  readFileSync(new URL('../app.json', import.meta.url), 'utf8')
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}
function matches(pattern, label) {
  assert.ok(pattern.test(player), `expected player.tsx to contain: ${label || pattern}`);
}

check('P2-3: 卸载播放页时双端显式锁回竖屏，不再 unlockAsync', () => {
  matches(
    /return \(\) => \{[\s\S]{0,400}?orientationResumeTimers\.current\.forEach[\s\S]{0,700}?ScreenOrientation\.lockAsync\(ScreenOrientation\.OrientationLock\.PORTRAIT_UP\)/,
    'unmount locks PORTRAIT_UP'
  );
  const unlockCalls = player.match(/ScreenOrientation\.unlockAsync\(\)/g) || [];
  assert.equal(unlockCalls.length, 0, 'unlockAsync 会让 Android 主页跟随系统横屏，应移除');
});

check('P2-3: 横屏全屏态点返回先请求竖屏、收掉全屏状态再 router.back', () => {
  matches(/const leavePlayer = \(\) => \{/);
  matches(
    /const leavePlayer = \(\) => \{[\s\S]{0,620}?OrientationLock\.PORTRAIT_UP[\s\S]{0,500}?setFullscreen\(false\)[\s\S]{0,120}?router\.back\(\)/,
    'leavePlayer resets landscape fullscreen before router.back'
  );
  assert.ok(
    !player.includes("Platform.OS === 'ios' && (fullscreen || landscape)"),
    'leavePlayer 不应只处理 iOS，Android 同样需要离开前复位全屏'
  );
});

check('播放页左上返回按钮改用 leavePlayer，避免横屏直接 pop', () => {
  assert.ok(
    player.includes('<Pressable style={styles.headerPlain} onPress={leavePlayer} hitSlop={10}>'),
    '返回按钮应绑定 leavePlayer'
  );
  assert.ok(!player.includes('onPress={() => router.back()}'), '播放页不应再保留裸 router.back 返回按钮');
});

check('真全屏：先提交竖屏居中预览，布局绘制完成后两帧内请求系统横屏并瞬时隐藏系统栏', () => {
  const enterBlock = player.match(
    /const handleFullscreen = useCallback\(\(\) => \{[\s\S]*?\n  \}, \[exitFullscreen, setControlsVisible\]\);/
  );
  assert.ok(enterBlock, 'handleFullscreen 应存在');
  assert.ok(
    /fullscreenRef\.current = true;[\s\S]{0,80}?setFullscreen\(true\);/.test(enterBlock[0]),
    '点击全屏后先提交竖屏全屏居中小画面'
  );
  assert.ok(
    !/requestRealLandscape\(\)/.test(enterBlock[0]),
    '不在点击全屏时同步请求横屏，避免旋转快照丢失居中预览小画面'
  );
  matches(
    /const handleFullscreenLayout = useCallback\(\(\) => \{[\s\S]{0,320}?requestAnimationFrame\(\(\) => \{\s*requestAnimationFrame\(\(\) => \{[\s\S]{0,180}?requestRealLandscape\(\);/,
    'VideoStage 布局后连等两帧确保预览已绘制，再请求系统横屏'
  );
  matches(/onFullscreenLayout=\{handleFullscreenLayout\}/, 'VideoStage 接收全屏布局回调');
  matches(
    /const requestRealLandscape = useCallback\(\(\) => \{[\s\S]{0,320}?OrientationLock\.LANDSCAPE/,
    '锁横屏走 OrientationLock.LANDSCAPE'
  );
  matches(/setStatusBarHidden\(true, 'none'\)/, '进入全屏瞬时隐藏状态栏，不等待 fade');
  matches(/OrientationLock\.PORTRAIT_UP/, '退出全屏请求 PORTRAIT_UP');
  matches(/NavigationBar\.setVisibilityAsync\('hidden'\)/, '全屏隐藏导航栏（手势条）');
  matches(/NavigationBar\.setVisibilityAsync\('visible'\)/, '退出全屏恢复导航栏');
  matches(/setStatusBarHidden\(false, 'fade'\)/, '退出全屏恢复状态栏');
  matches(/if \(!fullscreenLayout\) return;/, '系统栏显隐跟随全屏流程（旋转前隐藏，回竖屏后恢复）');
});

check('真全屏退出：横屏画面保持到系统转回竖屏，避免快照抓到半成品竖屏布局', () => {
  matches(
    /shouldFinishFullscreenExit\(windowState\)/,
    '窗口转回竖屏后再清理 fullscreen 状态'
  );
  matches(
    /const fullscreenLayout = isFullscreenLayoutActive\(windowState\)/,
    '渲染层用纯函数状态机决定是否显示根级全屏媒体层'
  );
  const exitBlock = player.match(
    /const exitFullscreen = useCallback\(\(\) => \{[\s\S]{0,900}?\}, \[setControlsVisible\]\);/
  );
  assert.ok(exitBlock, 'exitFullscreen 应存在');
  assert.ok(
    !/setFullscreen\(false\)/.test(exitBlock[0].split('setTimeout')[0]),
    '退出请求时不立刻收起横屏全屏布局（等系统转回竖屏）'
  );
});

check('退出全屏冻结阅读页 insets，避免状态栏恢复时视频槽位下跳', () => {
  matches(/const readingInsetsRef = useRef\(insets\)/, '记录进入全屏前的阅读页 insets');
  matches(
    /statusBarStillHidden = insets\.top < readingInsetsRef\.current\.top/g,
    '状态栏恢复期间仍沿用冻结的 insets'
  );
  matches(
    /fullscreen \|\| exitPending \|\| statusBarStillHidden \? readingInsetsRef\.current : insets/,
    '全屏/退出流程中阅读页布局使用冻结 insets'
  );
  matches(/const baseInsets = readingInsets/, '阅读页头部和底部统一使用冻结 insets');
});

check('P2-3: 根布局冷启动即锁竖屏，主页不随设备横屏', () => {
  assert.match(
    rootLayout,
    /ScreenOrientation\.lockAsync\(ScreenOrientation\.OrientationLock\.PORTRAIT_UP\)/,
    '根布局应在启动时锁竖屏'
  );
  assert.ok(
    !/ScreenOrientation\.unlockAsync/.test(rootLayout),
    '根布局不应调用 unlockAsync'
  );
  assert.equal(appConfig.expo.orientation, 'default');
});

console.log(`player-orientation: ${count} assertions passed`);