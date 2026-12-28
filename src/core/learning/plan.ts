import type { Logger } from '../foundation/log';

/** Study plan, daily goals and reminder logic (pure; platform notifications injected). */

export type ReminderClock = { hour: number; minute: number };

export type StudyPlanLang = 'zh-CN' | 'zh-TW' | 'en-US';

type StudyPlanCopy = {
  goalProgress: string;
  needWords: string;
  needSentences: string;
  remaining: string;
  copySeparator: string;
  doneCopy: string;
  reminderTitle: string;
  reminderBody: string;
};

const COPY: Record<StudyPlanLang, StudyPlanCopy> = {
  'zh-CN': {
    goalProgress: '今日新增生词 {words}/{wordGoal} · 今日新增句子 {sentences}/{sentenceGoal}',
    needWords: '今日新增 {count} 个生词',
    needSentences: '今日新增 {count} 个句子',
    remaining: '今日目标还差：{items}',
    copySeparator: '、',
    doneCopy: '今日新增目标已完成，继续保持！',
    reminderTitle: 'Kissly 每日学习',
    reminderBody: '打开 Kissly，完成今日新增生词与句子收藏目标吧',
  },
  'zh-TW': {
    goalProgress: '今日新增生詞 {words}/{wordGoal} · 今日新增句子 {sentences}/{sentenceGoal}',
    needWords: '今日新增 {count} 個生詞',
    needSentences: '今日新增 {count} 個句子',
    remaining: '今日目標還差：{items}',
    copySeparator: '、',
    doneCopy: '今日新增目標已完成，繼續保持！',
    reminderTitle: 'Kissly 每日學習',
    reminderBody: '開啟 Kissly，完成今日新增生詞與句子收藏目標吧',
  },
  'en-US': {
    goalProgress: 'New words {words}/{wordGoal} · New sentences {sentences}/{sentenceGoal}',
    needWords: 'Add {count} new word(s) today',
    needSentences: 'Add {count} new sentence(s) today',
    remaining: 'Still needed today: {items}',
    copySeparator: ', ',
    doneCopy: "Today's new goal is complete. Keep it up!",
    reminderTitle: 'Kissly daily study',
    reminderBody: 'Open Kissly and finish today’s new words and sentence favorites.',
  },
};

function normalizeLang(lang?: string): StudyPlanLang {
  if (lang === 'zh-TW' || lang === 'en-US') return lang;
  return 'zh-CN';
}

function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] === undefined ? match : vars[name],
  );
}

export function studyPlanCopy(lang?: string): StudyPlanCopy {
  return COPY[normalizeLang(lang)];
}

export function parseReminderTime(value: string): ReminderClock {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? '').trim());
  if (!match) return { hour: 20, minute: 0 };
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function isValidReminderTime(value: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(value ?? '').trim());
}

export function formatReminderTime(clock: ReminderClock): string {
  return `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`;
}

