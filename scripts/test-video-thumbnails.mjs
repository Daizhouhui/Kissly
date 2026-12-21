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

const { videoThumbnailCandidates, highResolutionThumbnail } = loadTs(
  resolve(scriptDir, '../src/core/videoThumbnails.ts')
);
const videoCardSource = readFileSync(resolve(scriptDir, '../src/ui/VideoCard.tsx'), 'utf8');
const videoStageSource = readFileSync(resolve(scriptDir, '../src/ui/VideoStage.tsx'), 'utf8');
const homeSource = readFileSync(resolve(scriptDir, '../app/(tabs)/index.tsx'), 'utf8');
const playerSource = readFileSync(resolve(scriptDir, '../app/player.tsx'), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('低清原地址会先升级到 maxresdefault / hq720，再回退原地址和 hqdefault', () => {
  const low = 'https://i.ytimg.com/vi/abc123/hqdefault.jpg';
  assert.deepEqual(Array.from(videoThumbnailCandidates('abc123', low)), [
    'https://i.ytimg.com/vi/abc123/maxresdefault.jpg',
    'https://i.ytimg.com/vi/abc123/hq720.jpg',
    low,
  ], '低清原地址与 hqdefault 相同，应去重后保留一份兜底');
  assert.equal(highResolutionThumbnail('abc123', low), 'https://i.ytimg.com/vi/abc123/maxresdefault.jpg');
});

check('原地址已是高清图时优先保留，避免丢失自定义封面或签名地址', () => {
  const custom = 'https://i.ytimg.com/vi/abc123/hq720_custom_1.jpg?sqp=xyz&rs=abc';
  assert.deepEqual(Array.from(videoThumbnailCandidates('abc123', custom)), [
    custom,
    'https://i.ytimg.com/vi/abc123/maxresdefault.jpg',
    'https://i.ytimg.com/vi/abc123/hq720.jpg',
    'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
  ]);
  const maxres = 'https://i.ytimg.com/vi/abc123/maxresdefault.webp';
  assert.equal(videoThumbnailCandidates('abc123', maxres)[0], maxres);
});

check('没有原地址也能按 videoId 生成高清候选并去重', () => {
  assert.deepEqual(Array.from(videoThumbnailCandidates('abc123')), [
    'https://i.ytimg.com/vi/abc123/maxresdefault.jpg',
    'https://i.ytimg.com/vi/abc123/hq720.jpg',
    'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
  ]);
  assert.deepEqual(Array.from(videoThumbnailCandidates('', '')), []);
  assert.equal(
    highResolutionThumbnail('', 'https://example.com/poster.jpg'),
    'https://example.com/poster.jpg'
  );
});

check('首页大图卡片和播放页加载海报都接入高清候选与失败回退', () => {
  assert.ok(videoCardSource.includes('videoThumbnailCandidates(item.videoId, item.thumbnail)'));
  assert.ok(videoCardSource.includes('onError={handleThumbnailError}'));
  assert.ok(videoStageSource.includes('videoThumbnailCandidates(videoId, posterUrl)'));
  assert.ok(videoStageSource.includes('onError={handlePosterError}'));
  assert.ok(!videoStageSource.includes('/hqdefault.jpg'));
  assert.ok(homeSource.includes('poster: item.thumbnail ||'));
  assert.ok(playerSource.includes('posterUrl={initialPoster}'));
});

console.log(`video-thumbnails: ${count} checks passed`);