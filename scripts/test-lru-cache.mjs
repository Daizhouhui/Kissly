import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { setLru, touchLru } = await import('../src/core/lruMap.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('OPT-O7: setLru 超限只淘汰最久未使用条目，不整表清空', () => {
  const map = new Map();
  setLru(map, 'a', 1, 3);
  setLru(map, 'b', 2, 3);
  setLru(map, 'c', 3, 3);
  assert.deepEqual([...map.keys()], ['a', 'b', 'c']);
  setLru(map, 'd', 4, 3);
  assert.deepEqual([...map.keys()], ['b', 'c', 'd'], '只淘汰 a，保留其余热数据');
  assert.equal(map.get('a'), undefined);
  assert.equal(map.get('b'), 2);
});

check('OPT-O7: touchLru 命中后把条目移到末尾，淘汰对象随之变化', () => {
  const map = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  touchLru(map, 'a');
  assert.deepEqual([...map.keys()], ['b', 'c', 'a']);
  setLru(map, 'd', 4, 3);
  assert.deepEqual([...map.keys()], ['c', 'a', 'd'], 'b 成为最久未使用被淘汰');
  // 不存在的 key 不改变顺序和大小
  touchLru(map, 'missing');
  assert.deepEqual([...map.keys()], ['c', 'a', 'd']);
});

check('OPT-O7: 覆盖已有 key 不增长 size；非法 limit 至少保留 1 条', () => {
  const map = new Map();
  setLru(map, 'a', 1, 2);
  setLru(map, 'b', 2, 2);
  setLru(map, 'a', 10, 2);
  assert.deepEqual([...map.entries()], [
    ['b', 2],
    ['a', 10],
  ]);
  setLru(map, 'c', 3, 0);
  assert.deepEqual([...map.keys()], ['c']);
  setLru(map, 'd', 4, -5);
  assert.deepEqual([...map.keys()], ['d']);
});

check('OPT-O7: 分段/分析缓存接入 LRU，不再满员 clear()', () => {
  const source = readFileSync(
    new URL('../src/ui/sentenceSegmentation.ts', import.meta.url),
    'utf8'
  );
  assert.ok(source.includes("from '../core/lruMap'"));
  assert.ok(source.includes('setLru(analysisCache, text, result, ANALYSIS_CACHE_LIMIT)'));
  assert.ok(source.includes('touchLru(analysisCache, text)'));
  assert.ok(source.includes('setLru(cueSegmentCache, key, segments, CUE_SEGMENT_CACHE_LIMIT)'));
  assert.ok(source.includes('touchLru(cueSegmentCache, key)'));
  assert.ok(!source.includes('analysisCache.clear()'), '分析缓存不应整表清空');
  assert.ok(!source.includes('cueSegmentCache.clear()'), 'cue 分段缓存不应整表清空');
});

console.log(`lru-cache: ${count} checks passed`);