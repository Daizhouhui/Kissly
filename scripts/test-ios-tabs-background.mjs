import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * iOS 原生 Tab 宿主的三条硬约束：
 *
 * 1) 容器背景必须透明。react-native-screens 的原生 UITabBarController 默认把
 *    controller.view.backgroundColor 刷成 UIColor.systemBackgroundColor
 *    （node_modules/react-native-screens/ios/tabs/host/RNSTabsHostComponentView.mm），
 *    深色纯黑 / 浅色纯白，把 App 根背景的氛围光整块盖住。
 * 2) 首页必须关掉自动内容内边距。native tabs 会把第一个滚动视图的
 *    contentInsetAdjustmentBehavior 从 never 改成 automatic
 *    （react-native-screens/ios/helpers/scroll-view/RNSScrollViewHelper.mm），
 *    iOS 于是又叠一层安全区内边距，搜索栏和头像之间凭空多出一段空白。
 * 3) 原生界面风格要跟 App 主题走，否则深色 App 会压着浅色毛玻璃底栏。
 */

const layout = readFileSync(
  new URL('../app/(tabs)/_layout.tsx', import.meta.url),
  'utf8'
);
const home = readFileSync(new URL('../app/(tabs)/index.tsx', import.meta.url), 'utf8');
const root = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');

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

check('首页 Tab 必须关掉自动内容内边距', () => {
  assert.ok(
    /<NativeTabs\.Trigger name="index" disableAutomaticContentInsets>/.test(layout),
    '首页 trigger 需要 disableAutomaticContentInsets，竖向位置全部交给 JS 计算'
  );
});

check('Android Tabs 的 scene 背景必须保持透明', () => {
  assert.ok(
    /sceneStyle:\s*\{\s*backgroundColor:\s*'transparent'\s*\}/.test(layout),
    'Android 侧 sceneStyle 需保持 transparent，氛围光才能透出'
  );
});

check('关闭自动内边距后 iOS 底部安全区必须补回', () => {
  assert.ok(
    /paddingBottom:\s*Platform\.OS === 'ios' \? 96 \+ insets\.bottom : 96/.test(home),
    'iOS 悬浮玻璃底栏不再自动预留底部空间，paddingBottom 要补上 insets.bottom'
  );
});

check('原生界面风格必须同步 App 主题', () => {
  assert.ok(
    /Appearance\.setColorScheme\(themePreference === 'system' \? 'auto' : themePreference\)/.test(
      root
    ),
    'iOS 需要按 settings.theme 调 Appearance.setColorScheme，底栏玻璃才会跟着深/浅色走'
  );
});

console.log(`ios-tabs-background: ${count} checks passed`);