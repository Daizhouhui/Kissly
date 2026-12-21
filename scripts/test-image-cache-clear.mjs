import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const cacheScreen = readFileSync(resolve(scriptDir, '../app/settings/cache.tsx'), 'utf8');
const videoStage = readFileSync(resolve(scriptDir, '../src/ui/VideoStage.tsx'), 'utf8');
const i18nSource = readFileSync(resolve(scriptDir, '../src/core/i18n.ts'), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('图片缓存清理同时清理 expo-image 内存缓存与磁盘缓存', () => {
  assert.ok(cacheScreen.includes("import { Image } from 'expo-image'"));
  assert.ok(cacheScreen.includes('Image.clearMemoryCache()'));
  assert.ok(cacheScreen.includes('Image.clearDiskCache()'));
});

check('缓存管理页提供独立图片缓存卡片并覆盖头像、封面、大图与海报', () => {
  assert.ok(cacheScreen.includes("t('cache.imageTitle')"));
  assert.ok(cacheScreen.includes('onPress={clearImageCacheOnly}'));
  assert.ok(cacheScreen.includes('t(\'cache.imageClearBody\')'));
  assert.ok(i18nSource.includes("'cache.imageSubtitle': '头像、视频封面、首页大图与播放页海报'"));
  assert.ok(i18nSource.includes('Avatars, video covers, home posters and player posters'));
});

check('清理全部缓存会同时清理文字缓存与图片缓存', () => {
  assert.ok(cacheScreen.includes('Promise.all([clearAllCacheCategories(), clearImageCaches()])'));
  assert.ok(!cacheScreen.includes("if (stats.totalBytes === 0)"));
});

check('播放页预加载海报统一使用 expo-image，避免图片缓存分散到旧 RN Image 缓存', () => {
  assert.ok(videoStage.includes("import { Image } from 'expo-image'"));
  assert.ok(!/import[^\n]*\bImage\b[^\n]*from 'react-native'/.test(videoStage));
  assert.ok(videoStage.includes('cachePolicy="memory-disk"'));
});

console.log(`image-cache-clear: ${count} checks passed`);