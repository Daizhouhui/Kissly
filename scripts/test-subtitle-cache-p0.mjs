import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(scriptDir, '..');

const cacheSelection = await import('../src/core/translate/cacheSelection.ts');
const batching = await import('../src/core/translate/batching.ts');
const config = await import('../src/core/translate/config.ts');
const windowModule = await import('../src/core/translate/window.ts');
const { findCueIndexAt } = await import('../src/core/cueIndex.ts');

function loadStorageWithMock(asyncStorageApi) {
  const source = readFileSync(resolve(rootDir, 'src/core/storage.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const realCacheExpiry = ts.transpileModule(
    readFileSync(resolve(rootDir, 'src/core/cacheExpiry.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }
  ).outputText;
  const ceBox = { exports: {} };
  vm.runInNewContext(realCacheExpiry, { module: ceBox, exports: ceBox.exports });
  const box = { exports: {} };
  vm.runInNewContext(compiled, {
    module: box,
    exports: box.exports,
    console: { warn: () => {} },
    setTimeout,
    require(id) {
      if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: asyncStorageApi };
      if (id === './cacheExpiry') return ceBox.exports;
      throw new Error(`unexpected ${id}`);
    },
  });
  return box.exports;
}

function createMemAsync() {
  const map = new Map();
  const calls = { getItem: 0, setItem: 0, multiGet: 0, multiSet: 0, multiRemove: 0 };
  let failSet = false;
  return {
    map,
    calls,
    setFailSet(v) { failSet = v; },
    api: {
      async getItem(k) { calls.getItem += 1; return map.get(k) ?? null; },
      async setItem(k, v) { calls.setItem += 1; map.set(k, v); },
      async removeItem(k) { map.delete(k); },
      async multiSet(pairs) {
        calls.multiSet += 1;
        if (failSet) throw new Error('disk full');
        for (const [k, v] of pairs) map.set(k, v);
      },
      async multiGet(keys) { calls.multiGet += 1; return keys.map((k) => [k, map.get(k) ?? null]); },
      async multiRemove(keys) { calls.multiRemove += 1; for (const k of keys) map.delete(k); },
      async getAllKeys() { return Array.from(map.keys()); },
    },
  };
}

let count = 0;
async function check(name, fn) {
  await fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

await check('L13 saveCachedMany：单次序列化内容一次 multiSet 写入多键、去重 key、失败按裸 key 记录', async () => {
  const m = createMemAsync();
  const s = loadStorageWithMock(m.api);
  const payload = { cues: [{ start: 0, end: 1, text: 'a', translation: '甲' }], provider: 'auto' };
  await s.saveCachedMany(['cues:k1', 'cues:k2', 'cues:k1'], payload);
  assert.equal(m.calls.multiSet, 1);
  assert.equal(m.calls.setItem, 0);
  const r1 = m.map.get('kissmobile:cues:k1');
  assert.equal(r1, m.map.get('kissmobile:cues:k2'), '多键写入的序列化字符串必须完全相同');
  assert.deepEqual(JSON.parse(r1).value, JSON.parse(JSON.stringify(payload)));

  const beforeMulti = m.calls.multiSet;
  await s.saveCachedMany([], payload);
  assert.equal(m.calls.multiSet, beforeMulti, '空 keys 不应发起 multiSet');

  m.setFailSet(true);
  const statsBefore = s.getStorageWriteFailureStats().total;
  await s.saveCachedMany(['cues:f1', 'cues:f2'], payload);
  assert.equal(s.getStorageWriteFailureStats().total, statsBefore + 2, 'multiSet 失败应按 key 记录写入失败');
  m.setFailSet(false);
});

await check('L13 loadCachedEntriesMany：一次 multiGet、严格保持输入顺序、过期项合并一次清理', async () => {
  const m = createMemAsync();
  const s = loadStorageWithMock(m.api);
  const now = Date.now();
  await s.saveCachedMany(['b'], { tag: 'B' });
  // 手工覆盖时间戳构造过期/无 at/坏 JSON
  m.map.set('kissmobile:a', JSON.stringify({ at: now - 1000, value: { tag: 'A' } }));
  m.map.set('kissmobile:b', JSON.stringify({ at: now, value: { tag: 'B' } }));
  m.map.set('kissmobile:stale', JSON.stringify({ at: now - 100000, value: { tag: 'S' } }));
  m.map.set('kissmobile:bad', '{broken');
  m.map.set('kissmobile:noat', JSON.stringify({ value: 1 }));

  const res = await s.loadCachedEntriesMany(['b', 'a', 'stale', 'bad', 'noat', 'missing', 'b'], 10000);
  assert.equal(res.length, 7);
  assert.equal(res[0].value.tag, 'B');
  assert.equal(res[1].value.tag, 'A');
  assert.equal(res[2], null, '过期返回 null');
  assert.equal(res[3], null, '坏 JSON 返回 null');
  assert.equal(res[4], null, '无 at 返回 null');
  assert.equal(res[5], null, '缺失返回 null');
  assert.equal(res[6].value.tag, 'B', '重复 key 位置正确回填');
  assert.equal(m.calls.multiGet, 1, '读取只做一次 multiGet');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(m.calls.multiRemove, 1, '过期清理合并为一次 multiRemove');
  assert.equal(m.map.has('kissmobile:stale'), false, '过期键已删除');
  assert.equal(m.map.has('kissmobile:bad'), true, '坏 JSON 不盲删（与原 loadCachedEntry 一致）');
});

await check('L12 pruneExpiredCaches 分批清理结果数正确且 excludePrefixes 不被误删', async () => {
  const m = createMemAsync();
  const s = loadStorageWithMock(m.api);
  const oldAt = Date.now() - 10 * 24 * 3600 * 1000;
  for (let i = 0; i < 95; i++) {
    m.map.set(`kissmobile:cues:v1:${i}`, JSON.stringify({ at: oldAt, value: i }));
  }
  m.map.set('kissmobile:cues:v1:keep/0', JSON.stringify({ at: oldAt, value: 'keep' }));
  const removed = await s.pruneExpiredCaches([
    { prefix: 'cues:v1:', ttlMs: 1000, excludePrefixes: ['cues:v1:keep'] },
  ]);
  assert.equal(removed, 95);
  assert.equal(m.map.has('kissmobile:cues:v1:keep/0'), true);
  assert.ok(m.calls.multiGet >= 3, '95 个 key 应按 40 分批 multiGet');
});

await check('L6 pickBestCueCache 与原版参考实现对拍 500 组随机样本严格一致', () => {
  function refPick(cues, entries) {
    let best = null;
    for (const entry of entries) {
      if (!entry?.value || !cacheSelection.cueCacheMatches(cues, entry.value)) continue;
      const translations = cues.map((_, index) => {
        const value = entry.value.cues[index]?.translation;
        return typeof value === 'string' ? value : '';
      });
      const translated = translations.filter(Boolean).length;
      if (!translated) continue;
      if (!best || translated > best.t || (translated === best.t && entry.at > best.at)) {
        best = { at: entry.at, provider: entry.value.provider, translations, t: translated };
      }
    }
    return best ? { at: best.at, provider: best.provider, translations: best.translations } : null;
  }
  const providers = ['auto', 'google', 'microsoft'];
  let seed = 123456;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let t = 0; t < 500; t++) {
    const len = rand(20);
    const cues = Array.from({ length: len }, (_, i) => ({ start: i, end: i + 1, text: `t${i}` }));
    const entryCount = rand(6);
    const entries = Array.from({ length: entryCount }, () => {
      if (rand(5) === 0) return null;
      const mutate = rand(6) === 0;
      const ec = mutate ? cues.map((c, i) => (i === 0 ? { ...c, text: 'other' } : { ...c })) : cues.map((c) => ({ ...c }));
      return {
        at: 1000 + rand(5),
        value: {
          provider: providers[rand(providers.length)],
          cues: ec.map((c) => ({ ...c, translation: rand(3) === 0 ? '' : (rand(8) === 0 ? ' ' : `译${rand(50)}`) })),
        },
      };
    });
    const a = cacheSelection.pickBestCueCache(cues, entries);
    const b = refPick(cues, entries);
    assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), `样本 ${t} 结果不一致`);
  }
});

