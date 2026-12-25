import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * 双端 Tab 容器必须透明，否则根背景（氛围光）会被盖住。
 *
 * iOS 走 expo-router 的 NativeTabs（react-native-screens 的原生 UITabBarController），
 * 原生容器默认把 controller.view.backgroundColor 刷成 UIColor.systemBackgroundColor：
 *   node_modules/react-native-screens/ios/tabs/host/RNSTabsHostComponentView.mm
 * 深色纯黑 / 浅色纯白，整块不透明，首页的靛蓝氛围光在首屏就看不见，只剩滑到
 * 搜索栏吸顶时首页自绘的 header backdrop。所以 iOS 分支必须显式置透明。
 */

const layout = readFileSync(
  new URL('../app/(tabs)/_layout.tsx', import.meta.url),
  'utf8'
);

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('iOS NativeTabs 的原生容器背景必须置透明', () => {
  assert.ok(layout.includes('<NativeTabs'), 'iOS 分支应继续使用 NativeTabs');
  assert.ok(
    /unstable_nativeProps=\{\{\s*nativeContainerStyle:\s*\{\s*backgroundColor:\s*'transparent'\s*\}/.test(
      layout
    ),
    '必须传 unstable_nativeProps.nativeContainerStyle.backgroundColor = transparent'
  );
});

check('Android Tabs 的 scene 背景必须保持透明', () => {
  assert.ok(
    /sceneStyle:\s*\{\s*backgroundColor:\s*'transparent'\s*\}/.test(layout),
    'Android 侧 sceneStyle 需保持 transparent，氛围光才能透出'
  );
});

console.log(`ios-tabs-background: ${count} checks passed`);