/** Next reminder instant: today if not passed yet, otherwise tomorrow. */
export function nextReminderAt(value: string, now = Date.now()): number {
  const clock = parseReminderTime(value);
  const date = new Date(now);
  const target = new Date(now);
  target.setHours(clock.hour, clock.minute, 0, 0);
  if (target.getTime() <= date.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export type DailyProgress = {
  wordDone: number;
  wordGoal: number;
  sentenceDone: number;
  sentenceGoal: number;
  wordPercent: number;
  sentencePercent: number;
  completed: boolean;
};

export function computeDailyProgress(input: {
  wordDone: number;
  sentenceDone: number;
  wordGoal: number;
  sentenceGoal: number;
}): DailyProgress {
  const wordGoal = Math.max(1, Math.round(input.wordGoal || 1));
  const sentenceGoal = Math.max(1, Math.round(input.sentenceGoal || 1));
  const wordDone = Math.max(0, input.wordDone || 0);
  const sentenceDone = Math.max(0, input.sentenceDone || 0);
  return {
    wordDone,
    wordGoal,
    sentenceDone,
    sentenceGoal,
    wordPercent: Math.min(100, Math.round((wordDone / wordGoal) * 100)),
    sentencePercent: Math.min(100, Math.round((sentenceDone / sentenceGoal) * 100)),
    completed: wordDone >= wordGoal && sentenceDone >= sentenceGoal,
  };
}

export function dayStartTimestamp(now = Date.now()): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Daily goal basis: new words created today / sentence favorites saved today. */
export function computeTodayProgress(input: {
  vocabulary: { createdAt: number }[];
  sentenceFavorites: { savedAt: number }[];
  dailyWordGoal: number;
  dailySentenceGoal: number;
  now?: number;
}): DailyProgress {
  const todayStart = dayStartTimestamp(input.now ?? Date.now());
  return computeDailyProgress({
    wordDone: input.vocabulary.filter((item) => item.createdAt >= todayStart).length,
    sentenceDone: input.sentenceFavorites.filter((item) => item.savedAt >= todayStart).length,
    wordGoal: input.dailyWordGoal,
    sentenceGoal: input.dailySentenceGoal,
  });
}

export function dailyGoalProgressCopy(progress: DailyProgress, lang = 'zh-CN'): string {
  return interpolate(studyPlanCopy(lang).goalProgress, {
    words: String(progress.wordDone),
    wordGoal: String(progress.wordGoal),
    sentences: String(progress.sentenceDone),
    sentenceGoal: String(progress.sentenceGoal),
  });
}

export function reminderCopy(progress: DailyProgress, lang = 'zh-CN'): string {
  const copy = studyPlanCopy(lang);
  if (progress.completed) return copy.doneCopy;
  const parts: string[] = [];
  if (progress.wordDone < progress.wordGoal) {
    parts.push(
      interpolate(copy.needWords, { count: String(progress.wordGoal - progress.wordDone) }),
    );
  }
  if (progress.sentenceDone < progress.sentenceGoal) {
    parts.push(
      interpolate(copy.needSentences, {
        count: String(progress.sentenceGoal - progress.sentenceDone),
      }),
    );
  }
  return interpolate(copy.remaining, { items: parts.join(copy.copySeparator) });
}

export const DAILY_REMINDER_ID = 'kissly-daily-study';

export type ReminderSyncResult =
  | { status: 'scheduled'; hour: number; minute: number }
  | { status: 'disabled' }
  | { status: 'denied' }
  | { status: 'unavailable'; message: string };

export type ReminderNotificationPort = {
  cancel(id: string): Promise<void>;
  ensureChannel?(): Promise<void>;
  requestPermission(): Promise<boolean>;
  scheduleDaily(input: {
    id: string;
    hour: number;
    minute: number;
    title: string;
    body: string;
  }): Promise<void>;
};

/**
 * Orchestrates the daily reminder against an injected notification port.
 * The expo-notifications adapter lives in the app-shell layer; this function
 * stays pure and testable with a fake port.
 */
export async function syncDailyReminder(input: {
  enabled: boolean;
  time: string;
  lang?: string;
  port: ReminderNotificationPort;
  logger?: Logger;
}): Promise<ReminderSyncResult> {
  const copy = studyPlanCopy(input.lang);
  try {
    await input.port.cancel(DAILY_REMINDER_ID);
    if (!input.enabled) return { status: 'disabled' };
    await input.port.ensureChannel?.();
    const granted = await input.port.requestPermission();
    if (!granted) return { status: 'denied' };
    const { hour, minute } = parseReminderTime(input.time);
    await input.port.scheduleDaily({
      id: DAILY_REMINDER_ID,
      hour,
      minute,
      title: copy.reminderTitle,
      body: copy.reminderBody,
    });
    return { status: 'scheduled', hour, minute };
  } catch (error) {
    input.logger?.warn('daily reminder sync failed', { enabled: input.enabled }, error);
    return {
      status: 'unavailable',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
