import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const requirePackage = createRequire(resolve(scriptDir, '../package.json'));
const cache = new Map();

function loadTs(file) {
  const absolute = resolve(file);
  if (cache.has(absolute)) return cache.get(absolute);
  const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  cache.set(absolute, module.exports);
  const requireModule = (id) => {
    if (id.startsWith('.')) return loadTs(resolve(dirname(absolute), `${id}.ts`));
    return requirePackage(id);
  };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    console,
    require: requireModule,
  });
  cache.set(absolute, module.exports);
  return module.exports;
}

const { parseJson3, parseVtt } = loadTs(
  resolve(scriptDir, '../src/core/youtube/parse.ts')
);
const { segmentSubtitleCues } = loadTs(
  resolve(scriptDir, '../src/ui/sentenceSegmentation.ts')
);
const { precisionPlaybackRange } = loadTs(
  resolve(scriptDir, '../src/ui/precisionRange.ts')
);

const json3 = {
  events: [
    {
      tStartMs: 0,
      dDurationMs: 1200,
      segs: [
        { utf8: 'The', tOffsetMs: 0, acAsrConf: 1 },
        { utf8: 'quick', tOffsetMs: 300, acAsrConf: 1 },
        { utf8: 'fox', tOffsetMs: 700, acAsrConf: 1 },
      ],
    },
    {
      tStartMs: 1200,
      dDurationMs: 900,
      segs: [{ utf8: 'jumps.', tOffsetMs: 0, acAsrConf: 1 }],
    },
    {
      tStartMs: 2600,
      dDurationMs: 900,
      segs: [
        { utf8: 'Second', tOffsetMs: 0, acAsrConf: 1 },
        { utf8: 'sentence.', tOffsetMs: 500, acAsrConf: 1 },
      ],
    },
  ],
};

const parsed = parseJson3(json3, 'en');
assert.equal(parsed.length, 2, 'parseJson3: sentence grouping');
assert.equal(parsed[0].timingPrecision, 'word');
assert.equal(parsed[0].tokens?.length, 4, 'parseJson3: word tokens preserved');
assert.equal(parsed[0].tokens?.[0].start, 0);
assert.equal(parsed[0].tokens?.[1].start, 0.3);
assert.equal(parsed[0].tokens?.[2].start, 0.7);
assert.equal(parsed[0].tokens?.[3].start, 1.2);
assert.equal(parsed[0].tokens?.[3].end, 2.1);
assert.equal(parsed[1].tokens?.[1].start, 3.1);
assert.equal(parsed[1].tokens?.[1].end, 3.5);

// Statistical pause grouping: a pause that is clearly longer than this
// track's normal word gaps should break the sentence even when it is below
// the old fixed 1 s threshold.
const pauseEvents = [];
let pauseClock = 0;
for (let index = 0; index < 18; index += 1) {
  if (index === 8) pauseClock += 650;
  pauseEvents.push({
    tStartMs: pauseClock,
    dDurationMs: 150,
    segs: [{ utf8: `word${index}`, tOffsetMs: 0, acAsrConf: 1 }],
  });
  pauseClock += 150 + 120;
}
const pauseParsed = parseJson3({ events: pauseEvents }, 'en');
assert.equal(
  pauseParsed.length,
  2,
  'parseJson3: statistical pause boundary is used for unusually long gaps'
);
assert.ok(
  pauseParsed[0].text.startsWith('word0') && pauseParsed[1].text.startsWith('word8'),
  'parseJson3: statistical pause splits at the long gap'
);

const manual = parseVtt(
  `WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nFirst line.\n\n00:00:02.000 --> 00:00:04.500\nSecond line continues here.\n`,
  'en'
);
assert.equal(manual.length, 2);
assert.equal(manual[0].timingPrecision, 'cue');
assert.equal(manual[0].tokens, undefined, 'manual VTT must not invent word timings');

const autoVtt = parseVtt(
  `WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<00:00:00.000>Hello <00:00:00.600>world.\n`,
  'en'
);
assert.equal(autoVtt.length, 1);
assert.equal(autoVtt[0].timingPrecision, 'word');
assert.equal(autoVtt[0].tokens?.length, 2, 'inline-timed auto VTT keeps word tokens');
assert.equal(autoVtt[0].tokens?.[1].start, 0.6);

const words =
  "I went to the store, and I bought some milk, and then I walked slowly back home because the weather was really nice, and I wanted to enjoy every minute of the evening.".split(
    ' '
  );
let clock = 10;
const tokens = words.map((word, index) => {
  const start = clock + (index === 11 ? 4.2 : 0);
  const duration = 0.18 + (index % 3) * 0.05;
  clock = start + duration;
  return { text: word, start: Number(start.toFixed(3)), end: Number(clock.toFixed(3)) };
});
const longCue = {
  start: tokens[0].start,
  end: tokens[tokens.length - 1].end,
  text: words.join(' '),
  tokens,
  timingPrecision: 'word',
};
const smart = segmentSubtitleCues([longCue], 'smart');
assert.ok(smart.length > 1, 'smart mode should split this long sentence');
let tokenCursor = 0;
for (const cue of smart) {
  const cueWords = cue.text.split(/\s+/).filter(Boolean);
  const first = tokens[tokenCursor];
  const last = tokens[tokenCursor + cueWords.length - 1];
  assert.ok(first && last, `token lookup for ${cue.text}`);
  assert.equal(cue.timingPrecision, 'word');
  assert.equal(cue.speechStart, first.start, `start time follows first word: ${cue.text}`);
  assert.equal(cue.speechEnd, last.end, `end time follows last word: ${cue.text}`);
  tokenCursor += cueWords.length;
}
for (let index = 0; index < smart.length - 1; index += 1) {
  assert.ok(
    smart[index].speechEnd <= smart[index + 1].speechStart,
    'split cards must not overlap in speech time'
  );
}

