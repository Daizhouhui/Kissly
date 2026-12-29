import { createManualClock } from '../../foundation/clock';
import { AppError } from '../../foundation/result';
import {
  computeDailyProgress,
  computeTodayProgress,
  createShadowingSession,
  createSpeechController,
  DAILY_REMINDER_ID,
  dailyGoalProgressCopy,
  formatReminderTime,
  INITIAL_SHADOWING_STATE,
  isValidReminderTime,
  nextReminderAt,
  normalizeSpeechText,
  parseReminderTime,
  reminderCopy,
  resolveSpeechOptions,
  shadowingReducer,
  studyPlanCopy,
  syncDailyReminder,
  type ReminderNotificationPort,
  type SpeechSynthesizer,
} from '../index';

describe('learning/plan', () => {
  it('parses and formats reminder times with safe fallback', () => {
    expect(parseReminderTime('20:30')).toEqual({ hour: 20, minute: 30 });
    expect(parseReminderTime('25:99')).toEqual({ hour: 20, minute: 0 });
    expect(formatReminderTime({ hour: 6, minute: 5 })).toBe('06:05');
    expect(isValidReminderTime('20:00')).toBe(true);
    expect(isValidReminderTime('9:00')).toBe(false);
  });

  it('picks today when the time is ahead, otherwise tomorrow', () => {
    const morning = new Date(2026, 11, 19, 8, 0, 0).getTime();
    const next = new Date(nextReminderAt('20:00', morning));
    expect(next.getDate()).toBe(19);
    expect(next.getHours()).toBe(20);
    const night = new Date(2026, 11, 19, 21, 0, 0).getTime();
    const nextDay = new Date(nextReminderAt('20:00', night));
    expect(nextDay.getDate()).toBe(20);
  });

  it('computes daily progress and localized copy', () => {
    const p = computeDailyProgress({
      wordDone: 12,
      sentenceDone: 2,
      wordGoal: 10,
      sentenceGoal: 3,
    });
    expect(p.wordPercent).toBe(100);
    expect(p.sentencePercent).toBe(67);
    expect(p.completed).toBe(false);
    expect(reminderCopy(p)).toMatch(/还差.*1 个句子/);
    expect(reminderCopy(p, 'zh-TW')).toMatch(/還差.*1 個句子/);
    expect(reminderCopy(p, 'en-US')).toMatch(/Still needed today: Add 1 new sentence/);
    const done = computeDailyProgress({
      wordDone: 10,
      sentenceDone: 3,
      wordGoal: 10,
      sentenceGoal: 3,
    });
    expect(done.completed).toBe(true);
    expect(reminderCopy(done)).toMatch(/已完成/);
    expect(reminderCopy(done, 'en-US')).toBe("Today's new goal is complete. Keep it up!");
    expect(dailyGoalProgressCopy(p, 'zh-CN')).toBe('今日新增生词 12/10 · 今日新增句子 2/3');
    expect(studyPlanCopy('xx').reminderTitle).toBe('Kissly 每日学习');
  });

  it('resolves study plan copy across zh-CN, zh-TW and en-US catalog keys', () => {
    const zh = studyPlanCopy('zh-CN');
    const tw = studyPlanCopy('zh-TW');
    const en = studyPlanCopy('en-US');

    expect(zh.reminderTitle).toBe('Kissly 每日学习');
    expect(tw.reminderTitle).toBe('Kissly 每日學習');
    expect(en.reminderTitle).toBe('Kissly daily study');

    expect(zh.reminderBody).toBe('打开 Kissly，完成今日新增生词与句子收藏目标吧');
    expect(tw.reminderBody).toBe('開啟 Kissly，完成今日新增生詞與句子收藏目標吧');
    expect(en.reminderBody).toBe("Open Kissly and reach today's new-word and saved-sentence goals");

    for (const copy of [zh, tw, en]) {
      expect(copy.goalProgress).toContain('{words}');
      expect(copy.goalProgress).toContain('{wordGoal}');
      expect(copy.goalProgress).toContain('{sentences}');
      expect(copy.goalProgress).toContain('{sentenceGoal}');
      expect(copy.needWords).toContain('{count}');
      expect(copy.needSentences).toContain('{count}');
    }
  });

  it('counts only today additions for the daily goal', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0).getTime();
    const dayStart = new Date(2026, 11, 20, 0, 0, 0).getTime();
    const progress = computeTodayProgress({
      vocabulary: [{ createdAt: dayStart }, { createdAt: dayStart - 1 }, { createdAt: now }],
      sentenceFavorites: [{ savedAt: dayStart - 1 }, { savedAt: dayStart + 5 }],
      dailyWordGoal: 2,
      dailySentenceGoal: 1,
      now,
    });
    expect(progress.wordDone).toBe(2);
    expect(progress.sentenceDone).toBe(1);
    expect(progress.completed).toBe(true);
    const partial = computeDailyProgress({
      wordDone: 0,
      sentenceDone: 0,
      wordGoal: 3,
      sentenceGoal: 2,
    });
    expect(reminderCopy(partial, 'zh-CN')).toMatch(/今日新增 3 个生词/);
    expect(reminderCopy(partial, 'zh-TW')).toMatch(/今日新增 3 個生詞/);
    expect(reminderCopy(partial, 'en-US')).toMatch(/Add 3 new word/);
    expect(dailyGoalProgressCopy(partial, 'zh-CN')).toBe('今日新增生词 0/3 · 今日新增句子 0/2');
  });

  it('orchestrates daily reminders through an injected notification port', async () => {
    const calls: string[] = [];
    const port: ReminderNotificationPort = {
      async cancel(id) {
        calls.push(`cancel:${id}`);
      },
      async ensureChannel() {
        calls.push('channel');
      },
      async requestPermission() {
        calls.push('permission');
        return true;
      },
      async scheduleDaily(input) {
        calls.push(`schedule:${input.hour}:${input.minute}:${input.title}`);
      },
    };
    const scheduled = await syncDailyReminder({ enabled: true, time: '07:05', port });
    expect(scheduled).toEqual({ status: 'scheduled', hour: 7, minute: 5 });
    expect(calls).toEqual([
      `cancel:${DAILY_REMINDER_ID}`,
      'channel',
      'permission',
      'schedule:7:5:Kissly 每日学习',
    ]);

    const disabled = await syncDailyReminder({ enabled: false, time: '07:05', port });
    expect(disabled).toEqual({ status: 'disabled' });

    const denied = await syncDailyReminder({
      enabled: true,
      time: '07:05',
      port: { ...port, requestPermission: async () => false },
    });
    expect(denied).toEqual({ status: 'denied' });

    const failing = await syncDailyReminder({
      enabled: true,
      time: '07:05',
      port: {
        ...port,
        scheduleDaily: async () => {
          throw new Error('boom');
        },
      },
    });
    expect(failing).toEqual({ status: 'unavailable', message: 'boom' });
  });
});

