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

const CORE_ROOT = resolve(root, 'src/core');

// Direct files at src/core/*.ts are the pre-refactor legacy surface (registered
// in config/quality/legacy-baseline.json). A few modules still reference them
// pending migration; boundary rules treat that surface as "legacy-top" instead
// of a domain module so they cannot be misread as cross-domain coupling.
function resolveCoreTarget(file: string, specifier: string): string {
  const target = resolve(file, '..', specifier);
  const rel = relative(CORE_ROOT, target).replaceAll('\\', '/');
  const parts = rel.split('/');
  if (parts[0] === '..') return 'external';
  if (parts.length === 1) return 'legacy-top';
  return parts[0];
}

// Domain dependency directions. Order reflects the layering:
// foundation -> settings -> learning -> sync/library, with youtube/captions
// and translate depending on foundation (+ settings for translate; + youtube
// for captions).
const MODULE_BOUNDARIES: ReadonlyArray<{ module: string; allowed: string[] }> = [
  { module: 'youtube', allowed: ['foundation', 'youtube'] },
  { module: 'captions', allowed: ['foundation', 'youtube', 'captions'] },
  { module: 'translate', allowed: ['foundation', 'settings', 'translate'] },
  { module: 'speaking', allowed: ['foundation', 'speaking'] },
];

const COVERED_MODULES = [
  'foundation',
  'settings',
  'learning',
  'dictionary',
  'sync',
  'library',
  ...MODULE_BOUNDARIES.map((b) => b.module),
];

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

  for (const { module, allowed } of MODULE_BOUNDARIES) {
    it(`${module} only depends on ${allowed.join(', ')}`, () => {
      const dir = resolve(CORE_ROOT, module);
      const violations: string[] = [];
      for (const file of walk(dir)) {
        for (const specifier of importsOf(file)) {
          if (!specifier.startsWith('.')) continue;
          const target = resolveCoreTarget(file, specifier);
          if (target !== 'legacy-top' && !allowed.includes(target)) {
            violations.push(`${relative(root, file)} -> ${specifier} (-> ${target})`);
          }
        }
      }
      expect(violations).toEqual([]);
    });

    it(`${module} never imports platform runtime modules`, () => {
      const dir = resolve(CORE_ROOT, module);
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
  }

  it('every core module is registered in an import-boundary rule', () => {
    const onDisk = readdirSync(CORE_ROOT).filter((d) =>
      statSync(resolve(CORE_ROOT, d)).isDirectory(),
    );
    const covered = new Set(COVERED_MODULES);
    const missing = onDisk.filter((d) => !covered.has(d));
    expect(missing).toEqual([]);
  });
});
