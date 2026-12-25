/**
 * 生成 iOS 原生底栏（NativeTabs）用的模板图标。
 *
 * 背景：iOS 的 UITabBar 图标尺寸由 UIKit 固定，expo-router 只对 Android 暴露了
 * `tabBarItemIconSize`，iOS 没有尺寸参数。要让图标比系统默认小一档，只能走
 * `NativeTabs.Trigger.Icon src` 传位图，并用 renderingMode="template" 让系统
 * 继续按选中/未选中着色。
 *
 * 图形沿用 app/(tabs)/_layout.tsx 里 TabGlyph 的路径（与 Android 同一套造型），
 * 画布 27pt（1x 27px / @2x 54px / @3x 81px），内容留边 8%，视觉约 25pt，
 * 比系统图标小一档。
 *
 * 注意：必须按 RN 的标准多分辨率命名产出三档，代码里 require 不带 @ 后缀的
 * 基础文件（Metro 会解析出 scales 并在运行时按像素比挑变体）。直接 require
 * `xxx@3x.png` 会被 Metro 判定为"找不到文件"。
 *
 * 用法：node scripts/gen-ios-tab-icons.mjs
 * 依赖：本机装 Chrome 或 Edge（无头模式渲染 SVG，无需额外 npm 依赖）。
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, '..');
const outDir = join(root, 'assets', 'images', 'tab-native');

const POINT_SIZE = 27; // 目标逻辑尺寸（pt）
const SCALE = 0.92;
const DENSITIES = [
  ['', 1],
  ['@2x', 2],
  ['@3x', 3],
];
const OFFSET = ((56 - 56 * SCALE) / 2).toFixed(2); // 让 56 viewBox 的内容居中且留边

/** 视频：圆角矩形 + 播放三角；选中态实心并用 evenodd 把三角挖空。 */
const videosOutline = `
  <rect x="3" y="10" width="50" height="36" rx="4.5" fill="none" stroke="#fff" stroke-width="5"/>
  <path d="M22 18 L37.5 28 L22 38 Z" fill="#fff" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`;
const videosFill = `
  <path fill="#fff" fill-rule="evenodd" d="M7.5 10 h41 a4.5 4.5 0 0 1 4.5 4.5 v27 a4.5 4.5 0 0 1 -4.5 4.5 h-41 a4.5 4.5 0 0 1 -4.5 -4.5 v-27 a4.5 4.5 0 0 1 4.5 -4.5 z M22 18 L37.5 28 L22 38 Z"/>`;

/** 播客：同心弧 + 圆点 + 竖线。 */
const podcast = `
  <path d="M10.32 45.68 A25 25 0 1 1 45.68 45.68" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
  <path d="M18.81 37.19 A13 13 0 1 1 37.19 37.19" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
  <circle cx="28" cy="28" r="6" fill="#fff"/>
  <path d="M28 28 L28 52" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`;

/** 学习：学士帽 + 书脊；选中态实心。 */
const learningOutline = `
  <path d="M27.5 6 L50 17 L27.5 29 L5 17 Z" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
  <path d="M13 23 L13 35 L27.5 43.5 L42 35 L42 23" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M50 17 L52.5 19.5 L52.5 33" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
const learningFill = `
  <path d="M11 25 L27.5 34 L44 25 L46.5 26.5 Q47 27 47 30 L47 35 Q47 37 45.5 38.5 L29.5 46.7 Q27.5 47.8 25.5 46.7 L9.5 38.5 Q8 37 8 35 L8 30 Q8 27 9.5 26 Z" fill="#fff"/>
  <path d="M27.5 6 L50 17 L27.5 29 L5 17 Z" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
  <path d="M50 17 L52.5 20 L52.5 33" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;

/** 我的：头像 + 肩部；选中态实心。 */
const meOutline = `
  <circle cx="28" cy="18" r="9" fill="none" stroke="#fff" stroke-width="5"/>
  <path d="M10 48 L10 44 C10 36.5 18 33.5 28 33.5 C38 33.5 46 36.5 46 44 L46 48" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`;
const meFill = `
  <circle cx="28" cy="18" r="11" fill="#fff"/>
  <path d="M9 49 Q7 49 7 47 L7 42 C7 35 16 31 28 31 C40 31 49 35 49 42 L49 47 Q49 49 47 49 Z" fill="#fff"/>`;

const ICONS = {
  'videos': videosOutline,
  'videos-active': videosFill,
  'podcast': podcast,
  'learning': learningOutline,
  'learning-active': learningFill,
  'me': meOutline,
  'me-active': meFill,
};

function svgFor(body, px) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 56 56">` +
    `<g transform="translate(${OFFSET} ${OFFSET}) scale(${SCALE})">${body}</g></svg>`;
}

function findBrowser() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const hit = candidates.find((path) => existsSync(path));
  if (!hit) throw new Error('找不到 Chrome / Edge，无法渲染图标');
  return hit;
}

const browser = findBrowser();
const workDir = join(tmpdir(), 'kissly-tab-icons');
mkdirSync(workDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

for (const [name, body] of Object.entries(ICONS)) {
  for (const [suffix, density] of DENSITIES) {
    const px = POINT_SIZE * density;
    const svgPath = join(workDir, `${name}${suffix}.svg`);
    const pngPath = join(outDir, `${name}${suffix}.png`);
    writeFileSync(svgPath, svgFor(body, px), 'utf8');
    execFileSync(browser, [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--screenshot=${pngPath}`,
      `--window-size=${px},${px}`,
      '--default-background-color=00000000',
      `file:///${svgPath.replace(/\\/g, '/')}`,
    ], { stdio: 'ignore' });
    console.log(`wrote ${pngPath} (${px}px)`);
  }
}

rmSync(workDir, { recursive: true, force: true });
console.log(`icons: ${Object.keys(ICONS).length} 个 × ${DENSITIES.length} 档，逻辑尺寸 ${POINT_SIZE}pt`);