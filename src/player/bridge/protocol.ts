import { AppError, err, ok, type Result } from '../../core/foundation';
import { BRIDGE_PROTOCOL_VERSION, MAX_BRIDGE_MESSAGE_BYTES } from './types';
import type {
  BridgeAudioTrack,
  BridgeCommand,
  BridgeCue,
  BridgeCueToken,
  BridgeErrorCode,
  BridgeEvent,
  BridgeProblemReason,
  QualityPref,
  RawTrack,
} from './types';

const QUALITY_PREFS: readonly QualityPref[] = [
  'auto',
  'highres',
  'hd2880',
  'hd2160',
  'hd1440',
  'hd1080',
  'hd720',
  'large',
  'medium',
  'small',
  'tiny',
];

const ERROR_CODES: readonly BridgeErrorCode[] = [
  'source-rejected',
  'script-throw',
  'command-encode',
  'command-rejected',
  'seek-watch-failed',
  'quality-apply-failed',
  'caption-fetch-failed',
  'audio-track-failed',
  'unknown',
];

const PROBLEM_REASONS: readonly BridgeProblemReason[] = [
  'unavailable-text',
  'video-error',
  'missing-video',
  'bridge',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

// 当前受支持的桥接协议版本集合；未来需要兼容 2.x 时在此追加并保持降级路径。
const SUPPORTED_PROTOCOL_VERSIONS: readonly number[] = [BRIDGE_PROTOCOL_VERSION];

function isSupportedProtocolVersion(value: unknown): value is number {
  return typeof value === 'number' && SUPPORTED_PROTOCOL_VERSIONS.includes(value);
}

export function isQualityPref(value: unknown): value is QualityPref {
  return typeof value === 'string' && (QUALITY_PREFS as readonly string[]).includes(value);
}

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

function unknownError(message: string, code = 'bridge-unknown'): AppError {
  return AppError.parse(message, { code });
}

function decodeCueToken(value: unknown): BridgeCueToken | null {
  if (!isRecord(value)) return null;
  const { text, start, end } = value;
  if (typeof text !== 'string' || !isFiniteNumber(start) || !isFiniteNumber(end)) return null;
  return { text, start, end };
}

function decodeCue(value: unknown): BridgeCue | null {
  if (!isRecord(value)) return null;
  const { start, end, text, tokens, timingPrecision } = value;
  if (!isFiniteNumber(start) || !isFiniteNumber(end) || typeof text !== 'string') return null;
  if (end < start) return null;
  const cue: BridgeCue = { start, end, text };
  if (tokens !== undefined) {
    if (!Array.isArray(tokens)) return null;
    const decoded: BridgeCueToken[] = [];
    for (const token of tokens) {
      const parsed = decodeCueToken(token);
      if (!parsed) return null;
      decoded.push(parsed);
    }
    cue.tokens = decoded;
  }
  if (timingPrecision !== undefined) {
    if (timingPrecision !== 'word' && timingPrecision !== 'cue') return null;
    cue.timingPrecision = timingPrecision;
  }
  return cue;
}

function decodeAudioTrack(value: unknown): BridgeAudioTrack | null {
  if (!isRecord(value)) return null;
  const { id, name, lang } = value;
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  if (lang !== undefined && typeof lang !== 'string') return null;
  return lang === undefined ? { id, name } : { id, name, lang };
}

function decodeRawTrack(value: unknown): RawTrack | null {
  if (!isRecord(value)) return null;
  const { baseUrl, languageCode, name } = value;
  if (typeof baseUrl !== 'string' || !baseUrl) return null;
  if (languageCode !== undefined && typeof languageCode !== 'string') return null;
  if (name !== undefined && typeof name !== 'string') return null;
  return {
    baseUrl,
    ...(languageCode === undefined ? {} : { languageCode }),
    ...(name === undefined ? {} : { name }),
  };
}

function decodeTick(message: Record<string, unknown>): BridgeEvent | null {
  const {
    timeSec,
    durationSec,
    bufferedStart,
    bufferedEnd,
    playing,
    ended,
    ready,
    buffering,
    rate,
    adPlaying,
    quality,
    qualityPref,
    qualitySwitching,
  } = message;
  if (
    !isFiniteNumber(timeSec) ||
    !isFiniteNumber(durationSec) ||
    !isFiniteNumber(bufferedStart) ||
    !isFiniteNumber(bufferedEnd) ||
    typeof playing !== 'boolean' ||
    typeof ended !== 'boolean' ||
    typeof ready !== 'boolean' ||
    typeof buffering !== 'boolean' ||
    !isFiniteNumber(rate) ||
    typeof adPlaying !== 'boolean' ||
    typeof quality !== 'string' ||
    !isQualityPref(qualityPref) ||
    typeof qualitySwitching !== 'boolean'
  ) {
    return null;
  }
  return {
    v: 1,
    kind: 'tick',
    timeSec,
    durationSec,
    bufferedStart,
    bufferedEnd,
    playing,
    ended,
    ready,
    buffering,
    rate,
    adPlaying,
    quality,
    qualityPref,
    qualitySwitching,
  };
}

function decodeEventRecord(message: Record<string, unknown>): BridgeEvent | null {
  if (!isSupportedProtocolVersion(message.v)) return null;
  const kind = message.kind;
  switch (kind) {
    case 'ready': {
      if (message.videoId !== undefined && typeof message.videoId !== 'string') return null;
      return message.videoId === undefined
        ? { v: 1, kind: 'ready' }
        : { v: 1, kind: 'ready', videoId: message.videoId };
    }
    case 'tick':
      return decodeTick(message);
    case 'qualities': {
      if (!isStringArray(message.available)) return null;
      return { v: 1, kind: 'qualities', available: message.available };
    }
    case 'audio-tracks': {
      if (!Array.isArray(message.tracks)) return null;
      const tracks: BridgeAudioTrack[] = [];
      for (const item of message.tracks) {
        const track = decodeAudioTrack(item);
        if (!track) return null;
        tracks.push(track);
      }
      if (message.currentId !== undefined && typeof message.currentId !== 'string') return null;
      return message.currentId === undefined
        ? { v: 1, kind: 'audio-tracks', tracks }
        : { v: 1, kind: 'audio-tracks', tracks, currentId: message.currentId };
    }
    case 'audio-track-result': {
      if (typeof message.ok !== 'boolean' || typeof message.id !== 'string') return null;
      if (message.name !== undefined && typeof message.name !== 'string') return null;
      if (message.reason !== undefined && typeof message.reason !== 'string') return null;
      return {
        v: 1,
        kind: 'audio-track-result',
        ok: message.ok,
        id: message.id,
        ...(message.name === undefined ? {} : { name: message.name }),
        ...(message.reason === undefined ? {} : { reason: message.reason }),
      };
    }
    case 'seek-stalled': {
      if (!isFiniteNumber(message.targetSec) || typeof message.paused !== 'boolean') return null;
      return { v: 1, kind: 'seek-stalled', targetSec: message.targetSec, paused: message.paused };
    }
    case 'cue-ended': {
      if (!isFiniteNumber(message.timeSec) || !isFiniteNumber(message.cueEndSec)) return null;
      return { v: 1, kind: 'cue-ended', timeSec: message.timeSec, cueEndSec: message.cueEndSec };
    }
    case 'gesture-seek': {
      if (message.side !== 'left' && message.side !== 'right') return null;
      if (!isFiniteNumber(message.targetSec)) return null;
      return { v: 1, kind: 'gesture-seek', side: message.side, targetSec: message.targetSec };
    }
    case 'caption-payload': {
      if (typeof message.videoId !== 'string' || typeof message.source !== 'string') return null;
      if (message.url !== undefined && typeof message.url !== 'string') return null;
      if (message.text !== undefined && typeof message.text !== 'string') return null;
      if (message.lang !== undefined && typeof message.lang !== 'string') return null;
      let cues: BridgeCue[] | undefined;
      if (message.cues !== undefined) {
        if (!Array.isArray(message.cues)) return null;
        cues = [];
        for (const item of message.cues) {
          const cue = decodeCue(item);
          if (!cue) return null;
          cues.push(cue);
        }
      }
      return {
        v: 1,
        kind: 'caption-payload',
        videoId: message.videoId,
        source: message.source,
        ...(message.url === undefined ? {} : { url: message.url }),
        ...(cues === undefined ? {} : { cues }),
        ...(message.text === undefined ? {} : { text: message.text }),
        ...(message.lang === undefined ? {} : { lang: message.lang }),
      };
    }
    case 'caption-error': {
      if (typeof message.reason !== 'string') return null;
      if (message.videoId !== undefined && typeof message.videoId !== 'string') return null;
      return message.videoId === undefined
        ? { v: 1, kind: 'caption-error', reason: message.reason }
        : { v: 1, kind: 'caption-error', videoId: message.videoId, reason: message.reason };
    }
    case 'problem': {
      if (!PROBLEM_REASONS.includes(message.reason as BridgeProblemReason)) return null;
      if (message.state !== undefined && !isFiniteNumber(message.state)) return null;
      if (message.code !== undefined && !isFiniteNumber(message.code)) return null;
      if (message.text !== undefined && typeof message.text !== 'string') return null;
      return {
        v: 1,
        kind: 'problem',
        reason: message.reason as BridgeProblemReason,
        ...(message.state === undefined ? {} : { state: message.state }),
        ...(message.code === undefined ? {} : { code: message.code }),
        ...(message.text === undefined ? {} : { text: message.text }),
      };
    }
    case 'blocked': {
      if (message.host !== undefined && typeof message.host !== 'string') return null;
      return message.host === undefined
        ? { v: 1, kind: 'blocked' }
        : { v: 1, kind: 'blocked', host: message.host };
    }
    case 'error': {
      if (!ERROR_CODES.includes(message.code as BridgeErrorCode)) return null;
      if (message.detail !== undefined && typeof message.detail !== 'string') return null;
      if (message.where !== undefined && typeof message.where !== 'string') return null;
      return {
        v: 1,
        kind: 'error',
        code: message.code as BridgeErrorCode,
        ...(message.detail === undefined ? {} : { detail: message.detail }),
        ...(message.where === undefined ? {} : { where: message.where }),
      };
    }
    default:
      return null;
  }
}

/**
 * Decode one page → RN bridge message. Accepts a raw JSON string (from the
 * WebView) or an already-parsed object (golden fixtures / tests).
 */
export function decodeBridgeEvent(raw: unknown): Result<BridgeEvent, AppError> {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    if (utf8ByteLength(raw) > MAX_BRIDGE_MESSAGE_BYTES) {
      return err(unknownError('bridge message exceeds 8 MiB', 'bridge-too-large'));
    }
    try {
      value = JSON.parse(raw);
    } catch (cause) {
      return err(
        AppError.parse('bridge message is not valid JSON', { code: 'bridge-unknown', cause }),
      );
    }
  }
  if (!isRecord(value)) return err(unknownError('bridge message must be an object'));
  if (!isSupportedProtocolVersion(value.v))
    return err(unknownError('unsupported bridge protocol version'));
  const event = decodeEventRecord(value);
  if (!event) return err(unknownError('invalid bridge event'));
  return ok(event);
}

