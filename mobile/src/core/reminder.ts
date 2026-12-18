/** F-21：学习计划与每日提醒纯逻辑。 */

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

export function reminderCopy(progress: DailyProgress): string {
  if (progress.completed) return '今日学习目标已完成，继续保持！';
  const parts: string[] = [];
  if (progress.wordDone < progress.wordGoal) {
    parts.push(`收藏 ${progress.wordGoal - progress.wordDone} 个生词`);
  }
  if (progress.sentenceDone < progress.sentenceGoal) {
    parts.push(`收藏 ${progress.sentenceGoal - progress.sentenceDone} 个句子`);
  }
  return `今天还差：${parts.join('、')}`;
}