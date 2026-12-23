/**
 * 列表底部提示的判定：到顶 / 还有下一页 / 这一页失败，三种状态不能混用，
 * 也不能把分页上限数字暴露给用户。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const mobileRoot = resolve(scriptDir, '..');

const source = readFileSync(resolve(mobileRoot, 'src/core/feedFooter.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const module = { exports: {} };
vm.runInNewContext(compiled, { module, exports: module.exports });
const { feedFooterState } = module.exports;

assert.equal(
  feedFooterState({ watching: false, moreIssue: false, hasMore: true }),
  'loading-more'
);
assert.equal(
  feedFooterState({ watching: false, moreIssue: false, hasMore: false }),
  'end'
);
assert.equal(
  feedFooterState({ watching: false, moreIssue: true, hasMore: true }),
  'page-failed'
);

// 页失败时即使 hasMore 还在，也不能说“已经到底了”。
assert.notEqual(
  feedFooterState({ watching: false, moreIssue: true, hasMore: true }),
  'end'
);

// 「观看中」是历史记录，恒为到顶，也不受分页失败影响。
for (const moreIssue of [true, false]) {
  for (const hasMore of [true, false]) {
    assert.equal(feedFooterState({ watching: true, moreIssue, hasMore }), 'end');
  }
}

console.log('feed-footer: 全部断言通过');