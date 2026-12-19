import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const reminder = await import('../src/core/reminder.ts');
const responsive = await import('../src/core/responsive.ts');
const i18n = await import('../src/core/i18n.ts');
const settingsNormalize = await import('../src/core/settingsNormalize.ts');
const defaults = await import('../src/core/defaults.ts');

const playerSrc =
  readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../src/core/playerWebScript.ts', import.meta.url), 'utf8');
const layoutSrc = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const languageSrc = readFileSync(new URL('../app/settings/language.tsx', import.meta.url), 'utf8');
const studyPlanSrc = readFileSync(new URL('../app/settings/study-plan.tsx', import.meta.url), 'utf8');
const cacheSrc = readFileSync(new URL('../app/settings/cache.tsx', import.meta.url), 'utf8');
const recorderSrc = readFileSync(new URL('../src/ui/FollowReadRecorder.tsx', import.meta.url), 'utf8');
const tabsSrc = readFileSync(new URL('../app/(tabs)/_layout.tsx', import.meta.url), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('F-21: 提醒时间解析/格式化与非法值回退', () => {
  assert.deepEqual(reminder.parseReminderTime('20:30'), { hour: 20, minute: 30 });
  assert.deepEqual(reminder.parseReminderTime('25:99'), { hour: 20, minute: 0 });
  assert.equal(reminder.formatReminderTime({ hour: 6, minute: 5 }), '06:05');
});

check('F-21: 下一个提醒时间今天未到取今天、已过取明天', () => {
  const morning = new Date(2026, 11, 19, 8, 0, 0).getTime();
  const next = new Date(reminder.nextReminderAt('20:00', morning));
  assert.equal(next.getDate(), 19);
  assert.equal(next.getHours(), 20);
  const night = new Date(2026, 11, 19, 21, 0, 0).getTime();
  const nextDay = new Date(reminder.nextReminderAt('20:00', night));
  assert.equal(nextDay.getDate(), 20);
});

check('F-21: 每日进度计算与完成提示', () => {
  const p = reminder.computeDailyProgress({
    wordDone: 12,
    sentenceDone: 2,
    wordGoal: 10,
    sentenceGoal: 3,
  });
  assert.equal(p.wordPercent, 100);
  assert.equal(p.sentencePercent, 67);
  assert.equal(p.completed, false);
  assert.match(reminder.reminderCopy(p), /还差.*1 个句子/);
  const done = reminder.computeDailyProgress({
    wordDone: 10,
    sentenceDone: 3,
    wordGoal: 10,
    sentenceGoal: 3,
  });
  assert.equal(done.completed, true);
  assert.match(reminder.reminderCopy(done), /已完成/);
});

check('F-21: 学习计划设置与新字段归一化', () => {
  const settings = structuredClone(defaults.DEFAULT_SETTINGS);
  settings.interfaceLang = 'bad';
  settings.karaokeHighlight = undefined;
  settings.playerGestures = false;
  settings.dailyWordGoal = 999;
  settings.dailySentenceGoal = 0;
  settings.dailyReminderEnabled = true;
  settings.dailyReminderTime = '99:99';
  const normalized = settingsNormalize.normalizeSettings(settings);
  assert.equal(normalized.interfaceLang, 'zh-CN');
  assert.equal(normalized.karaokeHighlight, true);
  assert.equal(normalized.playerGestures, false);
  assert.equal(normalized.dailyWordGoal, 100);
  assert.equal(normalized.dailySentenceGoal, 1);
  assert.equal(normalized.dailyReminderEnabled, true);
  assert.equal(normalized.dailyReminderTime, '20:00');
  assert.equal(normalized.vocabularyHighlight, true);
});

check('F-20: 录音组件与原生依赖配置', () => {
  assert.match(recorderSrc, /requestRecordingPermissionsAsync/);
  assert.match(recorderSrc, /prepareToRecordAsync/);
  assert.match(recorderSrc, /onRecordingStart\?\.\(\)/);
  assert.match(recorderSrc, /没有麦克风权限/);
  assert.match(playerSrc, /FollowReadRecorder/);
  assert.ok(appJson.expo.plugins.some((p) => Array.isArray(p) && p[0] === 'expo-audio'));
  assert.ok(appJson.expo.plugins.some((p) => Array.isArray(p) && p[0] === 'expo-notifications'));
  const audioPlugin = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-audio');
  assert.match(audioPlugin[1].microphonePermission, /麦克风/);
});

check('F-21: 通知封装与提醒 UI/启动接线', () => {
  assert.match(studyPlanSrc, /syncDailyReminder/);
  assert.match(studyPlanSrc, /getDailyReminderScheduled/);
  assert.match(studyPlanSrc, /dailyWordGoal/);
  assert.match(studyPlanSrc, /dailyReminderTime/);
  assert.match(layoutSrc, /syncDailyReminder\(/);
  assert.match(layoutSrc, /installNotificationHandler\(\)/);
});

check('F-11: 手势开关透传与运行期切换', () => {
  assert.match(playerSrc, /window\.__kissGesturesEnabled =/);
  assert.match(playerSrc, /window\.__kissGesturesEnabled === false\) return;/);
  assert.match(playerSrc, /settings\.playerGestures !== false/);
  assert.match(playerSrc, /__kissGesturesEnabled=.*playerGestures/);
});

check('F-17: 挖空嵌入精听 blindMode 并有判题状态', () => {
  assert.match(playerSrc, /precisionClozeMode/);
  assert.match(playerSrc, /blind:\$\{precisionCue\.start\}/);
  assert.match(playerSrc, /clozeAnswerStatus\(value, blank\)/);
  assert.match(playerSrc, /开启挖空听写/);
});

check('F-18: Reanimated 字幕切换淡入上移', () => {
  assert.match(playerSrc, /from 'react-native-reanimated'/);
  assert.match(playerSrc, /subEnterOpacity\.value = withTiming\(1/);
  assert.match(playerSrc, /transform: \[\{ translateY: subEnterShift\.value \}\]/);
  assert.match(playerSrc, /<Reanimated\.View[\s\S]{0,400}subtitleEnterStyle/);
});

check('F-23: 响应式布局纯函数', () => {
  const phone = responsive.getResponsiveLayout(390, 844);
  assert.equal(phone.columns, 1);
  assert.equal(phone.isTablet, false);
  const tablet = responsive.getResponsiveLayout(1024, 768);
  assert.equal(tablet.columns, 2);
  assert.equal(tablet.isTablet, true);
  assert.equal(tablet.contentMaxWidth, 960);
  assert.equal(responsive.clampSubtitleScale(3, tablet), 1.25);
  assert.equal(responsive.clampSubtitleScale(0.5, tablet), 0.8);
});

check('F-24: i18n 字典/回退/语言设置可选', () => {
  assert.equal(i18n.t('zh-CN', 'tab.videos'), '视频');
  assert.equal(i18n.t('en-US', 'tab.videos'), 'Videos');
  assert.equal(i18n.t('zh-TW', 'tab.learning'), '學習');
  assert.equal(i18n.t('xx', 'tab.me'), '我的');
  assert.equal(i18n.t('en-US', 'missing.key', 'fallback'), 'fallback');
  assert.equal(i18n.normalizeInterfaceLang('en-US'), 'en-US');
  assert.equal(i18n.normalizeInterfaceLang('fr'), 'zh-CN');
  assert.match(languageSrc, /INTERFACE_LANGUAGES/);
  assert.match(languageSrc, /interfaceLang: language\.code/);
  assert.match(tabsSrc, /useI18n\(\)/);
  assert.match(reminder.reminderCopy(reminder.computeDailyProgress({ wordDone: 0, wordGoal: 2, sentenceDone: 1, sentenceGoal: 1 }), 'en-US'), /Left today: Save 2 word/);
  assert.equal(reminder.reminderCopy(reminder.computeDailyProgress({ wordDone: 2, wordGoal: 2, sentenceDone: 1, sentenceGoal: 1 }), 'en-US'), 'Today\'s goal is complete. Keep it up!');
  assert.equal(i18n.t('en-US', 'cache.title'), 'Cache management');
  assert.equal(i18n.t('zh-TW', 'cache.cat.captions'), '字幕與翻譯');
  assert.match(cacheSrc, /useI18n\(\)/);
  assert.match(cacheSrc, /cache\.clearOneTitle/);
});

check('F-15: AI 句子切分入口底层链路仍在', () => {
  assert.match(playerSrc, /getAiSegmentationPlan/);
});

console.log(`\nF batch2: ${count} checks passed`);