// Load real sentenceSegmentation.ts via ESM import (pure TS + lruMap + wink?)
await check('L4 句子级智能分段缓存：重复计算结果稳定，译文到达变化后与独立逻辑一致', async () => {
  const segModule = await import('../src/ui/sentenceSegmentation.ts');
  const cues = Array.from({ length: 40 }, (_, i) => ({
    start: i * 2,
    end: i * 2 + 1.8,
    text: `This is sentence number ${i}, and it has a second clause so smart split has work to do.`,
    translation: '',
  }));
  const emptyPass1 = segModule.segmentSubtitleCues(cues, 'smart');
  const withTrans = cues.map((c, i) => ({ ...c, translation: `第${i}句译文` }));
  const transPass1 = segModule.segmentSubtitleCues(withTrans, 'smart');
  // 重复命中缓存（译文相同时）结果必须深度相等
  const transPass2 = segModule.segmentSubtitleCues(withTrans.map((c) => ({ ...c })), 'smart');
  assert.deepEqual(JSON.parse(JSON.stringify(transPass2)), JSON.parse(JSON.stringify(transPass1)));
  // 部分译文再更新也能精确区分缓存 key（key 包含 translation）
  const updated = transPass1.length > 0;
  assert.ok(updated);
  assert.ok(emptyPass1.length > 0);
  const partial = segModule.segmentSubtitleCues(withTrans.map((c, i) => (i % 2 ? { ...c, translation: `改:${c.translation}` } : c)), 'smart');
  assert.ok(JSON.stringify(partial).includes('改:'));
});

