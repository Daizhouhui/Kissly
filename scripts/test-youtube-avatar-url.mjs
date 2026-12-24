import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requirePackage = createRequire(resolve(scriptDir, '../package.json'));

function loadTs(file) {
  const absolute = resolve(file);
  const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    console,
    require: requirePackage,
  });
  return module.exports;
}

const {
  YOUTUBE_AVATAR_SIZE,
  upgradeYoutubeAvatarUrl,
  normalizeYoutubeAvatarUrl,
} = loadTs(resolve(scriptDir, '../src/ui/youtube-avatar-url.ts'));

const files = {
  home: readFileSync(resolve(scriptDir, '../app/(tabs)/index.tsx'), 'utf8'),
  // 首页频道头像条在数据/视图解耦后搬到了 FeedHeader，两者一起算「首页」。
  homeFeedHeader: readFileSync(
    resolve(scriptDir, '../src/ui/feed/FeedHeader.tsx'),
    'utf8'
  ),
  subscriptions: readFileSync(resolve(scriptDir, '../app/subscriptions.tsx'), 'utf8'),
  channel: readFileSync(resolve(scriptDir, '../app/channel.tsx'), 'utf8'),
  addSub: readFileSync(resolve(scriptDir, '../app/add-subscription.tsx'), 'utf8'),
  // 频道头像升级逻辑随组件搬到 src/ui/ChannelAvatar.tsx。
  channelAvatar: readFileSync(
    resolve(scriptDir, '../src/ui/ChannelAvatar.tsx'),
    'utf8'
  ),
  account:
    readFileSync(resolve(scriptDir, '../app/youtube-account.tsx'), 'utf8') +
    '\n' +
    // 登录/导入状态机已抽到 src/hooks/useYoutubeLoginFlow.ts，升级断言跟着走。
    readFileSync(
      resolve(scriptDir, '../src/hooks/useYoutubeLoginFlow.ts'),
      'utf8'
    ) +
    '\n' +
    // 小头像组件已抽到 src/ui/youtube/YoutubeAvatar.tsx，升级断言跟着组件走。
    readFileSync(resolve(scriptDir, '../src/ui/youtube/YoutubeAvatar.tsx'), 'utf8'),
  me: readFileSync(resolve(scriptDir, '../app/(tabs)/me.tsx'), 'utf8'),
};

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('默认档位是 400，并把 s176 升级为 s400 且保留后缀参数', () => {
  assert.equal(YOUTUBE_AVATAR_SIZE, 400);
  const input = 'https://yt3.ggpht.com/abc=s176-c-k-c0x00ffffff-no-rj-mo';
  assert.equal(
    upgradeYoutubeAvatarUrl(input),
    'https://yt3.ggpht.com/abc=s400-c-k-c0x00ffffff-no-rj-mo'
  );
  assert.equal(normalizeYoutubeAvatarUrl(input), 'https://yt3.ggpht.com/abc=s400-c-k-c0x00ffffff-no-rj-mo');
});

check('支持 googleusercontent、协议相对地址、不同旧尺寸及无尺寸地址', () => {
  const google = 'https://yt3.googleusercontent.com/ytc/ABC=s176-c-k-c0x00ffffff-no-rj-mo';
  assert.equal(
    upgradeYoutubeAvatarUrl(google),
    'https://yt3.googleusercontent.com/ytc/ABC=s400-c-k-c0x00ffffff-no-rj-mo'
  );
  assert.equal(
    upgradeYoutubeAvatarUrl('//yt3.ggpht.com/abc=s900-c-k-c0x00ffffff-no-rj'),
    'https://yt3.ggpht.com/abc=s400-c-k-c0x00ffffff-no-rj'
  );
  assert.equal(
    upgradeYoutubeAvatarUrl('https://yt3.ggpht.com/abc=s176?foo=1'),
    'https://yt3.ggpht.com/abc=s400?foo=1'
  );
  assert.equal(
    upgradeYoutubeAvatarUrl('https://yt3.ggpht.com/abc'),
    'https://yt3.ggpht.com/abc'
  );
  assert.equal(
    upgradeYoutubeAvatarUrl('https://yt3.ggpht.com/abc=s176', 240),
    'https://yt3.ggpht.com/abc=s240'
  );
});

check('拒绝非白名单域名、http 与空值，保持安全校验', () => {
  assert.equal(upgradeYoutubeAvatarUrl('https://evil.example/abc=s176'), '');
  assert.equal(upgradeYoutubeAvatarUrl('http://yt3.ggpht.com/abc=s176'), '');
  assert.equal(upgradeYoutubeAvatarUrl('javascript:alert(1)'), '');
  assert.equal(upgradeYoutubeAvatarUrl(''), '');
  assert.equal(upgradeYoutubeAvatarUrl(null), '');
});

check('首页、订阅管理、频道页、搜索页、账号导入页、我的页全部接入升级', () => {
  assert.ok(files.homeFeedHeader.includes('upgradeYoutubeAvatarUrl(sub.avatar)'));
  assert.ok(files.subscriptions.includes('upgradeYoutubeAvatarUrl(item.avatar)'));
  assert.ok(files.channel.includes('upgradeYoutubeAvatarUrl(params.avatar)'));
  assert.ok(files.channelAvatar.includes('upgradeYoutubeAvatarUrl(uri)'));
  assert.ok(files.addSub.includes('upgradeYoutubeAvatarUrl(channel.avatar)'));
  assert.ok(files.account.includes('upgradeYoutubeAvatarUrl(uri)'));
  // 头像组件仍把 http 头像强制升级成 https（明文图片会被系统拦掉）。
  assert.ok(files.channelAvatar.includes("replace(/^http:\\/\\//i, 'https://')"));
  assert.ok(files.account.includes('upgradeYoutubeAvatarUrl(item.avatar)'));
  assert.ok(files.me.includes('upgradeYoutubeAvatarUrl(youtubeAvatar)'));
});

check('没有残留直接渲染旧 s176 头像地址的入口', () => {
  assert.ok(!files.homeFeedHeader.includes('source={{ uri: sub.avatar }}'));
  assert.ok(!files.subscriptions.includes('source={{ uri: item.avatar }}'));
  assert.ok(files.channel.includes('const avatar = upgradeYoutubeAvatarUrl(params.avatar)'));
  assert.ok(!files.account.includes('source={{ uri }}'));
  assert.ok(!files.me.includes('source={{ uri: youtubeAvatar }}'));
});

console.log(`youtube-avatar-url: ${count} checks passed`);