describe('learning/speech', () => {
  it('resolves speech options from settings with clamping', () => {
    expect(
      resolveSpeechOptions({ speechAccent: 'en-GB', speechRate: 1.2, speechPitch: 0.8 }),
    ).toEqual({ language: 'en-GB', rate: 1.2, pitch: 0.8 });
    expect(
      resolveSpeechOptions({ speechAccent: 'en-US', speechRate: 99, speechPitch: 0.1 }),
    ).toEqual({ language: 'en-US', rate: 2, pitch: 0.5 });
    expect(
      resolveSpeechOptions({ speechAccent: 'en-US', speechRate: Number.NaN, speechPitch: 1 }),
    ).toEqual({ language: 'en-US', rate: 0.9, pitch: 1 });
    expect(normalizeSpeechText('  hello   world \n')).toBe('hello world');
  });

  it('speaks through the injected synthesizer and reports failures', async () => {
    const spoken: Array<{ text: string; language: string }> = [];
    const synthesizer: SpeechSynthesizer = {
      async speak(text, options) {
        spoken.push({ text, language: options.language });
      },
      async stop() {},
    };
    const controller = createSpeechController(synthesizer);
    expect(controller.getState()).toEqual({ status: 'idle' });
    const empty = await controller.speak('   ', { language: 'en-US', rate: 1, pitch: 1 });
    expect(empty.ok).toBe(true);
    expect(spoken.length).toBe(0);

    const result = await controller.speak('  hello  ', {
      language: 'en-US',
      rate: 1,
      pitch: 1,
    });
    expect(result.ok).toBe(true);
    expect(spoken).toEqual([{ text: 'hello', language: 'en-US' }]);
    expect(controller.getState()).toEqual({ status: 'idle' });

    const failing = createSpeechController({
      async speak() {
        throw new Error('tts unavailable');
      },
      async stop() {
        throw new Error('stop failed');
      },
    });
    const failed = await failing.speak('hello', { language: 'en-US', rate: 1, pitch: 1 });
    expect(failed.ok).toBe(false);
    expect(failing.getState().status).toBe('error');
    const stopFailed = await failing.stop();
    expect(stopFailed.ok).toBe(false);
  });
});

describe('learning/shadowing', () => {
  it('runs the follow-read recording state machine', () => {
    const clock = createManualClock(1_000);
    const session = createShadowingSession(clock);
    expect(session.getState()).toEqual(INITIAL_SHADOWING_STATE);

    session.startRecording();
    expect(session.getState().phase).toBe('recording');
    clock.advance(2_500);
    session.tick();
    expect(session.getState().elapsedSeconds).toBe(2);

    const stopped = session.stopRecording('file://rec.m4a');
    expect(stopped.phase).toBe('recorded');
    expect(stopped.recordingUri).toBe('file://rec.m4a');

    expect(session.play().phase).toBe('playing');
    expect(session.playbackEnded().phase).toBe('recorded');
    expect(session.discard()).toEqual(INITIAL_SHADOWING_STATE);
  });

  it('handles missing recordings and failures', () => {
    const clock = createManualClock(0);
    const session = createShadowingSession(clock);
    session.startRecording();
    const missing = session.stopRecording();
    expect(missing.phase).toBe('error');
    expect(missing.error?.kind).toBe('storage');

    const failed = session.fail(new Error('mic denied'));
    expect(failed.phase).toBe('error');
    expect(failed.error).toBeInstanceOf(AppError);

    const idle = shadowingReducer(INITIAL_SHADOWING_STATE, { type: 'play' });
    expect(idle).toBe(INITIAL_SHADOWING_STATE);
    const tickIdle = shadowingReducer(INITIAL_SHADOWING_STATE, { type: 'tick', at: 5 });
    expect(tickIdle).toBe(INITIAL_SHADOWING_STATE);
  });
});