function decodeCommandRecord(message: Record<string, unknown>): BridgeCommand | null {
  if (!isSupportedProtocolVersion(message.v)) return null;
  const cmd = message.cmd;
  switch (cmd) {
    case 'play':
    case 'pause':
    case 'toggle':
    case 'qualities':
    case 'audioTracks':
      return { v: 1, cmd };
    case 'seek': {
      if (!isFiniteNumber(message.toSec) || message.toSec < 0) return null;
      return { v: 1, cmd: 'seek', toSec: message.toSec };
    }
    case 'pauseAt': {
      if (!isFiniteNumber(message.endSec)) return null;
      return { v: 1, cmd: 'pauseAt', endSec: message.endSec };
    }
    case 'rate': {
      if (!isFiniteNumber(message.rate) || message.rate <= 0) return null;
      return { v: 1, cmd: 'rate', rate: message.rate };
    }
    case 'quality':
    case 'qualitySettings': {
      if (!isQualityPref(message.pref)) return null;
      return { v: 1, cmd, pref: message.pref };
    }
    case 'audioTrack': {
      if (typeof message.id !== 'string' || !message.id) return null;
      return { v: 1, cmd: 'audioTrack', id: message.id };
    }
    case 'captions': {
      if (typeof message.lang !== 'string' || typeof message.videoId !== 'string') return null;
      if (!Array.isArray(message.tracks)) return null;
      const tracks: RawTrack[] = [];
      for (const item of message.tracks) {
        const track = decodeRawTrack(item);
        if (!track) return null;
        tracks.push(track);
      }
      return { v: 1, cmd: 'captions', lang: message.lang, tracks, videoId: message.videoId };
    }
    case 'mute':
    case 'gestures': {
      const key = cmd === 'mute' ? 'muted' : 'enabled';
      if (typeof message[key] !== 'boolean') return null;
      return cmd === 'mute'
        ? { v: 1, cmd: 'mute', muted: message.muted as boolean }
        : { v: 1, cmd: 'gestures', enabled: message.enabled as boolean };
    }
    default:
      return null;
  }
}

