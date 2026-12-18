import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const player = readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}
function matches(pattern, label) {
  assert.ok(pattern.test(player), `expected player.tsx to contain: ${label || pattern}`);
}

check('iOS 卸载播放页时显式锁回竖屏，不再无条件 unlockAsync', () => {
  matches(
    /if \(Platform\.OS === 'ios'\) \{[\s\S]{0,400}?ScreenOrientation\.lockAsync\(ScreenOrientation\.OrientationLock\.PORTRAIT_UP\)[\s\S]{0,200}?\} else \{[\s\S]{0,120}?ScreenOrientation\.unlockAsync\(\)/,
    'iOS lock PORTRAIT_UP on unmount + Android unlockAsync'
  );
  const unlockCalls = player.match(/ScreenOrientation\.unlockAsync\(\)/g) || [];
  assert.equal(unlockCalls.length, 1, 'unlockAsync 只能保留在 Android 分支一处');
});

check('iOS 横屏/全屏态点返回：先锁竖屏再 router.back', () => {
  matches(/const leavePlayer = \(\) => \{/);
  matches(
    /Platform\.OS === 'ios' && \(fullscreen \|\| landscape\)[\s\S]{0,260}?OrientationLock\.PORTRAIT_UP[\s\S]{0,160}?router\.back\(\)/,
    'leavePlayer locks PORTRAIT_UP before router.back'
  );
});

check('播放页左上返回按钮改用 leavePlayer，避免横屏直接 pop', () => {
  assert.ok(
    player.includes('<Pressable style={styles.headerPlain} onPress={leavePlayer} hitSlop={10}>'),
    '返回按钮应绑定 leavePlayer'
  );
  assert.ok(!player.includes('onPress={() => router.back()}'), '播放页不应再保留裸 router.back 返回按钮');
});

console.log(`player-orientation: ${count} assertions passed`);