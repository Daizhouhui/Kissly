import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Gate-infrastructure consistency: keep the coverage baseline, jest coverage
// collection and the quality workflow in lockstep. This test only reads config
// files; it does not import product code.

const root = resolve(__dirname, '../..');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const jestConfig = require(resolve(root, 'jest.config.js'));

function readConfig(rel: string): string {
  return readFileSync(resolve(root, rel), 'utf8');
}

describe('architecture: quality gate configuration', () => {
  it('every coverage baseline module is collected by a jest collectCoverageFrom glob', () => {
    const baseline = JSON.parse(readConfig('config/quality/coverage-baseline.json'));
    const globs = jestConfig.projects.flatMap(
      (project: { collectCoverageFrom?: string[] }) => project.collectCoverageFrom ?? [],
    );

    for (const [name, cfg] of Object.entries(baseline.modules) as Array<
      [string, { pathPrefix: string }]
    >) {
      const prefix = cfg.pathPrefix;
      const collected = globs.some((glob: string) => {
        if (glob.startsWith('!')) return false;
        const dir = glob.replace(/\/\*\*\/.*$/, '');
        return dir === prefix || glob.startsWith(prefix);
      });
      expect(collected).toBe(true);
      if (!collected) {
        throw new Error(`collectCoverageFrom does not cover baseline module ${name} (${prefix})`);
      }
    }
  });

  it('quality workflow runs all four gates and triggers dev', () => {
    const workflow = readConfig('.github/workflows/quality.yml');

    expect(workflow).toContain('npm run typecheck');
    expect(workflow).toContain('npm run lint');
    expect(workflow).toContain('npm run check:arch');
    expect(workflow).toContain('jest');
    // dev branch must trigger the gate on both push and PR.
    expect(workflow).toContain("'dev'");
    // The architecture gate job must exist alongside the existing three.
    expect(workflow).toMatch(/arch:\s*\n/);
  });
});