export function decodeCommand(raw: unknown): Result<BridgeCommand, AppError> {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch (cause) {
      return err(
        AppError.parse('bridge command is not valid JSON', { code: 'command-encode', cause }),
      );
    }
  }
  if (!isRecord(value)) return err(unknownError('bridge command must be an object'));
  const command = decodeCommandRecord(value);
  if (!command) return err(unknownError('invalid bridge command'));
  return ok(command);
}

function commandCall(command: BridgeCommand): string {
  switch (command.cmd) {
    case 'play':
      return 'play()';
    case 'pause':
      return 'pause()';
    case 'toggle':
      return 'toggle()';
    case 'seek':
      return `seek(${JSON.stringify(command.toSec)})`;
    case 'pauseAt':
      return `pauseAt(${JSON.stringify(command.endSec)})`;
    case 'rate':
      return `rate(${JSON.stringify(command.rate)})`;
    case 'quality':
      return `quality(${JSON.stringify(command.pref)})`;
    case 'qualitySettings':
      return `qualitySettings(${JSON.stringify(command.pref)})`;
    case 'qualities':
      return 'qualities()';
    case 'audioTracks':
      return 'audioTracks()';
    case 'audioTrack':
      return `audioTrack(${JSON.stringify(command.id)})`;
    case 'captions':
      return `captions(${JSON.stringify(command.lang)}, ${JSON.stringify(
        command.tracks,
      )}, ${JSON.stringify(command.videoId)})`;
    case 'mute':
      return `mute(${JSON.stringify(command.muted)})`;
    case 'gestures':
      return `gestures(${JSON.stringify(command.enabled)})`;
  }
}

/**
 * Encode one RN → page command as a minimal IIFE injection. All arguments go
 * through JSON.stringify; invalid commands throw an AppError so the caller can
 * log and drop them instead of injecting broken JavaScript.
 */
export function encodeCommand(command: BridgeCommand): string {
  const decoded = decodeCommand(command);
  if (!decoded.ok) {
    throw AppError.parse('invalid bridge command', { code: 'command-encode' });
  }
  return `window.__kiss && window.__kiss.${commandCall(decoded.value)}; true;`;
}

/** Serialize an event for golden fixtures and bridge tests. */
export function encodeEvent(event: BridgeEvent): string {
  const decoded = decodeBridgeEvent(event);
  if (!decoded.ok) {
    throw AppError.parse('invalid bridge event', { code: 'bridge-unknown' });
  }
  return JSON.stringify(decoded.value);
}
