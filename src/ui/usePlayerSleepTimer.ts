import { useEffect, useRef, useState } from 'react';

import { tr } from '@/src/core/i18n';
import {
  sleepDeadline,
  sleepTimerLabel,
  type SleepTimerPreset,
} from '@/src/core/sleepTimer';
import { playerToast } from '@/src/ui/playerHelpers';

type SleepTimerHost = {
  videoId: string;
  send: (script: string) => void;
  mirrorPlaying: (value: boolean) => void;
};

/**
 * Countdown / end-of-video sleep timer for the player. The owner supplies the
 * bridge sender and playing mirror so the hook can pause playback on expiry.
 */
export function usePlayerSleepTimer({ videoId, send, mirrorPlaying }: SleepTimerHost) {
  const [sleepPreset, setSleepPreset] = useState<SleepTimerPreset | null>(null);
  const sleepPresetRef = useRef<SleepTimerPreset | null>(null);
  const [sleepDeadlineAt, setSleepDeadlineAt] = useState<number | null>(null);
  const [sleepNow, setSleepNow] = useState(Date.now());
  const sleepRemainingMs =
    sleepDeadlineAt == null ? 0 : Math.max(0, sleepDeadlineAt - sleepNow);

  useEffect(() => {
    sleepPresetRef.current = sleepPreset;
  }, [sleepPreset]);

  useEffect(() => {
    if (sleepDeadlineAt == null) return;
    const timer = setInterval(() => setSleepNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [sleepDeadlineAt]);

  useEffect(() => {
    if (sleepDeadlineAt == null || sleepNow < sleepDeadlineAt) return;
    setSleepDeadlineAt(null);
    setSleepPreset(null);
    sleepPresetRef.current = null;
    send('window.__kiss && window.__kiss.pause(); true;');
    mirrorPlaying(false);
    playerToast.info(tr("睡眠定时已到，已暂停播放"));
  }, [sleepNow, sleepDeadlineAt]);

  useEffect(() => {
    setSleepPreset(null);
    sleepPresetRef.current = null;
    setSleepDeadlineAt(null);
  }, [videoId]);

  const startSleepTimer = (preset: SleepTimerPreset) => {
    const deadline = sleepDeadline(preset, Date.now());
    sleepPresetRef.current = preset;
    setSleepPreset(preset);
    setSleepDeadlineAt(deadline);
    setSleepNow(Date.now());
    if (preset === 'end-of-video') {
      playerToast.success(tr("将在本集播完后自动暂停"));
    } else {
      playerToast.success(tr("已设置 {time} 后暂停", { time: sleepTimerLabel(preset) }));
    }
  };

  const cancelSleepTimer = () => {
    sleepPresetRef.current = null;
    setSleepPreset(null);
    setSleepDeadlineAt(null);
    playerToast.info(tr("已取消睡眠定时"));
  };

  return {
    sleepPreset,
    sleepPresetRef,
    sleepDeadlineAt,
    sleepRemainingMs,
    setSleepPreset,
    setSleepDeadlineAt,
    startSleepTimer,
    cancelSleepTimer,
  };
}