const mergedSentence = segmentSubtitleCues(
  [
    {
      start: 0,
      end: 1.9,
      text: 'I was thinking',
      tokens: [
        { text: 'I', start: 0, end: 0.3 },
        { text: 'was', start: 0.3, end: 0.7 },
        { text: 'thinking', start: 0.7, end: 1.9 },
      ],
      timingPrecision: 'word',
    },
    {
      start: 2.1,
      end: 4.2,
      text: 'about the problem.',
      tokens: [
        { text: 'about', start: 2.1, end: 2.5 },
        { text: 'the', start: 2.5, end: 2.8 },
        { text: 'problem.', start: 2.8, end: 4.2 },
      ],
      timingPrecision: 'word',
    },
  ],
  'whole'
);
assert.equal(mergedSentence.length, 1, 'whole mode merges fragmented cue');
assert.equal(mergedSentence[0].speechStart, 0, 'merged speech start follows first token');
assert.equal(mergedSentence[0].speechEnd, 4.2, 'merged speech end follows last token');

const twoSentences = segmentSubtitleCues(
  [
    {
      start: 0,
      end: 6,
      text: 'Hi there. This is a much longer second sentence.',
      tokens: [
        { text: 'Hi', start: 0, end: 0.25 },
        { text: 'there.', start: 0.25, end: 0.7 },
        { text: 'This', start: 2.9, end: 3.2 },
        { text: 'is', start: 3.2, end: 3.4 },
        { text: 'a', start: 3.4, end: 3.5 },
        { text: 'much', start: 3.5, end: 3.8 },
        { text: 'longer', start: 3.8, end: 4.3 },
        { text: 'second', start: 4.3, end: 4.8 },
        { text: 'sentence.', start: 4.8, end: 5.8 },
      ],
      timingPrecision: 'word',
    },
  ],
  'whole'
);
assert.equal(twoSentences.length, 2);
assert.equal(twoSentences[0].speechStart, 0);
assert.equal(twoSentences[0].speechEnd, 0.7, 'first sentence uses its own token end');
assert.equal(twoSentences[1].speechStart, 2.9, 'second sentence starts at its own first token');
assert.equal(twoSentences[1].speechEnd, 5.8);

const manualSplit = segmentSubtitleCues(
  [
    {
      start: 10,
      end: 14,
      text:
        'This is a very long first sentence that needs to be split, and this is the second part with extra words for testing.',
      timingPrecision: 'cue',
    },
  ],
  'smart'
);
assert.ok(manualSplit.length > 1, 'manual long cue still splits visually');
assert.equal(manualSplit[0].speechStart, 10, 'manual split listening starts at raw cue start');
assert.equal(
  manualSplit[manualSplit.length - 1].speechEnd,
  14,
  'manual split final card listens to raw cue end'
);
for (let index = 0; index < manualSplit.length; index += 1) {
  const cue = manualSplit[index];
  assert.ok(cue.speechEnd > cue.speechStart, 'manual split card has a real speech span');
  assert.ok(cue.speechStart >= 10 && cue.speechEnd <= 14, 'manual split stays inside raw cue');
  if (index < manualSplit.length - 1) {
    assert.ok(
      cue.speechEnd <= manualSplit[index + 1].speechStart + 1e-6,
      'manual split speech spans do not overlap'
    );
  }
}
const manualRange = precisionPlaybackRange(manualSplit, 0, 100);
assert.ok(manualRange, 'manual split range exists');
assert.ok(
  manualRange.end <= manualSplit[1].speechStart - 0.04,
  'cue-level precision stops before the next card instead of replaying the whole cue'
);

const baseCue = { start: 0.5, end: 5.2, speechStart: 0.5, speechEnd: 5.0 };
const tightNext = { start: 5.3, end: 8.2, speechStart: 5.15, speechEnd: 8.0 };
const tight = precisionPlaybackRange([baseCue, tightNext], 0);
assert.ok(tight, 'range exists');
assert.equal(tight.start, 0.35, 'pre-roll is 0.15s');
assert.ok(tight.end < tightNext.speechStart, 'tail must stop before next sentence speech');
assert.ok(tight.end <= 5.15 - 0.04, 'tail keeps a safety gap before next word');

const spacedNext = { start: 6.5, end: 9.2, speechStart: 6.3, speechEnd: 9.0 };
const spaced = precisionPlaybackRange([baseCue, spacedNext], 0);
assert.ok(spaced);
assert.ok(Math.abs(spaced.end - 5.3) < 1e-6, 'normal tail adds 0.30s post-roll');

const contiguousCue = {
  start: 0.5,
  end: 5.15,
  speechStart: 0.5,
  speechEnd: 5.15,
};
const contiguousNext = {
  start: 5.15,
  end: 8.0,
  speechStart: 5.15,
  speechEnd: 8.0,
};
const contiguous = precisionPlaybackRange([contiguousCue, contiguousNext], 0);
assert.ok(contiguous);
assert.ok(
  contiguous.end <= 5.15 - 0.04,
  'contiguous word timestamps keep a safety gap before the next sentence'
);

console.log('subtitle timing: all assertions passed');