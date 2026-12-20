import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);
const reminder = await import('../src/core/reminder.ts');
const i18n = await import('../src/core/i18n.ts');
const defaults = await import('../src/core/defaults.ts');
const settingsNormalize = await import('../src/core/settingsNormalize.ts');

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const notificationsSource = read('../src/core/notifications.ts');
const compiled = ts.transpileModule(notificationsSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

const scheduled = [];
let androidChannel = null;
const notificationsMock = {
  setNotificationHandler: () => {},
  cancelScheduledNotificationAsync: async () => {},
  setNotificationChannelAsync: async (_id, options) => {
    androidChannel = options;
  },
  getPermissionsAsync: async () => ({ granted: true }),
  requestPermissionsAsync: async () => ({ granted: true }),
  scheduleNotificationAsync: async (request) => {
    scheduled.push(request);
    return 'ok';
  },
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
};
const module = { exports: {} };
vm.runInNewContext(compiled, {
  module,
  exports: module.exports,
  console,
  require(id) {
    if (id === 'expo-notifications') return notificationsMock;
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === './i18n') {
      return {
        tr: (source) => `zh:${source}`,
        trIn: (lang, source) => `${lang}:${source}`,
      };
    }
    if (id === './reminder') {
      return { parseReminderTime: () => ({ hour: 20, minute: 30 }) };
    }
    throw new Error(`Unexpected import: ${id}`);
  },
});
const { syncDailyReminder } = module.exports;

// K8：死字段 originalTiming 已从类型、默认值、归一化中移除
assert.equal('originalTiming' in defaults.DEFAULT_SETTINGS.subtitle, false);
const normalized = settingsNormalize.normalizeSettings({
  subtitle: {
    ...defaults.DEFAULT_SETTINGS.subtitle,
    originalTiming: 'broken',
  },
});
assert.equal('originalTiming' in normalized.subtitle, false);
assert.equal(read('../src/core/types.ts').includes('originalTiming'), false);

// K9：每日目标统一按「今日新增」口径计算与展示
const now = new Date(2026, 11, 20, 12, 0, 0).getTime();
const dayStart = new Date(2026, 11, 20, 0, 0, 0).getTime();
const progress = reminder.computeTodayProgress({
  vocabulary: [{ createdAt: dayStart }, { createdAt: dayStart - 1 }, { createdAt: now }],
  sentenceFavorites: [{ savedAt: dayStart - 1 }, { savedAt: dayStart + 5 }],
  dailyWordGoal: 2,
  dailySentenceGoal: 1,
  now,
});
assert.equal(progress.wordDone, 2);
assert.equal(progress.sentenceDone, 1);
assert.equal(progress.completed, true);
const partial = reminder.computeDailyProgress({
  wordDone: 0,
  sentenceDone: 0,
  wordGoal: 3,
  sentenceGoal: 2,
});
assert.match(reminder.reminderCopy(partial, 'zh-CN'), /今日新增 3 个生词/);
assert.match(reminder.reminderCopy(partial, 'zh-TW'), /今日新增 3 個生詞/);
assert.match(reminder.reminderCopy(partial, 'en-US'), /Add 3 new word/);
assert.equal(reminder.dailyGoalProgressCopy(partial, 'zh-CN'), '今日新增生词 0/3 · 今日新增句子 0/2');
assert.match(i18n.t('zh-CN', 'studyPlan.today'), /今日新增/);
assert.match(i18n.t('zh-TW', 'studyPlan.words'), /今日新增/);
assert.match(i18n.t('en-US', 'studyPlan.words'), /New words/);
assert.match(read('../app/(tabs)/learning.tsx'), /computeTodayProgress/);
assert.match(read('../app/learning-stats.tsx'), /computeTodayProgress/);

// K10：我的页同步摘要与中英繁字典均写明生词本
assert.match(read('../app/(tabs)/me.tsx'), /同步订阅、收藏、生词本与进度/);
assert.equal(read('../app/(tabs)/me.tsx').includes('同步订阅、收藏与进度'), false);
assert.match(read('../src/core/i18n-source-en.ts'), /Sync subscriptions, favorites, vocabulary and progress/);
assert.match(read('../src/core/i18n-source-tw.ts'), /同步訂閱、收藏、生詞本與進度/);

// K12：切换界面语言后显式按新语言重排每日提醒
const languageSource = read('../app/settings/language.tsx');
assert.match(languageSource, /syncDailyReminder\(/);
assert.match(languageSource, /settings\.dailyReminderEnabled/);
assert.match(languageSource, /settings\.dailyReminderTime/);
assert.match(read('../app/_layout.tsx'), /reminderState\.interfaceLang/);

const firstResult = await syncDailyReminder(true, '20:30', 'en-US');
assert.equal(firstResult.status, 'scheduled', JSON.stringify(firstResult));
assert.equal(scheduled.length, 1);
assert.equal(scheduled[0].content.title, 'en-US:Kissly 每日学习');
assert.equal(
  scheduled[0].content.body,
  'en-US:打开 Kissly，完成今日新增生词与句子收藏目标吧'
);
assert.equal(androidChannel.name, 'en-US:学习提醒');
assert.equal(scheduled[0].trigger.hour, 20);
assert.equal(scheduled[0].trigger.minute, 30);

await syncDailyReminder(true, '20:30');
assert.equal(scheduled[1].content.title, 'zh:Kissly 每日学习');

assert.equal((await syncDailyReminder(false, '20:30', 'en-US')).status, 'disabled');

console.log('b6-consistency: all assertions passed');