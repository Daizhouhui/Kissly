import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(__dirname, '../..');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '__tests__') continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

function importsOf(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const result: string[] = [];
  const regex = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source))) result.push(match[1]);
  return result;
}

const FOUNDATION_ADAPTER_ALLOWLIST = new Set(['secure-store-adapter.ts']);
const FORBIDDEN_RUNTIME = /^(react|react-native|expo|expo-|@react-native|@expo)/;
const CORE_I18N_FACADE = resolve(root, 'src/core/i18n.ts');

/** Shared core i18n facade (source-key translator). Exact path only; do not open src/core root. */
function isCoreI18nFacade(target: string): boolean {
  return target === CORE_I18N_FACADE || target === CORE_I18N_FACADE.replace(/\.ts$/, '');
}

describe('architecture: import boundaries', () => {
  it('L0 foundation stays free of platform runtime imports', () => {
    const dir = resolve(root, 'src/core/foundation');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      const name = relative(dir, file);
      if (FOUNDATION_ADAPTER_ALLOWLIST.has(name)) continue;
      for (const specifier of importsOf(file)) {
        if (FORBIDDEN_RUNTIME.test(specifier)) {
          violations.push(`${name} -> ${specifier}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('foundation adapter files are the only allowed platform imports', () => {
    const adapter = readFileSync(
      resolve(root, 'src/core/foundation/secure-store-adapter.ts'),
      'utf8',
    );
    expect(adapter).toContain("from 'expo-secure-store'");
  });

  it('settings only depends on foundation and itself', () => {
    const dir = resolve(root, 'src/core/settings');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith('.')) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
          continue;
        }
        const target = resolve(file, '..', specifier);
        const allowed =
          target.startsWith(resolve(root, 'src/core/settings')) ||
          target.startsWith(resolve(root, 'src/core/foundation'));
        if (!allowed) violations.push(`${relative(root, file)} -> ${specifier}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('learning only depends on foundation, settings, dictionary and itself', () => {
    const dir = resolve(root, 'src/core/learning');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith('.')) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
          continue;
        }
        const target = resolve(file, '..', specifier);
        const allowed =
          target.startsWith(resolve(root, 'src/core/learning')) ||
          target.startsWith(resolve(root, 'src/core/foundation')) ||
          target.startsWith(resolve(root, 'src/core/settings')) ||
          target.startsWith(resolve(root, 'src/core/dictionary')) ||
          isCoreI18nFacade(target);
        if (!allowed) violations.push(`${relative(root, file)} -> ${specifier}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('dictionary only depends on foundation and itself', () => {
    const dir = resolve(root, 'src/core/dictionary');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith('.')) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
          continue;
        }
        const target = resolve(file, '..', specifier);
        const allowed =
          target.startsWith(resolve(root, 'src/core/dictionary')) ||
          target.startsWith(resolve(root, 'src/core/foundation'));
        if (!allowed) violations.push(`${relative(root, file)} -> ${specifier}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('sync only depends on foundation, settings and itself at runtime', () => {
    const dir = resolve(root, 'src/core/sync');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      const source = readFileSync(file, 'utf8');
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith('.')) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
          continue;
        }
        const target = resolve(file, '..', specifier);
        const allowed =
          target.startsWith(resolve(root, 'src/core/sync')) ||
          target.startsWith(resolve(root, 'src/core/foundation')) ||
          target.startsWith(resolve(root, 'src/core/settings')) ||
          target.startsWith(resolve(root, 'src/core/learning')) ||
          isCoreI18nFacade(target);
        if (!allowed) violations.push(`${relative(root, file)} -> ${specifier}`);
      }
      if (/import\s+(?!type\b)[^;]*from\s+['"]\.\.\/learning['"]/.test(source)) {
        violations.push(`${relative(root, file)} -> runtime import from learning`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('library only depends on foundation, settings, learning and itself', () => {
    const dir = resolve(root, 'src/core/library');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith('.')) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
          continue;
        }
        const target = resolve(file, '..', specifier);
        const allowed =
          target.startsWith(resolve(root, 'src/core/library')) ||
          target.startsWith(resolve(root, 'src/core/foundation')) ||
          target.startsWith(resolve(root, 'src/core/settings')) ||
          target.startsWith(resolve(root, 'src/core/learning'));
        if (!allowed) violations.push(`${relative(root, file)} -> ${specifier}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('library never imports platform runtime modules', () => {
    const dir = resolve(root, 'src/core/library');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      for (const specifier of importsOf(file)) {
        if (FORBIDDEN_RUNTIME.test(specifier)) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('foundation never depends on settings or any domain module', () => {
    const dir = resolve(root, 'src/core/foundation');
    const violations: string[] = [];
    for (const file of walk(dir)) {
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith('.')) continue;
        const target = resolve(file, '..', specifier);
        if (!target.startsWith(dir)) {
          violations.push(`${relative(root, file)} -> ${specifier}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('core i18n facade only depends on foundation and source dictionaries', () => {
    const facade = CORE_I18N_FACADE;
    const sourceFiles = [
      resolve(root, 'src/core/i18n-source-en.ts'),
      resolve(root, 'src/core/i18n-source-tw.ts'),
    ];
    const violations: string[] = [];
    for (const specifier of importsOf(facade)) {
      if (!specifier.startsWith('.')) {
        violations.push(`src/core/i18n.ts -> ${specifier}`);
        continue;
      }
      const target = resolve(facade, '..', specifier);
      const allowed =
        target.startsWith(resolve(root, 'src/core/foundation')) ||
        sourceFiles.some((source) => target === source || target === source.replace(/\.ts$/, ''));
      if (!allowed) violations.push(`src/core/i18n.ts -> ${specifier}`);
    }
    expect(violations).toEqual([]);
  });

  it('i18n source dictionaries are pure data with no imports', () => {
    const violations: string[] = [];
    for (const source of [
      resolve(root, 'src/core/i18n-source-en.ts'),
      resolve(root, 'src/core/i18n-source-tw.ts'),
    ]) {
      for (const specifier of importsOf(source)) {
        violations.push(`${relative(root, source)} -> ${specifier}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
