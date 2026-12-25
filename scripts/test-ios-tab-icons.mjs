/**
 * iOS 原生底栏图标的静态约束：
 * 1) iOS 分支必须走 NativeTabs + 模板图，不能退回 SF Symbols（用户要的是比系统小一档的图标，
 *    SF Symbols 的尺寸由 UIKit 固定，没法调小）；
 * 2) 模板图必须声明 renderingMode="template"，否则系统不会按选中态着色；
 * 3) require 必须引用不带 @ 后缀的基础文件：Metro 解析 asset 时按 `name.png` +
 *    `name@2x.png` + `name@3x.png` 组成 scales，直接写 `xxx@3x.png` 会报"找不到文件"；
 * 4) 每个图标三档必须齐、尺寸必须是 27/54/81 的透明 PNG，否则真机上会糊或者尺寸不对。
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');

const layout = read('app/(tabs)/_layout.tsx');

// iOS 分支：四个 Trigger 都用模板图
assert.match(layout, /NativeTabs\.Trigger\.Icon src=\{IOS_TAB_ICONS\./);
assert.equal(
  (layout.match(/<NativeTabs\.Trigger\.Icon src=\{IOS_TAB_ICONS\.\w+\} renderingMode="template" \/>/g) ?? [])
    .length,
  4,
  '四个 iOS 原生 Tab 图标都要渲染成模板图',
);
assert.doesNotMatch(layout, /sf=\{\{\s*default:/, 'iOS 底栏不应再退回 SF Symbols');
assert.doesNotMatch(layout, /require\('[^']*@\dx\.png'\)/, 'require 不能带 @2x/@3x 后缀，Metro 会解析不到');
for (const key of ['index', 'podcast', 'learning', 'me']) {
  assert.match(layout, new RegExp(`IOS_TAB_ICONS\\.${key}\\b`), `缺少 ${key} 的图标引用`);
}

// 资产齐全 + 尺寸/透明度正确（27pt：27 / 54 / 81）
const icons = [
  'videos',
  'videos-active',
  'podcast',
  'learning',
  'learning-active',
  'me',
  'me-active',
];
const DENSITIES = [
  ['', 27],
  ['@2x', 54],
  ['@3x', 81],
];
for (const icon of icons) {
  for (const [suffix, size] of DENSITIES) {
    const name = `${icon}${suffix}.png`;
    const path = resolve(root, 'assets/images/tab-native', name);
    assert.ok(existsSync(path), `缺少图标资产 ${name}（跑 node scripts/gen-ios-tab-icons.mjs 生成）`);
    const buffer = readFileSync(path);
    assert.equal(buffer.toString('ascii', 1, 4), 'PNG', `${name} 不是 PNG`);
    assert.equal(buffer.readUInt32BE(16), size, `${name} 宽度应为 ${size}px`);
    assert.equal(buffer.readUInt32BE(20), size, `${name} 高度应为 ${size}px`);
    // 第 25 字节是色彩类型，6 = RGBA；透明底才不会在玻璃条上出现白块
    assert.equal(buffer[25], 6, `${name} 需要带 alpha 通道（透明底）`);
  }
}

// 生成脚本与资产共存，避免以后改图标只改代码不改图
assert.ok(existsSync(resolve(root, 'scripts/gen-ios-tab-icons.mjs')), '缺少图标生成脚本');

console.log('ios-tab-icons: 全部通过');