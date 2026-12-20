#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE_NOTES_DIR = '.github/release-notes';

const NUM = '(?:0|[1-9]\\d*)';
const STABLE_RE = new RegExp(`^${NUM}\\.${NUM}\\.${NUM}$`);
const PREVIEW_DATE_RE = new RegExp(
  `^(${NUM})\\.(${NUM})\\.(${NUM})-preview\\.(\\d{8})\\.([1-9]\\d*)$`
);

export function isReleaseBranch(branch) {
  return branch === 'dev' || branch === 'main';
}

/**
 * 解析版本号。
 * 预览版：x.y.z-preview.YYYYMMDD.N
 * 正式版：x.y.z
 */
export function parseReleaseVersion(value) {
  const version = String(value ?? '')
    .trim()
    .replace(/^v/i, '');
  let match = PREVIEW_DATE_RE.exec(version);
  if (match) {
    return {
      version,
      stable: false,
      core: [Number(match[1]), Number(match[2]), Number(match[3])],
      preview: { date: match[4], sequence: Number(match[5]) },
    };
  }
  match = STABLE_RE.exec(version);
  if (match) {
    return {
      version,
      stable: true,
      core: version.split('.').map(Number),
      preview: null,
    };
  }
  return null;
}

export function isValidDateStamp(stamp) {
  if (!/^\d{8}$/.test(stamp)) return false;
  const year = Number(stamp.slice(0, 4));
  const month = Number(stamp.slice(4, 6));
  const day = Number(stamp.slice(6, 8));
  if (year < 2000 || year > 9999) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** 以 Asia/Shanghai 计算 YYYYMMDD，避免电脑时区不是 UTC+8 时跨日。 */
export function getShanghaiDateStamp(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}${map.month}${map.day}`;
}

function compareCore(a, b) {
  for (let index = 0; index < 3; index += 1) {
    const diff = a[index] - b[index];
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * 计算下一个预览版版本号（不带 v 前缀）。
 * 默认规则：
 * - 当前是预览版 → 沿用当前核心版本
 * - 当前是正式版 → 核心版本 patch + 1
 * 同日序号取已有 tag / release-notes / 当前 package.json 中同核心同日期的最大值 + 1。
 */
export function nextPreviewVersion({
  currentVersion,
  date,
  core,
  existingTags = [],
  existingNotes = [],
}) {
  if (!isValidDateStamp(date)) {
    throw new Error(`日期格式无效：${date}（需要 YYYYMMDD 的真实日期）`);
  }
  const current = parseReleaseVersion(currentVersion);
  if (!current) {
    throw new Error(`无法解析当前版本号：${currentVersion}`);
  }

  let targetCore;
  if (core) {
    const parsedCore = parseReleaseVersion(core);
    if (!parsedCore || !parsedCore.stable) {
      throw new Error(`--core 需要正式的 x.y.z 核心版本：${core}`);
    }
    targetCore = parsedCore.core;
  } else if (current.preview) {
    targetCore = current.core;
  } else {
    targetCore = [current.core[0], current.core[1], current.core[2] + 1];
  }

  const coreDiff = compareCore(targetCore, current.core);
  if (coreDiff < 0) {
    throw new Error('目标核心版本不能低于当前版本');
  }
  if (current.stable && coreDiff === 0) {
    throw new Error(
      `当前已是正式版 ${current.version}，同一核心版本的预览版会排在正式版之前；请提升核心版本`
    );
  }
  if (
    current.preview &&
    coreDiff === 0 &&
    current.preview.date &&
    date < current.preview.date
  ) {
    throw new Error(
      `目标日期 ${date} 早于当前预览版日期 ${current.preview.date}`
    );
  }

  const coreString = targetCore.join('.');
  const prefix = `v${coreString}-preview.${date}.`;
  let maxSequence = 0;
  for (const raw of [...existingTags, ...existingNotes]) {
    const value = String(raw)
      .trim()
      .replace(/^v/i, 'v')
      .replace(/\.md$/i, '');
    if (!value.startsWith(prefix)) continue;
    const suffix = value.slice(prefix.length);
    if (/^[1-9]\d*$/.test(suffix)) {
      maxSequence = Math.max(maxSequence, Number(suffix));
    }
  }
  if (
    current.preview &&
    coreDiff === 0 &&
    current.preview.date === date
  ) {
    maxSequence = Math.max(maxSequence, current.preview.sequence);
  }

  return `${coreString}-preview.${date}.${maxSequence + 1}`;
}

export function nextBuildNumber(value) {
  const text = String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(text)) {
    throw new Error(`构建号必须为正整数：${value}`);
  }
  return String(Number(text) + 1);
}

export function releaseNoteTemplate(version) {
  return `# Kissly v${version}

> 预览版本（GitHub Pre-release）

## 更新内容

- 待补充

## 验证说明

- TypeScript 类型检查通过，全部脚本测试通过。
`;
}

function parseArgs(argv) {
  const options = { core: null, date: null, dryRun: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--core') {
      options.core = argv[index + 1];
      index += 1;
      if (!options.core) throw new Error('--core 缺少参数，例如 --core 1.3.19');
    } else if (arg === '--date') {
      options.date = argv[index + 1];
      index += 1;
      if (!options.date) {
        throw new Error('--date 缺少参数，例如 --date 20261220');
      }
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return options;
}

function printHelp() {
  console.log(`Kissly 预览版版本号工具

用法:
  npm run release:preview -- [选项]

选项:
  --core <x.y.z>     指定目标核心版本（默认：当前预览版沿用核心版本；当前正式版则 patch + 1）
  --date <YYYYMMDD>  指定发布日期（默认：Asia/Shanghai 的今天）
  --dry-run          只打印将要生成的版本与改动，不写文件
  -h, --help         显示帮助

命名规范:
  正式版  v<major>.<minor>.<patch>，例如 v1.5.0
  预览版  v<major>.<minor>.<patch>-preview.<YYYYMMDD>.<N>，例如 v1.5.1-preview.20261220.1

分支:
  只在 dev 或 main 分支运行（两者都可以发版）`);
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function readExistingTags() {
  try {
    return execFileSync('git', ['tag', '--list'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    return [];
  }
}

function currentGitBranch() {
  try {
    return execFileSync('git', ['branch', '--show-current'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim();
  } catch {
    return '';
  }
}

function readExistingNotes() {
  try {
    return readdirSync(join(REPO_ROOT, RELEASE_NOTES_DIR));
  } catch {
    return [];
  }
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    printHelp();
    return;
  }

  const branch = currentGitBranch();
  if (!isReleaseBranch(branch)) {
    console.error(`发版只在 dev 或 main 分支进行（当前分支：${branch || '未知'}）。`);
    process.exitCode = 1;
    return;
  }

  const packagePath = join(REPO_ROOT, 'package.json');
  const appJsonPath = join(REPO_ROOT, 'app.json');
  const pkg = readJson(packagePath);
  const appJson = readJson(appJsonPath);
  const date = options.date ?? getShanghaiDateStamp();

  let version;
  try {
    version = nextPreviewVersion({
      currentVersion: pkg.version,
      date,
      core: options.core,
      existingTags: readExistingTags(),
      existingNotes: readExistingNotes(),
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const expo = appJson.expo;
  if (!expo?.ios || !expo?.android) {
    console.error('app.json 缺少 expo.ios 或 expo.android 配置');
    process.exitCode = 1;
    return;
  }
  let iosBuildNumber;
  let androidVersionCode;
  try {
    iosBuildNumber = nextBuildNumber(expo.ios.buildNumber);
    androidVersionCode = Number(nextBuildNumber(expo.android.versionCode));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const notesRelativePath = `${RELEASE_NOTES_DIR}/v${version}.md`;
  const notesPath = join(REPO_ROOT, notesRelativePath);
  const notesWillCreate = !existsSync(notesPath);

  if (options.dryRun) {
    console.log(`[dry-run] ${pkg.version} -> ${version}`);
    console.log(
      `[dry-run] buildNumber ${expo.ios.buildNumber} -> ${iosBuildNumber}, versionCode ${expo.android.versionCode} -> ${androidVersionCode}`
    );
    console.log(
      `[dry-run] release note: ${notesRelativePath}${notesWillCreate ? '（将新建）' : '（已存在，保留）'}`
    );
    return;
  }

  const previousVersion = pkg.version;
  pkg.version = version;
  writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
  expo.ios.buildNumber = iosBuildNumber;
  expo.android.versionCode = androidVersionCode;
  writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`);

  if (notesWillCreate) {
    mkdirSync(dirname(notesPath), { recursive: true });
    writeFileSync(notesPath, releaseNoteTemplate(version));
  }

  console.log(`版本号已更新：${previousVersion} -> ${version}`);
  console.log(
    `双端构建号已递增：iOS buildNumber=${iosBuildNumber}，Android versionCode=${androidVersionCode}`
  );
  console.log(
    `发布说明：${notesRelativePath}${notesWillCreate ? '（已生成模板，请补充更新内容）' : '（已存在，未改动）'}`
  );
  console.log(`
下一步：
  1. 编辑 ${notesRelativePath}
  2. npm run typecheck && npm test
  3. git add package.json app.json ${notesRelativePath} && git commit -m "chore(release): prepare Kissly v${version}"
  4. git push origin ${branch}
  5. git tag -a v${version} -m "Kissly v${version}" && git push origin v${version}`);
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  main();
}