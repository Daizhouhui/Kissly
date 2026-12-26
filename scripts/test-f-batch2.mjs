import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const fs = { readFileSync };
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
  readFileSync(new URL('../src/core/playerWebScript.ts', import.meta.url), 'utf8') +
  '\n' +
  // 横屏字幕层已抽成独立组件，位置与动画断言跟着组件走。
  readFileSync(
    new URL('../src/ui/player/LandscapeSubtitleOverlay.tsx', import.meta.url),
    'utf8'
  ) +
  '\n' +
  // 主设置面板已抽成独立组件，面板内的行断言跟着组件走。
  readFileSync(new URL('../src/ui/player/PlayerMainSettingsPanel.tsx', import.meta.url), 'utf8') +
  '\n' +
  // 更多设置弹层（跟读录音等）2026-12 也搬出了页面，一并读进来。
  readFileSync(
    new URL('../src/ui/player/PlayerMoreSettingsSheet.tsx', import.meta.url),
    'utf8'
  ) +
  '\n' +
  // 横屏叠层（手势层/顶栏/字幕层）已抽成独立组件，手势层断言跟着组件走。
  readFileSync(new URL('../src/ui/player/PlayerLandscapeLayer.tsx', import.meta.url), 'utf8');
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

check('F-11: 手势开关透传、运行期切换与横屏手势层', () => {
  // S3：注入与订阅都下沉到 PlayerGestureBridge / PlayerGestureLayer，
  // 页面体只用 getState() 现取当前值给 bridge 脚本。
  const bridgeSrc = fs.readFileSync(
    new URL('../src/ui/player/PlayerGestureBridge.tsx', import.meta.url),
    'utf8'
  );
  assert.match(bridgeSrc, /__kissGesturesEnabled/);
  assert.match(bridgeSrc, /state\.settings\.playerGestures !== false/);
  assert.match(playerSrc, /window\.__kissGesturesEnabled =/);
  assert.match(playerSrc, /window\.__kissGesturesEnabled === false\) return;/);
  assert.match(playerSrc, /useAppStore\.getState\(\)\.settings\.playerGestures !== false/);
  assert.match(playerSrc, /<PlayerGestureBridge /);
  // 手势层已随横屏叠层搬到 PlayerLandscapeLayer，页面侧改为传 onSeek 回调。
  assert.match(playerSrc, /onSeek: handleGestureSeek/);
  assert.match(playerSrc, /<PlayerGestureLayer[\s\S]{0,700}onSeek=\{gesture\.onSeek\}/);
});

check('F-18: 横屏字幕无切换动画、连续位置可调，颜色可自定义且默认纯白', () => {
  assert.doesNotMatch(playerSrc, /subtitleEnterStyle/);
  assert.doesNotMatch(playerSrc, /subEnterOpacity/);
  assert.doesNotMatch(playerSrc, /<Reanimated\.View/);
  assert.match(playerSrc, /styles\.landSubWrap,[\s\S]{0,120}top: minTop/);
  assert.match(playerSrc, /transform: \[\{ translateY \}\]/);
  // 字幕层参数改为对象字面量传入 PlayerLandscapeLayer，断言跟着新写法走。
  assert.match(playerSrc, /minTop: landSubMinTop/);
  assert.match(playerSrc, /translateY: landSubTranslateY/);
  assert.doesNotMatch(playerSrc, /styles\.landSubWrap,[\s\S]{0,260}controlsVisible/);
  assert.match(playerSrc, /title=\{tr\("横屏字幕位置"\)\}/);
  assert.match(playerSrc, /landSub\.openAdjust\(\)/);
  assert.match(playerSrc, /<PlayerLandscapeLayer/);
  assert.match(playerSrc, /onChange: \(next\) => \{[\s\S]{0,160}landSubTranslateY\.setValue/);
  assert.match(
    playerSrc,
    /overlayOriginalColor =[\s\S]{0,160}\?\? '#FFFFFF'/
  );
  assert.match(
    playerSrc,
    /overlayTranslationColor =[\s\S]{0,160}\?\? '#FFFFFF'/
  );
  assert.match(playerSrc, /styles\.landSubOriginal,[\s\S]{0,120}color: originalColor/);
  assert.match(playerSrc, /styles\.landSubTranslation,[\s\S]{0,120}color: translationColor/);
  assert.match(playerSrc, /originalColor: overlayOriginalColor/);
  assert.match(playerSrc, /translationColor: overlayTranslationColor/);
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
  assert.match(reminder.reminderCopy(reminder.computeDailyProgress({ wordDone: 0, wordGoal: 2, sentenceDone: 1, sentenceGoal: 1 }), 'en-US'), /Still needed today: Add 2 new word/);
  assert.equal(reminder.reminderCopy(reminder.computeDailyProgress({ wordDone: 2, wordGoal: 2, sentenceDone: 1, sentenceGoal: 1 }), 'en-US'), 'Today\'s new goal is complete. Keep it up!');
  assert.equal(i18n.t('en-US', 'cache.title'), 'Cache management');
  assert.equal(i18n.t('zh-TW', 'cache.cat.captions'), '字幕與翻譯');
  assert.match(cacheSrc, /useI18n\(\)/);
  assert.match(cacheSrc, /cache\.clearOneTitle/);
});

check('F-15: AI 句子切分入口底层链路仍在', () => {
  assert.match(playerSrc, /getAiSegmentationPlan/);
});

console.log(`\nF batch2: ${count} checks passed`);