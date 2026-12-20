import { Ionicons } from '@expo/vector-icons';

import type { SubtitleMode } from '@/src/core/types';
import { captionToastKind, type CaptionStatusCode } from '@/src/core/captionStatus';
import { toast } from '@/src/ui/app-toast';
import { tr } from '@/src/core/i18n';
import type { LoadFailureKind } from '@/src/core/networkDiagnose';

// 视频超过这个时间还没加载好就给出超时提示和重试按钮。
export const LOAD_TIMEOUT_MS = 10000;
// 原文字幕没有缓存时，5 秒还没读出来就提示并给重试按钮。
export const CAPTION_LOAD_TIMEOUT_MS = 5000;


export function isNetworkLikeError(error: unknown): boolean {
  const err = error as { name?: string; message?: string } | null;
  const message = String(err?.message ?? error ?? '');
  return (
    err?.name === 'TypeError' ||
    err?.name === 'HttpTimeoutError' ||
    /network request failed|failed to fetch|load failed|timed out|timeout|超时|abort/i.test(
      message
    )
  );
}

export type LoadIssueCopy = {
  icon: 'wifi-off' | 'timer-outline';
  title: string;
  message: string;
};

export function videoIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: tr("网络未连接"),
      message: tr("请检查 Wi-Fi 或移动数据后重试。"),
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: tr("视频加载超时"),
      message: tr("连不上 YouTube，请检查网络或 VPN 后重试。"),
    };
  }
  return {
    icon: 'timer-outline',
    title: tr("视频加载超时"),
    message: tr("网络较慢，视频还没加载出来，请稍后重试。"),
  };
}

export function captionIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: tr("字幕加载失败"),
      message: tr("网络未连接"),
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: tr("字幕加载失败"),
      message: tr("连不上 YouTube，请检查网络或 VPN"),
    };
  }
  return {
    icon: 'timer-outline',
    title: tr("字幕加载失败"),
    message: tr("网络较慢，请稍后重试"),
  };
}

// Keep player feedback above the control bar instead of covering it.
export const PLAYER_TOAST_OFFSET = { bottomOffset: 120 };
export const playerToast = {
  success: (message: string) => toast.success(message, PLAYER_TOAST_OFFSET),
  info: (message: string) => toast.info(message, PLAYER_TOAST_OFFSET),
  error: (message: string) => toast.error(message, PLAYER_TOAST_OFFSET),
};

export type CaptionStatusToast = { tone: 'info' | 'error'; message: string };

export function captionStatusToast(
  code: CaptionStatusCode
): CaptionStatusToast | null {
  switch (captionToastKind(code)) {
    case 'noCaption':
      return { tone: 'info', message: tr('这个视频没有字幕') };
    case 'readFailed':
      return { tone: 'error', message: tr('字幕读取失败，请稍后重试') };
    case 'partialFailed':
      return { tone: 'error', message: tr('部分字幕翻译失败，稍后会自动重试') };
    case 'translateFailed':
      return { tone: 'error', message: tr('字幕翻译失败，请稍后重试') };
    default:
      return null;
  }
}

export function sentenceModeLabel(mode: 'smart' | 'whole' | 'ai'): string {
  if (mode === 'ai') return tr("AI 断句");
  if (mode === 'whole') return tr("整句");
  return tr("智能断句");
}

export function formatTime(value: number) {
  if (!isFinite(value) || value < 0) value = 0;
  const total = Math.floor(value);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const FONT_SIZE_PROFILES = {
  portrait: { min: 16, max: 28, presets: [18, 20, 22, 24, 26] },
  listening: { min: 16, max: 28, presets: [18, 20, 22, 24, 26] },
  landscape: { min: 14, max: 32, presets: [16, 20, 24, 26, 28] },
} as const;
export type FontSizeTarget = keyof typeof FONT_SIZE_PROFILES;
export const RATE_PRESETS = [0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5];
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;
export const RATE_DOTS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2];

export type SubtitleModeOption = {
  id: SubtitleMode;
  label: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
};

export const SUBTITLE_MODE_OPTIONS: SubtitleModeOption[] = [
  { id: 'original', label: '原文字幕', desc: '只显示视频原语言', icon: 'document-text-outline' },
  { id: 'translation', label: '翻译字幕', desc: '只显示中文翻译', icon: 'language-outline' },
  { id: 'bilingual', label: '双语字幕', desc: '原文 + 翻译', icon: 'chatbubbles-outline' },
];

export function subtitleModeOption(mode: SubtitleMode) {
  return SUBTITLE_MODE_OPTIONS.find((option) => option.id === mode) ?? SUBTITLE_MODE_OPTIONS[2];
}

export function sentenceFavoriteId(videoId: string, start: number) {
  return `${videoId}:${start.toFixed(2)}`;
}