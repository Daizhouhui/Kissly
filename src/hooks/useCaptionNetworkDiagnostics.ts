import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { diagnoseLoadFailure, type LoadFailureKind } from '../core/networkDiagnose';

/** 断网后轮询恢复间隔：只在"已断网导致翻译暂停"时生效，避免高频探测。 */
const OFFLINE_RECOVERY_INTERVAL_MS = 4000;
/** 翻译中断网判定超时：比字幕装载探测更短，避免译文骨架一直挂着。 */
const TRANSLATION_PROBE_TIMEOUT_MS = 1800;
/** 断网恢复探测超时。 */
const RECOVERY_PROBE_TIMEOUT_MS = 1500;

/**
 * 字幕链路的网络诊断：
 * 1. 原文字幕超时未出 → 探测出唯一结论（offline / blocked / slow）后给超时提示；
 * 2. 已在翻译但迟迟没有译文 → 判断是不是设备断网；
 * 3. 断网时只显示原文，低频轮询，网络恢复后自动通知页面重新加载字幕。
 *
 * 判定口径统一走 `diagnoseLoadFailure` 三态结论，避免各页面自己猜。
 */
export function useCaptionNetworkDiagnostics({
  captionLoading,
  captionReloadToken,
  hasCues,
  showTranslation,
  translationPending,
  timeoutMs,
  onRecovered,
}: {
  captionLoading: boolean;
  captionReloadToken: number;
  hasCues: boolean;
  showTranslation: boolean;
  translationPending: boolean;
  timeoutMs: number;
  onRecovered: () => void;
}): {
  captionLoadIssue: LoadFailureKind | null;
  translationOffline: boolean;
  setCaptionLoadIssue: Dispatch<SetStateAction<LoadFailureKind | null>>;
  setTranslationOffline: Dispatch<SetStateAction<boolean>>;
} {
  const [captionLoadIssue, setCaptionLoadIssue] = useState<LoadFailureKind | null>(null);
  const [translationOffline, setTranslationOffline] = useState(false);
  // 调用方通常传内联回调，用 ref 固定下来，避免每次渲染重建轮询定时器。
  const onRecoveredRef = useRef(onRecovered);
  onRecoveredRef.current = onRecovered;

  // 原文字幕超过 timeoutMs 还没加载出来：显示超时提示 + 重试，再探测具体原因。
  useEffect(() => {
    if (!captionLoading) {
      setCaptionLoadIssue(null);
      return;
    }
    let cancelled = false;
    setCaptionLoadIssue(null);
    const timer = setTimeout(() => {
      if (cancelled) return;
      // 先探测出唯一结论再显示，骨架保持到结论出来，避免文案跳变。
      void diagnoseLoadFailure().then((kind) => {
        if (cancelled) return;
        setCaptionLoadIssue(kind);
        if (kind === 'offline') setTranslationOffline(true);
      });
    }, timeoutMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [captionLoading, captionReloadToken, timeoutMs]);

  // 有原文字幕、正在翻译但还没出译文：探测一次是不是设备断网。
  useEffect(() => {
    if (!hasCues || !showTranslation) return;
    if (!translationPending || translationOffline) return;
    let cancelled = false;
    void diagnoseLoadFailure(TRANSLATION_PROBE_TIMEOUT_MS).then((kind) => {
      if (cancelled) return;
      setTranslationOffline(kind === 'offline');
    });
    return () => {
      cancelled = true;
    };
  }, [hasCues, showTranslation, translationPending, translationOffline]);

  // 断网后只显示原文字幕；每隔几秒探测一次，网络恢复后自动继续翻译。
  useEffect(() => {
    if (!translationOffline || !hasCues) return;
    let cancelled = false;
    const timer = setInterval(() => {
      void diagnoseLoadFailure(RECOVERY_PROBE_TIMEOUT_MS).then((kind) => {
        if (cancelled || kind === 'offline') return;
        setTranslationOffline(false);
        onRecoveredRef.current();
      });
    }, OFFLINE_RECOVERY_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [translationOffline, hasCues]);

  return {
    captionLoadIssue,
    translationOffline,
    setCaptionLoadIssue,
    setTranslationOffline,
  };
}