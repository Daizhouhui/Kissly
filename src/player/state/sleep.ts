import type { PlayerMessageKey } from '../i18n';
import type { SleepTimerPreset } from './types';

export type { SleepTimerPreset };

export const SLEEP_TIMER_PRESETS: SleepTimerPreset[] = [5, 10, 15, 30, 'end-of-video'];

export function sleepTimerDurationMs(preset: SleepTimerPreset): number | null {
  if (preset === 'end-of-video') return null;
  return preset * 60 * 1000;
}

export function sleepDeadline(preset: SleepTimerPreset, now: number): number | null {
  const duration = sleepTimerDurationMs(preset);
  return duration == null ? null : now + duration;
}

export function sleepTimerRemainingMs(deadline: number | null, now: number): number {
  if (deadline == null) return 0;
  return Math.max(0, deadline - now);
}

export function shouldPauseForEndOfVideo(preset: SleepTimerPreset | null, ended: boolean): boolean {
  return preset === 'end-of-video' && ended;
}

export function formatSleepRemaining(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function sleepPresetLabelKey(preset: SleepTimerPreset): PlayerMessageKey {
  switch (preset) {
    case 5:
      return 'more.sleepPreset5';
    case 10:
      return 'more.sleepPreset10';
    case 15:
      return 'more.sleepPreset15';
    case 30:
      return 'more.sleepPreset30';
    default:
      return 'more.sleepPresetEnd';
  }
}
