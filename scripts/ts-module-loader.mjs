import { readFileSync } from 'node:fs';
import ts from 'typescript';

const identityTr = (source, vars) =>
  !vars
    ? source
    : source.replace(/\{(\w+)\}/g, (match, key) =>
        vars[key] === undefined ? match : String(vars[key])
      );

/**
 * Loads a small standalone TypeScript module for script tests without pulling
 * in React Native. Runs in the current realm so arrays/URL/Error behave like
 * native imports. Relative imports are only allowed for the pure i18n module
 * used by F-24, or explicit mocks passed by the test.
 */
export function loadTsModule(fileUrl, mocks = {}) {
  const compiled = ts.transpileModule(readFileSync(fileUrl, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const require = (id) => {
    if (id in mocks) return mocks[id];
    if (id === '../i18n' || id === './i18n') {
      return { tr: identityTr, trIn: (_lang, source, vars) => identityTr(source, vars) };
    }
    throw new Error(`Unexpected import: ${id}`);
  };
  new Function('module', 'exports', 'require', compiled)(
    module,
    module.exports,
    require
  );
  return module.exports;
}