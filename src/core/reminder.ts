/** F-21：学习计划与每日提醒纯逻辑。 */

import { t } from './i18n';

export type ReminderClock = { hour: number; minute: number };

export function parseReminderTime(value: string): ReminderClock {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? '').trim());
  if (!match) return { hour: 20, minute: 0 };
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function formatReminderTime(clock: ReminderClock): string {
  return `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`;
}

/** 返回下一个提醒时间点（今天未到则今天，否则明天）。 */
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

/** 每日学习目标口径：今日新增生词数 / 今日新增句子收藏数。 */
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
  return t(lang, 'studyPlan.goalProgress')
    .replace('{words}', String(progress.wordDone))
    .replace('{wordGoal}', String(progress.wordGoal))
    .replace('{sentences}', String(progress.sentenceDone))
    .replace('{sentenceGoal}', String(progress.sentenceGoal));
}

export function reminderCopy(progress: DailyProgress, lang = 'zh-CN'): string {
  if (progress.completed) return t(lang, 'studyPlan.doneCopy');
  const parts: string[] = [];
  if (progress.wordDone < progress.wordGoal) {
    parts.push(t(lang, 'studyPlan.needWords').replace('{count}', String(progress.wordGoal - progress.wordDone)));
  }
  if (progress.sentenceDone < progress.sentenceGoal) {
    parts.push(t(lang, 'studyPlan.needSentences').replace('{count}', String(progress.sentenceGoal - progress.sentenceDone)));
  }
  return t(lang, 'studyPlan.remaining').replace('{items}', parts.join(t(lang, 'studyPlan.copySeparator')));
}