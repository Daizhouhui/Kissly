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

check('P2-3: 双端横屏/全屏态点返回先锁竖屏再 router.back', () => {
  matches(/const leavePlayer = \(\) => \{/);
  matches(
    /if \(fullscreen \|\| landscape\) \{[\s\S]{0,260}?OrientationLock\.PORTRAIT_UP[\s\S]{0,180}?router\.back\(\)/,
    'leavePlayer locks PORTRAIT_UP before router.back'
  );
  assert.ok(
    !player.includes("Platform.OS === 'ios' && (fullscreen || landscape)"),
    'leavePlayer 不应只处理 iOS，Android 同样需要离开前锁竖屏'
  );
});

check('播放页左上返回按钮改用 leavePlayer，避免横屏直接 pop', () => {
  assert.ok(
    player.includes('<Pressable style={styles.headerPlain} onPress={leavePlayer} hitSlop={10}>'),
    '返回按钮应绑定 leavePlayer'
  );
  assert.ok(!player.includes('onPress={() => router.back()}'), '播放页不应再保留裸 router.back 返回按钮');
});

check('真全屏（物理横屏）隐藏状态栏与底部手势条，退出横屏恢复', () => {
  matches(/if \(!landscape\) return;/, '仅在横屏时隐藏系统栏');
  matches(/NavigationBar\.setVisibilityAsync\('hidden'\)/, '横屏隐藏导航栏（手势条）');
  matches(/NavigationBar\.setVisibilityAsync\('visible'\)/, '退出横屏恢复导航栏');
  matches(/setStatusBarHidden\(true, 'fade'\)/, '横屏隐藏状态栏');
  matches(/setStatusBarHidden\(false, 'fade'\)/, '退出横屏恢复状态栏');
  matches(
    /OrientationLock\.LANDSCAPE\)/,
    '进入全屏使用系统真横屏'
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