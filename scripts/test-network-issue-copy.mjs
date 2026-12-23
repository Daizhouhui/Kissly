/**
 * 网络异常文案必须在视频 / 字幕 / 列表三处保持一致口径，并且离线、被拦、慢
 * 三种情况给不同结论。这里锁住文案映射，避免以后页面各自改一句。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const mobileRoot = resolve(scriptDir, '..');

const source = readFileSync(
  resolve(mobileRoot, 'src/core/loadIssueCopy.ts'),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const module = { exports: {} };
vm.runInNewContext(compiled, {
  module,
  exports: module.exports,
  // 简体中文就是 tr() 的源文案，测试里直接返回 key 即可。
  require: (id) => {
    if (id === './i18n') return { tr: (text) => text };
    throw new Error(`unexpected require: ${id}`);
  },
});

const { videoIssueCopy, captionIssueCopy, feedIssueCopy, loadIssueCopy } =
  module.exports;

// vm 里创建的对象与本 realm 原型不同，比较前先转成普通对象。
const plain = (value) => JSON.parse(JSON.stringify(value));
const expect = (actual, expected, label) =>
  assert.deepEqual(plain(actual), expected, label);

// 播放器原有文案必须不变（回归保护）。
expect(
  videoIssueCopy('offline'),
  {
    icon: 'wifi-off',
    title: '网络未连接',
    message: '请检查 Wi-Fi 或移动数据后重试。',
  },
  'video/offline'
);
expect(
  videoIssueCopy('blocked'),
  {
    icon: 'wifi-off',
    title: '视频加载超时',
    message: '连不上 YouTube，请检查网络或 VPN 后重试。',
  },
  'video/blocked'
);
expect(
  videoIssueCopy('slow'),
  {
    icon: 'timer-outline',
    title: '视频加载超时',
    message: '网络较慢，视频还没加载出来，请稍后重试。',
  },
  'video/slow'
);

expect(
  captionIssueCopy('offline'),
  { icon: 'wifi-off', title: '字幕加载失败', message: '网络未连接' },
  'caption/offline'
);
expect(
  captionIssueCopy('blocked'),
  {
    icon: 'wifi-off',
    title: '字幕加载失败',
    message: '连不上 YouTube，请检查网络或 VPN',
  },
  'caption/blocked'
);
expect(
  captionIssueCopy('slow'),
  { icon: 'timer-outline', title: '字幕加载失败', message: '网络较慢，请稍后重试' },
  'caption/slow'
);

// 列表首屏：断网 / 被拦 / 慢 必须给三句不同的话，且都能指向“重试”。
expect(
  feedIssueCopy('offline'),
  {
    icon: 'wifi-off',
    title: '网络未连接',
    message: '请检查 Wi-Fi 或移动数据后重试。',
  },
  'feed/offline'
);
expect(
  feedIssueCopy('blocked'),
  {
    icon: 'wifi-off',
    title: '内容加载失败',
    message: '连不上 YouTube，请检查网络或 VPN 后重试。',
  },
  'feed/blocked'
);
expect(
  feedIssueCopy('slow'),
  { icon: 'timer-outline', title: '内容加载失败', message: '网络较慢，请稍后重试。' },
  'feed/slow'
);

const messages = ['offline', 'blocked', 'slow'].map(
  (kind) => feedIssueCopy(kind).message
);
assert.equal(new Set(messages).size, 3, '三种结论不能共用同一句文案');

// 每个结论都要有标题与说明，不能留空给页面。
for (const kind of ['offline', 'blocked', 'slow']) {
  for (const subject of ['video', 'caption', 'feed']) {
    const copy = loadIssueCopy(subject, kind);
    assert.ok(copy.title && copy.message, `${subject}/${kind} 文案为空`);
    assert.ok(
      copy.icon === 'wifi-off' || copy.icon === 'timer-outline',
      `${subject}/${kind} 图标非法：${copy.icon}`
    );
  }
}

// 分发函数必须与直接调用一致。
assert.deepEqual(
  plain(loadIssueCopy('feed', 'blocked')),
  plain(feedIssueCopy('blocked'))
);
assert.deepEqual(
  plain(loadIssueCopy('video', 'slow')),
  plain(videoIssueCopy('slow'))
);
assert.deepEqual(
  plain(loadIssueCopy('caption', 'offline')),
  plain(captionIssueCopy('offline'))
);

console.log('network-issue-copy: 全部断言通过');