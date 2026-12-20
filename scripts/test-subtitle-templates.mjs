import assert from 'node:assert/strict';

import {
  MAX_CUSTOM_SUBTITLE_TEMPLATES,
  SUBTITLE_COLOR_TONES,
  SUBTITLE_STYLE_KEYS,
  SUBTITLE_TEMPLATES,
  getSubtitleTemplate,
  matchesSubtitleTemplate,
  normalizeCustomSubtitleTemplates,
  normalizeSubtitleStylePatch,
  pickSubtitleStyle,
  resolveSubtitleTextColor,
  subtitleColorSwatch,
} from '../src/core/subtitleTemplates.ts';

assert.equal(SUBTITLE_TEMPLATES.length, 4);
assert.equal(new Set(SUBTITLE_TEMPLATES.map((item) => item.id)).size, 4);
assert.ok(getSubtitleTemplate('cinema'));
assert.equal(getSubtitleTemplate('missing'), undefined);

for (const template of SUBTITLE_TEMPLATES) {
  const subtitles = { ...template.patch };
  assert.equal(matchesSubtitleTemplate(subtitles, template), true, template.id);
  const changed = { ...subtitles, fontSize: subtitles.fontSize + 1 };
  assert.equal(matchesSubtitleTemplate(changed, template), false, template.id);
  for (const key of SUBTITLE_STYLE_KEYS) {
    assert.ok(key in template.patch, `${template.id}.${key}`);
  }
}

// A partial style change that still matches all template fields stays active.
const cinema = getSubtitleTemplate('cinema');
assert.equal(
  matchesSubtitleTemplate(
    { ...cinema.patch, listeningFontSize: 26, scrollMode: 'page' },
    cinema
  ),
  true
);

assert.equal(
  matchesSubtitleTemplate(
    { ...cinema.patch, translationColor: 'pink' },
    cinema
  ),
  false
);
assert.equal(resolveSubtitleTextColor('auto', { surface: 'portrait', dark: false }), undefined);
assert.equal(
  resolveSubtitleTextColor('yellow', { surface: 'portrait', dark: false }),
  SUBTITLE_COLOR_TONES.yellow.light
);
assert.equal(
  resolveSubtitleTextColor('yellow', { surface: 'portrait', dark: true }),
  SUBTITLE_COLOR_TONES.yellow.dark
);
assert.equal(
  resolveSubtitleTextColor('yellow', { surface: 'overlay' }),
  SUBTITLE_COLOR_TONES.yellow.media
);
assert.equal(resolveSubtitleTextColor('unknown', { surface: 'overlay' }), undefined);
assert.equal(subtitleColorSwatch('auto', false), null);
assert.equal(subtitleColorSwatch('yellow', true), SUBTITLE_COLOR_TONES.yellow.dark);
assert.equal(subtitleColorSwatch('yellow', false), SUBTITLE_COLOR_TONES.yellow.light);

function luminance(hex) {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    .map((part) => parseInt(part, 16) / 255)
    .map((value) =>
      value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    );
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(a, b) {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}
for (const [name, tone] of Object.entries(SUBTITLE_COLOR_TONES)) {
  for (const lightBg of ['#F5F5F7', '#F2F2F5', '#FFFFFF']) {
    assert.ok(
      contrast(tone.light, lightBg) >= 4.5,
      `${name}.light on ${lightBg}`
    );
  }
  for (const darkBg of ['#09090B', '#141416', '#050506']) {
    assert.ok(contrast(tone.dark, darkBg) >= 4.5, `${name}.dark on ${darkBg}`);
  }
  for (const mediaBg of ['#000000', '#101018']) {
    assert.ok(
      contrast(tone.media, mediaBg) >= 4.5,
      `${name}.media on ${mediaBg}`
    );
  }
}

// Templates keep coherent palettes: default/compact/focus use auto theme
// colors, cinema gives white original + warm yellow translation.
assert.equal(getSubtitleTemplate('default').patch.originalWeight, 'medium');
assert.equal(getSubtitleTemplate('default').patch.originalColor, 'auto');
assert.equal(getSubtitleTemplate('default').patch.translationColor, 'auto');
assert.equal(getSubtitleTemplate('compact').patch.originalColor, 'auto');
assert.equal(getSubtitleTemplate('compact').patch.translationColor, 'auto');
assert.equal(getSubtitleTemplate('cinema').patch.originalColor, 'white');
assert.equal(getSubtitleTemplate('cinema').patch.translationColor, 'yellow');
assert.equal(getSubtitleTemplate('focus').patch.originalColor, 'auto');
assert.equal(getSubtitleTemplate('focus').patch.translationColor, 'auto');
assert.deepEqual(
  pickSubtitleStyle({
    ...cinema.patch,
    listeningFontSize: 26,
    scrollMode: 'page',
  }),
  cinema.patch
);

const normalizedPatch = normalizeSubtitleStylePatch({
  fontSize: 999,
  backgroundOpacity: -1,
  landscapePosition: 2,
  mode: 'bad',
  originalFont: 'bad',
  originalWeight: 'bad',
  originalColor: 'bad',
  translationColor: 'cyan',
});
assert.equal(normalizedPatch.fontSize, 28);
assert.equal(normalizedPatch.backgroundOpacity, 0);
assert.equal(normalizedPatch.landscapePosition, 1);
assert.equal(normalizedPatch.mode, 'bilingual');
assert.equal(normalizedPatch.originalFont, 'default');
assert.equal(normalizedPatch.originalWeight, 'medium');
assert.equal(normalizedPatch.originalColor, 'auto');
assert.equal(normalizedPatch.translationColor, 'cyan');

assert.deepEqual(normalizeCustomSubtitleTemplates('bad'), []);
assert.equal(MAX_CUSTOM_SUBTITLE_TEMPLATES, 8);
const custom = normalizeCustomSubtitleTemplates([
  { id: 'dup', name: '  我的  ', patch: { ...cinema.patch, originalColor: 'pink' } },
  { id: 'dup', name: '', patch: { fontSize: 'oops' } },
  null,
]);
assert.equal(custom.length, 2);
assert.equal(custom[0].name, '我的');
assert.equal(custom[0].patch.originalColor, 'pink');
assert.notEqual(custom[1].id, 'dup');
assert.equal(custom[1].name, '自定义模板 2');
assert.equal(custom[1].patch.fontSize, 20);
assert.equal(
  normalizeCustomSubtitleTemplates(
    Array.from({ length: MAX_CUSTOM_SUBTITLE_TEMPLATES + 3 }, (_, index) => ({
      id: `t${index}`,
      name: `n${index}`,
      patch: cinema.patch,
    }))
  ).length,
  MAX_CUSTOM_SUBTITLE_TEMPLATES
);

console.log('subtitle-templates: color and custom preset assertions passed');