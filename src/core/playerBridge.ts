import { Cue } from './types';
import { parseCaptionText } from './youtube/parse';

/**
 * 播放页 WebView bridge 的纯函数逻辑（OPT-A1）。
 *
 * 这些函数不依赖 React / WebView 实例，便于对 bridge 消息解析、时间进度合并与
 * 字幕 payload 归一化做回归测试；UI 副作用（setState、ref 更新、Promise）仍留在
 * player.tsx 的 handleMessage 中。
 */

export type PlayerBridgeMessage = { type: string; [key: string]: any };

/** 解析来自 WebView 的 JSON 消息；非法 JSON 或缺少 type 返回 null。 */
export function parsePlayerBridgeMessage(raw: unknown): PlayerBridgeMessage | null {
  if (typeof raw !== 'string') return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const message = value as Record<string, unknown>;
  if (typeof message.type !== 'string') return null;
  return message as PlayerBridgeMessage;
}

export type PlayerTimeProgress = {
  current: number;
  duration: number;
  bufferedStart: number;
  bufferedEnd: number;
  ad: boolean;
};

export type PlayerTimeChanges = {
  ad: boolean;
  current: boolean;
  duration: boolean;
  bufferedStart: boolean;
  bufferedEnd: boolean;
};

export type PlayerTimeUpdate = {
  next: PlayerTimeProgress;
  changed: PlayerTimeChanges;
  /** 广告状态从非广告切到广告的那一刻（用于取消拖动/重置缓冲态）。 */
  adStarted: boolean;
  isAd: boolean;
};

/**
 * 把 type=time 的 bridge 消息合并进上一份进度快照，并标出发生变化的字段。
 * 不修改入参对象；只接受数值/布尔合法的字段，非法字段保持旧值。
 */
export function applyTimeBridgeMessage(
  previous: PlayerTimeProgress,
  message: PlayerBridgeMessage
): PlayerTimeUpdate {
  const isAd = message.ad === true;
  const next: PlayerTimeProgress = { ...previous };
  const changed: PlayerTimeChanges = {
    ad: false,
    current: false,
    duration: false,
    bufferedStart: false,
    bufferedEnd: false,
  };
  let adStarted = false;
  if (typeof message.ad === 'boolean' && previous.ad !== message.ad) {
    next.ad = message.ad;
    changed.ad = true;
    if (message.ad) adStarted = true;
  }
  if (!isAd) {
    if (
      typeof message.current === 'number' &&
      Number.isFinite(message.current) &&
      message.current !== previous.current
    ) {
      next.current = message.current;
      changed.current = true;
    }
    if (
      typeof message.duration === 'number' &&
      Number.isFinite(message.duration) &&
      message.duration > 0 &&
      message.duration !== previous.duration
    ) {
      next.duration = message.duration;
      changed.duration = true;
    }
    if (
      typeof message.bufferedStart === 'number' &&
      Number.isFinite(message.bufferedStart) &&
      message.bufferedStart !== previous.bufferedStart
    ) {
      next.bufferedStart = message.bufferedStart;
      changed.bufferedStart = true;
    }
    if (
      typeof message.bufferedEnd === 'number' &&
      Number.isFinite(message.bufferedEnd) &&
      message.bufferedEnd !== previous.bufferedEnd
    ) {
      next.bufferedEnd = message.bufferedEnd;
      changed.bufferedEnd = true;
    }
  }
  return { next, changed, adStarted, isAd };
}

export type QualityStabilityState = { value: string; since: number };

/**
 * 画质角标防抖：上报的实际画质变化后，需要连续保持 holdMs 才提交显示，
 * 避免底层瞬时切档导致角标文字来回跳。
 */
export function nextStableQuality(
  current: string,
  pending: QualityStabilityState,
  incoming: string,
  now: number,
  holdMs: number
): { state: QualityStabilityState; commit: string | null } {
  const value = String(incoming || '');
  if (!value || value === current) {
    return { state: { value: '', since: 0 }, commit: null };
  }
  if (pending.value !== value) {
    return { state: { value, since: now }, commit: null };
  }
  if (now - pending.since < holdMs) {
    return { state: pending, commit: null };
  }
  return { state: { value: '', since: 0 }, commit: value };
}

/**
 * 归一化 caption-payload / caption-error 里的字幕数组：优先结构化 cues，
 * 没有可用 cues 时再解析纯文本字幕（VTT / json3 / srv3）。
 */
export function parseCaptionPayloadCues(message: PlayerBridgeMessage): Cue[] {
  let cues: Cue[] = [];
  if (Array.isArray(message.cues)) {
    cues = message.cues
      .map((cue: any) => ({
        start: Number(cue?.start),
        end: Number(cue?.end),
        text: String(cue?.text ?? '').trim(),
      }))
      .filter(
        (cue: Cue) =>
          Number.isFinite(cue.start) &&
          Number.isFinite(cue.end) &&
          cue.end > cue.start &&
          !!cue.text
      );
  }
  if (!cues.length && typeof message.text === 'string' && message.text.trim()) {
    try {
      cues = parseCaptionText(
        message.text,
        String(message.lang || message.languageCode || 'en')
      );
    } catch {
      cues = [];
    }
  }
  return cues;
}