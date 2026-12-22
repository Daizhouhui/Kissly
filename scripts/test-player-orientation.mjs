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
    /return \(\) => \{[\s\S]{0,300}?orientationResumeTimers\.current\.forEach[\s\S]{0,500}?ScreenOrientation\.lockAsync\(ScreenOrientation\.OrientationLock\.PORTRAIT_UP\)/,
    'unmount locks PORTRAIT_UP'
  );
  const unlockCalls = player.match(/ScreenOrientation\.unlockAsync\(\)/g) || [];
  assert.equal(unlockCalls.length, 0, 'unlockAsync 会让 Android 主页跟随系统横屏，应移除');
});

check('P2-3: 横屏全屏态点返回先复位竖屏与全屏状态再 router.back', () => {
  matches(/const leavePlayer = \(\) => \{/);
  matches(
    /const leavePlayer = \(\) => \{[\s\S]{0,420}?cancelAnimation\(fsAnim\)[\s\S]{0,420}?router\.back\(\)/,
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

check('全屏期间居中后立即锁系统横屏，隐藏系统栏与手势条，退出恢复', () => {
  matches(
    /fsAnim\.value = FULLSCREEN_EXPAND_END;[\s\S]{0,180}?requestAnimationFrame\(\(\) => \{[\s\S]{0,160}?requestAnimationFrame\(\(\) => \{[\s\S]{0,120}?lockRealLandscape\(\);/,
    '视频瞬间居中后约 1~2 帧立即锁系统横屏'
  );
  matches(
    /const lockRealLandscape = useCallback\(\(\) => \{[\s\S]{0,220}?OrientationLock\.LANDSCAPE/,
    '锁横屏走 OrientationLock.LANDSCAPE'
  );
  matches(/OrientationLock\.PORTRAIT_UP/, '退出全屏请求 PORTRAIT_UP');
  matches(/NavigationBar\.setVisibilityAsync\('hidden'\)/, '全屏隐藏导航栏（手势条）');
  matches(/NavigationBar\.setVisibilityAsync\('visible'\)/, '退出全屏恢复导航栏');
  matches(/setStatusBarHidden\(true, 'fade'\)/, '全屏隐藏状态栏');
  matches(/setStatusBarHidden\(false, 'fade'\)/, '退出全屏恢复状态栏');
  matches(/if \(!realFs\) return;/, '真横屏态再隐藏系统栏，避免拖慢系统旋转触发');
  assert.ok(
    !/scheduleOrientationResume/.test(player),
    '真横屏下 WebView 保持原逻辑尺寸，无需转屏后多次 resume 注入'
  );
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