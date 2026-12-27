import assert from 'node:assert/strict';

import {
  THEME_ACCENTS,
  contrastRatio,
  getAmbientGradient,
  getThemeColors,
  normalizeThemeAccent,
} from '../src/themePalette.ts';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

const MODES = ['light', 'dark'];
const BG_STYLES = ['subtle', 'soft', 'tinted'];

check('8 个主题色，默认与品牌色为青蓝', () => {
  assert.equal(THEME_ACCENTS.length, 8);
  assert.equal(THEME_ACCENTS[0].id, 'blue');
  assert.equal(THEME_ACCENTS[0].label, '青蓝');
  assert.equal(new Set(THEME_ACCENTS.map((a) => a.id)).size, 8);
});

check('旧版主题色 id 迁移到新 8 色板', () => {
  assert.equal(normalizeThemeAccent('youtube'), 'red');
  assert.equal(normalizeThemeAccent('sage'), 'olive');
  assert.equal(normalizeThemeAccent('green'), 'olive');
  assert.equal(normalizeThemeAccent('matcha'), 'olive');
  assert.equal(normalizeThemeAccent('orange'), 'amber');
  assert.equal(normalizeThemeAccent('gold'), 'amber');
  assert.equal(normalizeThemeAccent('coral'), 'red');
  assert.equal(normalizeThemeAccent('plum'), 'rose');
  assert.equal(normalizeThemeAccent('sky'), 'blue');
  assert.equal(normalizeThemeAccent('indigo'), 'violet');
  assert.equal(normalizeThemeAccent('blue'), 'blue');
  assert.equal(normalizeThemeAccent('violet'), 'violet');
  assert.equal(normalizeThemeAccent('broken'), 'blue');
  assert.equal(normalizeThemeAccent(null), 'blue');
});

check('所有模式/主题色/背景风格下文字与主色满足对比度', () => {
  for (const mode of MODES) {
    for (const accent of THEME_ACCENTS) {
      for (const bgStyle of BG_STYLES) {
        const c = getThemeColors(mode, accent.id, bgStyle);
        const tag = `${mode}/${accent.id}/${bgStyle}`;
        const assertAtLeast = (ratio, min, label) => {
          assert.ok(
            ratio >= min,
            `${tag} ${label} contrast ${ratio.toFixed(2)} < ${min}`
          );
        };
        assertAtLeast(contrastRatio(c.text, c.bg), 12, 'text/bg');
        assertAtLeast(contrastRatio(c.text, c.card), 12, 'text/card');
        assertAtLeast(contrastRatio(c.textSecondary, c.bg), 4.5, 'secondary/bg');
        assertAtLeast(contrastRatio(c.textSecondary, c.card), 4.5, 'secondary/card');
        assertAtLeast(contrastRatio(c.textTertiary, c.bg), 4.5, 'tertiary/bg');
        assertAtLeast(contrastRatio(c.textTertiary, c.card), 4.5, 'tertiary/card');
        assertAtLeast(contrastRatio(c.textTertiary, c.surfaceAlt), 4.5, 'tertiary/alt');
        assertAtLeast(contrastRatio(c.primary, c.bg), 4.5, 'primary/bg');
        assertAtLeast(contrastRatio(c.primary, c.card), 4.5, 'primary/card');
        assertAtLeast(contrastRatio(c.primary, c.primarySoft), 4.5, 'primary/soft');
        assertAtLeast(contrastRatio(c.onPrimary, c.primary), 4.5, 'onPrimary/primary');
        assertAtLeast(contrastRatio(c.primary, c.tabBar), 4.5, 'primary/tabBar');
        assertAtLeast(contrastRatio(c.danger, c.card), 4.5, 'danger/card');
        assertAtLeast(contrastRatio(c.success, c.card), 4.5, 'success/card');
        assertAtLeast(contrastRatio(c.warning, c.card), 4.5, 'warning/card');
        assertAtLeast(contrastRatio(c.onDanger, c.danger), 4.5, 'onDanger/danger');
        assertAtLeast(contrastRatio(c.onDangerSoft, c.dangerSoft), 4.5, 'dangerSoft');
        assertAtLeast(contrastRatio(c.onSuccessSoft, c.successSoft), 4.5, 'successSoft');
        assertAtLeast(contrastRatio(c.onWarningSoft, c.warningSoft), 4.5, 'warningSoft');
      }
    }
  }
});

check('根底色固定为 Trancy 同款中性基底，三档背景风格只调整顶部氛围光', () => {
  const light = getThemeColors('light', 'blue', 'soft');
  const dark = getThemeColors('dark', 'blue', 'soft');
  assert.equal(light.bg, '#F5F5FA');
  assert.equal(light.tabBar, '#F1F0F5');
  assert.equal(dark.bg, '#110F10');
  assert.equal(dark.tabBar, '#1A2026');
  assert.equal(dark.card, '#242B30');
  // 次强调紫（学习/AI 元素）：浅色对浅底 ≥7:1，深色对深卡 ≥4.5:1。
  assert.equal(light.ai, '#6420BE');
  assert.equal(dark.ai, '#A78BFA');
  assert.ok(contrastRatio(light.ai, light.bg) >= 7);
  assert.ok(contrastRatio(dark.ai, dark.card) >= 4.5);

  for (const mode of ['light', 'dark']) {
    const subtleColors = getThemeColors(mode, 'blue', 'subtle');
    const softColors = getThemeColors(mode, 'blue', 'soft');
    const tintedColors = getThemeColors(mode, 'blue', 'tinted');
    assert.equal(subtleColors.bg, softColors.bg);
    assert.equal(softColors.bg, tintedColors.bg);
    assert.equal(subtleColors.card, tintedColors.card);

    const gradients = ['subtle', 'soft', 'tinted'].map((style) =>
      getAmbientGradient(mode, 'blue', style)
    );
    assert.equal(gradients[0].base, softColors.bg);
    assert.notEqual(gradients[0].top, gradients[1].top);
    assert.notEqual(gradients[1].top, gradients[2].top);
    assert.ok(gradients[0].intensity < gradients[1].intensity);
    assert.ok(gradients[1].intensity < gradients[2].intensity);
    for (const gradient of gradients) {
      assert.ok(contrastRatio(subtleColors.text, gradient.top) >= 7);
      assert.ok(contrastRatio(subtleColors.text, gradient.mid) >= 7);
      assert.ok(
        contrastRatio(subtleColors.textSecondary, gradient.top) >= 4.5
      );
    }
  }

  for (const accent of THEME_ACCENTS) {
    for (const mode of ['light', 'dark']) {
      for (const style of ['subtle', 'soft', 'tinted']) {
        const gradient = getAmbientGradient(mode, accent.id, style);
        const colors = getThemeColors(mode, accent.id, style);
        assert.equal(gradient.base, colors.bg);
        assert.notEqual(gradient.top, gradient.base);
      }
    }
  }
});

console.log(`\n${count} theme palette checks passed.`);