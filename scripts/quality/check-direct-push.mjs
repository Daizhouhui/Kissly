#!/usr/bin/env node
// Fails a CI run on a direct push to refactor/* when the commit is not associated with any PR.
import { execSync } from 'node:child_process';

function main() {
  const sha = process.env.GITHUB_SHA;
  const ref = process.env.GITHUB_REF_NAME ?? '';
  if (!sha) {
    console.log('No GITHUB_SHA; skipping direct-push check.');
    return;
  }
  if (!ref.startsWith('refactor/')) {
    console.log(`Ref ${ref} is not refactor/*; skip.`);
    return;
  }
  let out = '';
  try {
    out = execSync(`gh api repos/${process.env.GITHUB_REPOSITORY}/commits/${sha}/pulls`, {
      encoding: 'utf8',
    });
  } catch (error) {
    console.error('Unable to query associated PRs:', error.message);
    process.exit(1);
  }
  const prs = JSON.parse(out || '[]');
  if (!Array.isArray(prs) || prs.length === 0) {
    console.error(
      `Direct push detected on ${ref} (${sha}). Every change must land via pull request.`,
    );
    process.exit(1);
  }
  console.log(`Push ${sha} is associated with PR #${prs[0].number}.`);
}

main();
