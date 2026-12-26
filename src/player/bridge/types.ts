export const BRIDGE_PROTOCOL_VERSION = 1 as const;

export const MAX_BRIDGE_MESSAGE_BYTES = 8 * 1024 * 1024;

export type QualityPref =
  | 'auto'
  | 'highres'
  | 'hd2880'
  | 'hd2160'
  | 'hd1440'
  | 'hd1080'
  | 'hd720'
  | 'large'
  | 'medium'
  | 'small'
  | 'tiny';

export type BridgeCueToken = {
  text: string;
  start: number;
  end: number;
};

export type BridgeCue = {
  start: number;
  end: number;
  text: string;
  tokens?: BridgeCueToken[];
  timingPrecision?: 'word' | 'cue';
};

export type RawTrack = {
  baseUrl: string;
  languageCode?: string;
  name?: string;
};

export type BridgeErrorCode =
  | 'source-rejected'
  | 'script-throw'
  | 'command-encode'
  | 'command-rejected'
  | 'seek-watch-failed'
  | 'quality-apply-failed'
  | 'caption-fetch-failed'
  | 'audio-track-failed'
  | 'unknown';

export type BridgeProblemReason = 'unavailable-text' | 'video-error' | 'missing-video' | 'bridge';

export type BridgeAudioTrack = {
  id: string;
  name: string;
  lang?: string;
};

export type BridgeEvent =
  | { v: 1; kind: 'ready'; videoId?: string }
  | {
      v: 1;
      kind: 'tick';
      timeSec: number;
      durationSec: number;
      bufferedStart: number;
      bufferedEnd: number;
      playing: boolean;
      ended: boolean;
      ready: boolean;
      buffering: boolean;
      rate: number;
      adPlaying: boolean;
      quality: string;
      qualityPref: QualityPref;
      qualitySwitching: boolean;
    }
  | { v: 1; kind: 'qualities'; available: string[] }
  | { v: 1; kind: 'audio-tracks'; tracks: BridgeAudioTrack[]; currentId?: string }
  | { v: 1; kind: 'audio-track-result'; ok: boolean; id: string; name?: string; reason?: string }
  | { v: 1; kind: 'seek-stalled'; targetSec: number; paused: boolean }
  | { v: 1; kind: 'cue-ended'; timeSec: number; cueEndSec: number }
  | { v: 1; kind: 'gesture-seek'; side: 'left' | 'right'; targetSec: number }
  | {
      v: 1;
      kind: 'caption-payload';
      videoId: string;
      source: string;
      url?: string;
      cues?: BridgeCue[];
      text?: string;
      lang?: string;
    }
  | { v: 1; kind: 'caption-error'; videoId?: string; reason: string }
  | {
      v: 1;
      kind: 'problem';
      reason: BridgeProblemReason;
      state?: number;
      code?: number;
      text?: string;
    }
  | { v: 1; kind: 'blocked'; host?: string }
  | { v: 1; kind: 'error'; code: BridgeErrorCode; detail?: string; where?: string };

export type BridgeCommand =
  | { v: 1; cmd: 'play' }
  | { v: 1; cmd: 'pause' }
  | { v: 1; cmd: 'toggle' }
  | { v: 1; cmd: 'seek'; toSec: number }
  | { v: 1; cmd: 'pauseAt'; endSec: number }
  | { v: 1; cmd: 'rate'; rate: number }
  | { v: 1; cmd: 'quality'; pref: QualityPref }
  | { v: 1; cmd: 'qualitySettings'; pref: QualityPref }
  | { v: 1; cmd: 'qualities' }
  | { v: 1; cmd: 'audioTracks' }
  | { v: 1; cmd: 'audioTrack'; id: string }
  | { v: 1; cmd: 'captions'; lang: string; tracks: RawTrack[]; videoId: string }
  | { v: 1; cmd: 'mute'; muted: boolean }
  | { v: 1; cmd: 'gestures'; enabled: boolean };

export type BridgeInit = {
  v: typeof BRIDGE_PROTOCOL_VERSION;
  startAt: number;
  startPaused: boolean;
  startPreset: boolean;
  qualityPref: QualityPref;
  gesturesEnabled: boolean;
  watchCss: string;
  hostAllowlist: readonly string[];
};

export type BridgeCommandName = BridgeCommand['cmd'];

export type BridgeEventKind = BridgeEvent['kind'];
