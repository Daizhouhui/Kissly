/**
 * The ML Kit language set is declared three times by hand: the JS validator,
 * the iOS native module, and (implicitly) Android's
 * `TranslateLanguage.fromLanguageTag`. They drift silently — JS says "ok",
 * iOS throws "不支持". This test keeps the two explicit lists and the alias
 * maps in sync.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

let failures = 0;
const ok = (cond, message) => {
  if (!cond) {
    failures += 1;
    console.error(`FAIL ${message}`);
  }
};

function codesFrom(source) {
  return new Set([...source.matchAll(/['"]([a-z]{2})['"]/g)].map((m) => m[1]));
}

/** Text between `from` (inclusive) and the next `terminator` after it. */
function sliceUntil(source, from, terminator) {
  const start = source.indexOf(from);
  if (start < 0) return '';
  const end = source.indexOf(terminator, start + from.length);
  return end < 0 ? source.slice(start) : source.slice(start, end);
}

const js = readFileSync(join(root, 'src/core/translate/language.ts'), 'utf8').replace(/\r\n/g, '\n');
const jsCodes = codesFrom(sliceUntil(js, 'SYSTEM_TRANSLATE_LANGUAGES', ']);'));

const sw = readFileSync(
  join(root, 'modules/kissly-system-translate/ios/SystemTranslateModule.swift'),
  'utf8'
).replace(/\r\n/g, '\n');
const swiftCodes = codesFrom(sliceUntil(sw, 'supportedLanguageCodes', ']\n'));

ok(jsCodes.size > 40, `JS 语言表解析异常（${jsCodes.size} 项）`);
ok(swiftCodes.size > 40, `iOS 语言表解析异常（${swiftCodes.size} 项）`);

const onlyJs = [...jsCodes].filter((c) => !swiftCodes.has(c)).sort();
const onlySwift = [...swiftCodes].filter((c) => !jsCodes.has(c)).sort();
ok(
  onlyJs.length === 0,
  `JS 允许但 iOS 拒绝的语言：${onlyJs.join(', ') || '(none)'}`
);
ok(
  onlySwift.length === 0,
  `iOS 允许但 JS 拒绝的语言：${onlySwift.join(', ') || '(none)'}`
);

function aliasesFrom(source) {
  const map = new Map();
  for (const m of source.matchAll(/["']?([a-z]{2,3})["']?\s*:\s*["']([a-z]{2,3})["']/g)) {
    map.set(m[1], m[2]);
  }
  return map;
}
const jsAliases = aliasesFrom(
  sliceUntil(js, 'SYSTEM_LANGUAGE_ALIASES: Record<string, string>', '};')
);
const swiftAliases = aliasesFrom(
  sliceUntil(sw, 'private static let languageAliases', ']\n')
);

ok(jsAliases.size >= 6, `JS 别名表解析异常（${jsAliases.size} 项）`);
for (const [from, to] of jsAliases) {
  ok(
    swiftAliases.get(from) === to,
    `别名不一致：${from} → JS ${to} / iOS ${swiftAliases.get(from) ?? '(missing)'}`
  );
}
for (const [from, to] of swiftAliases) {
  ok(
    jsAliases.get(from) === to,
    `别名不一致：${from} → iOS ${to} / JS ${jsAliases.get(from) ?? '(missing)'}`
  );
}

if (failures) {
  console.error(`\n${failures} 项不一致`);
  process.exit(1);
}
console.log(
  `OK 语言表一致：${jsCodes.size} 种语言，${jsAliases.size} 个别名（JS / iOS）`
);