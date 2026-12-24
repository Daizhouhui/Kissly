import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const rec = await import('../src/core/subscriptions/recommendations.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('profileFor: 学习语言有档案就用，没有就退回英文', () => {
  assert.equal(rec.profileFor('ja').code, 'ja');
  assert.equal(rec.profileFor('en').name, 'English');
  assert.equal(rec.profileFor('zz-unknown').code, 'en');
  assert.equal(rec.profileFor('').code, 'en');
});

check('buildCategories: 每个蓝图都能生成分类，id 与顺序保持不变', () => {
  const categories = rec.buildCategories('ja');
  assert.equal(categories.length, rec.CATEGORY_BLUEPRINTS.length);
  assert.deepEqual(
    categories.map((item) => item.id),
    rec.CATEGORY_BLUEPRINTS.map((item) => item.id)
  );
  assert.equal(categories[0].id, 'all');
});

check('buildCategories: {lang} 占位符全部替换成目标语言名，不留占位', () => {
  const profile = rec.profileFor('ja');
  const categories = rec.buildCategories('ja');
  const text = categories.flatMap((item) => item.queries).join('\n');
  assert.ok(!text.includes('{lang}'));
  assert.ok(categories[0].queries.includes(`${profile.name} learning`));
});

check('buildCategories: vlog 分类用该语言的 vlog 检索词', () => {
  const profile = rec.profileFor('ja');
  const vlog = rec.buildCategories('ja').find((item) => item.id === 'vlog');
  assert.deepEqual(vlog.queries, profile.vlogQueries);
});

check('buildCategories: 只有全部/教育要求命中学习词，其他垂类不再卡关键词', () => {
  const categories = rec.buildCategories('ja');
  for (const item of categories) {
    const learning = item.id === 'all' || item.id === 'education';
    // 学习类必须带上「目标语言词 + 学习词」两组，其他垂类清空。
    assert.equal(Boolean(item.keywordGroups), learning, `${item.id} keywordGroups`);
    // 关键词本身只沿用蓝图里写过的（「全部」靠词组分判定，没有单独关键词）。
    const blueprint = rec.CATEGORY_BLUEPRINTS.find((b) => b.id === item.id);
    assert.equal(item.keywords, learning ? blueprint.keywords : undefined, `${item.id} keywords`);
  }
});

check('buildCategories: 非英文目标语言允许学习类关键词兜底，英文不兜底', () => {
  for (const item of rec.buildCategories('ja')) {
    const learning = item.id === 'all' || item.id === 'education';
    assert.equal(item.allowKeywordFallback, learning, `${item.id} ja fallback`);
  }
  for (const item of rec.buildCategories('en')) {
    assert.equal(item.allowKeywordFallback, false, `${item.id} en fallback`);
  }
});

check('buildCategories: 标题脚本过滤跟随语言档案（拉丁语言才排除非拉丁标题）', () => {
  // 学英语时排除非拉丁标题；学日/韩这类非拉丁语言时不能用同一规则过滤。
  assert.ok(rec.buildCategories('en').every((item) => item.excludeNonLatinTitle === true));
  assert.ok(rec.buildCategories('ja').every((item) => item.excludeNonLatinTitle === false));
  assert.ok(rec.buildCategories('ko').every((item) => item.excludeNonLatinTitle === false));
});

check('buildCategories: 每次调用返回新对象，不污染蓝图常量', () => {
  const before = JSON.stringify(rec.CATEGORY_BLUEPRINTS[0]);
  const first = rec.buildCategories('ja');
  const second = rec.buildCategories('ko');
  assert.notEqual(first, second);
  assert.equal(JSON.stringify(rec.CATEGORY_BLUEPRINTS[0]), before);
  assert.deepEqual(rec.buildCategories('ja'), first);
});

console.log(`subscriptions-recommendations: ${count} checks passed`);