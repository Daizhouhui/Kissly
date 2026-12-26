import assert from 'node:assert/strict';
import fs from 'node:fs';

const player = fs.readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');
const hook = fs.readFileSync(
  new URL('../src/ui/player/usePlayerSettings.ts', import.meta.url),
  'utf8'
);
const transcript = fs.readFileSync(
  new URL('../src/ui/TranscriptList.tsx', import.meta.url),
  'utf8'
);
const overlay = fs.readFileSync(
  new URL('../src/ui/player/OverlayCueTokens.tsx', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

// S3 后半段的口径：逐词高亮 / 生词高亮这两个开关只由字幕子树消费，
// 播放页页面体不能再读它们——否则 usePlayerSettings 返回的旧对象会让开关"点了不生效"。
check('player page no longer reads the sunken highlight settings', () => {
  assert.doesNotMatch(player, /settings\.karaokeHighlight/);
  assert.doesNotMatch(player, /settings\.vocabularyHighlight/);
});

check('player page takes settings from the narrowed hook', () => {
  assert.match(player, /const settings = usePlayerSettings\(\);/);
  assert.doesNotMatch(player, /useAppStore\(\(state\) => state\.settings\)/);
});

check('the narrowed hook lists every sunken key', () => {
  assert.match(hook, /'karaokeHighlight'/);
  assert.match(hook, /'vocabularyHighlight'/);
  assert.match(hook, /'playerGestures'/);
});

// 「播放手势」同样下沉：页面体不得再读，手势层与注入桥各自订阅。
check('player page no longer reads the gesture switch', () => {
  assert.doesNotMatch(player, /(?<!getState\(\)\.)settings\.playerGestures/);
  assert.match(player, /useAppStore\.getState\(\)\.settings\.playerGestures/);
});

check('gesture layer subscribes the switch by itself', () => {
  const gestureLayer = fs.readFileSync(
    new URL('../src/ui/PlayerGestureLayer.tsx', import.meta.url),
    'utf8'
  );
  assert.match(gestureLayer, /state\.settings\.playerGestures/);
  assert.doesNotMatch(gestureLayer, /gestureEnabled: boolean/);
  assert.match(gestureLayer, /gestureAllowed/);
});

check('a null bridge injects the gesture flag into the webview', () => {
  const bridge = fs.readFileSync(
    new URL('../src/ui/player/PlayerGestureBridge.tsx', import.meta.url),
    'utf8'
  );
  assert.match(bridge, /state\.settings\.playerGestures/);
  assert.match(bridge, /__kissGesturesEnabled/);
  assert.match(bridge, /return null;/);
  assert.match(player, /<PlayerGestureBridge /);
});

check('the transcript subscribes the two highlight switches itself', () => {
  assert.match(transcript, /state\.settings\.karaokeHighlight/);
  assert.match(transcript, /state\.settings\.vocabularyHighlight/);
  assert.match(transcript, /\$\{karaokeHighlight\}\|\$\{vocabularyHighlight\}/);
});

check('the landscape overlay owns the karaoke clock', () => {
  assert.match(overlay, /useKaraokeClock\(/);
  assert.match(overlay, /state\.settings\.karaokeHighlight/);
  assert.match(overlay, /state\.settings\.vocabularyHighlight/);
});

check('the player no longer runs a karaoke clock of its own', () => {
  assert.doesNotMatch(player, /useKaraokeClock\(/);
  assert.doesNotMatch(player, /renderOverlayOriginalTokens/);
});

console.log(`player-settings-subscription: ${count} assertions passed`);