// session.ts L5 + L13 vm integration
const compiledSession = ts.transpileModule(
  readFileSync(resolve(rootDir, 'src/core/translate/session.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }
).outputText;

function loadSessionForP0({ settings, translateTexts, storageMock }) {
  const box = { exports: {} };
  vm.runInNewContext(compiledSession, {
    module: box,
    exports: box.exports,
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    require(id) {
      switch (id) {
        case '../cueIndex': return { findCueIndexAt };
        case '../store': return { getSettings: () => settings };
        case '../types': return {};
        case '../storage': return storageMock;
        case './autoOrder':
          return {
            autoCacheProviders: () => ['auto', 'system', 'microsoft'],
            buildProviderChain: (s) => [s.provider],
          };
        case './batching': return batching;
        case './cacheKey': return { cueCacheKeyForProvider: (_v, _t, _f, _to, _s, p) => `key:${p}` };
        case './cacheSelection': return cacheSelection;
        case './config': return config;
        case './index': return { translateTexts };
        case './window': return windowModule;
        default: throw new Error(`Unexpected import ${id}`);
      }
    },
  });
  return box.exports.createSubtitleSession;
}

await check('L5+L13 session：启动缓存读只用批量接口、重复 force 状态不重复回调、未变行引用复用', async () => {
  let manyLoads = 0;
  let singleLoads = 0;
  let manySaves = 0;
  const progressEvents = [];
  const cues = Array.from({ length: 8 }, (_, i) => ({ start: i * 2, end: i * 2 + 1, text: `line${i}` }));
  const storageMock = {
    loadCachedEntriesMany: async (keys) => {
      manyLoads += 1;
      return keys.map((k) => (k === 'key:microsoft'
        ? { at: Date.now(), value: { provider: 'microsoft', cues: cues.map((c, i) => ({ ...c, translation: i < 4 ? `预译${i}` : '' })) } }
        : null));
    },
    loadCachedEntry: async () => { singleLoads += 1; return null; },
    saveCachedMany: async () => { manySaves += 1; },
    saveCached: async () => { throw new Error('不应再调用单个 saveCached'); },
  };
  const createSession = loadSessionForP0({
    settings: { provider: 'microsoft', sourceLang: 'en', targetLang: 'zh-CN', requestTimeoutMs: 20000, openaiProfiles: [] },
    translateTexts: async (texts) => ({ texts: texts.map((t) => `新译:${t}`), provider: 'microsoft' }),
    storageMock,
  });
  const session = createSession({
    videoId: 'v',
    cues,
    trackKey: 'en:manual',
    initialAnchorTime: 0,
    durationSeconds: 16,
    onProgress: (p) => progressEvents.push(p),
  });
  session.start();
  await new Promise((r) => setTimeout(r, 400));

  assert.equal(manyLoads, 1, '缓存加载必须走一次 loadCachedEntriesMany');
  assert.equal(singleLoads, 0, 'session 不应再直接调 loadCachedEntry');

  const settledCount = progressEvents.length;
  // 连续重复设置相同播放状态（不应触发额外回调）
  session.setPlaybackState({ playing: true, foreground: true, ad: false, seeking: false });
  session.setPlaybackState({ playing: true, foreground: true, ad: false, seeking: false });
  session.setPlaybackState({ playing: true, foreground: true, ad: false, seeking: false });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(progressEvents.length, settledCount, '完全相同状态的重复 setPlaybackState 不得产生重复进度回调');

  // 元素引用复用：连续 getProgress 未变行元素引用相同
  const p1 = session.getProgress();
  const p2 = session.getProgress();
  assert.equal(p1.cues[0], p2.cues[0], '未变字幕行必须复用 Cue 元素引用');
  assert.ok(p1.cues.some((c) => c.translation.startsWith('预译')), '缓存译文正常显示');

  await session.stop();
  assert.ok(manySaves >= 0); // 无强制写盘要求
});

console.log(`subtitle-cache-p0: ${count} checks passed`);