/** F-12：睡眠定时纯逻辑。 */

import { tr } from './i18n';

export type SleepTimerPreset = 5 | 10 | 15 | 30 | 'end-of-video';

export const SLEEP_TIMER_PRESETS: SleepTimerPreset[] = [5, 10, 15, 30, 'end-of-video'];

export function sleepTimerDurationMs(preset: SleepTimerPreset): number | null {
  if (preset === 'end-of-video') return null;
  return preset * 60 * 1000;
}

export function sleepDeadline(
  preset: SleepTimerPreset,
  now = Date.now()
): number | null {
  const duration = sleepTimerDurationMs(preset);
  return duration == null ? null : now + duration;
}

export function sleepTimerRemainingMs(
  deadline: number | null,
  now = Date.now()
): number {
  if (deadline == null) return 0;
  return Math.max(0, deadline - now);
}

export function shouldPauseForEndOfVideo(
  preset: SleepTimerPreset | null,
  ended: boolean
): boolean {
  return preset === 'end-of-video' && ended;
}

export function formatSleepRemaining(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function sleepTimerLabel(preset: SleepTimerPreset): string {
  return preset === 'end-of-video' ? tr('播完当前视频') : tr('{minutes} 分钟', { minutes: preset });
}