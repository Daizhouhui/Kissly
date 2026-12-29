import type { BridgeErrorCode } from '../bridge/types';
import type { LoadErrorKind } from './types';

export type MediaErrorClassification = {
  kind: LoadErrorKind;
  retryable: boolean;
  code: number;
};

/**
 * YouTube HTML5 player / HTMLMediaElement error codes. Permanent restrictions
 * are marked non-retryable so the stage does not offer a doomed reload; the raw
 * code is always preserved in state and logs for diagnostics.
 */
const MEDIA_ERRORS: Record<number, { kind: LoadErrorKind; retryable: boolean }> = {
  2: { kind: 'restricted', retryable: false },
  5: { kind: 'playback-error', retryable: true },
  100: { kind: 'unavailable', retryable: false },
  101: { kind: 'restricted', retryable: false },
  150: { kind: 'restricted', retryable: false },
  152: { kind: 'playback-error', retryable: true },
  153: { kind: 'restricted', retryable: false },
};

export function classifyMediaErrorCode(
  code: number | undefined | null,
): MediaErrorClassification | null {
  if (typeof code !== 'number' || !Number.isFinite(code) || code <= 0) return null;
  const known = MEDIA_ERRORS[code];
  if (known) return { ...known, code };
  return { kind: 'playback-error', retryable: true, code };
}

export type BridgeErrorPolicy = 'fatal' | 'repeated' | 'transient';

/**
 * Fatal codes mean the injected script itself is broken; repeated control
 * command rejections indicate a half-dead player. Other codes (quality, audio,
 * caption helpers, DOM guards) are common during normal playback and stay as
 * diagnostics only so they never raise false error overlays.
 */
export function classifyBridgeError(code: BridgeErrorCode): BridgeErrorPolicy {
  if (code === 'script-throw' || code === 'source-rejected') return 'fatal';
  if (code === 'command-rejected') return 'repeated';
  return 'transient';
}

export function errorMessageKeys(kind: LoadErrorKind): {
  title:
    | 'video.offlineTitle'
    | 'video.blockedTitle'
    | 'video.slowTitle'
    | 'video.unavailableTitle'
    | 'video.errorTitle'
    | 'video.restrictedTitle'
    | 'video.playbackErrorTitle'
    | 'video.crashedTitle'
    | 'video.bridgeErrorTitle';
  message:
    | 'video.offlineMessage'
    | 'video.blockedMessage'
    | 'video.slowMessage'
    | 'video.unavailable'
    | 'video.errorHint'
    | 'video.restrictedMessage'
    | 'video.playbackErrorMessage'
    | 'video.crashedMessage'
    | 'video.bridgeErrorMessage';
} {
  switch (kind) {
    case 'offline':
      return { title: 'video.offlineTitle', message: 'video.offlineMessage' };
    case 'blocked':
      return { title: 'video.blockedTitle', message: 'video.blockedMessage' };
    case 'slow':
      return { title: 'video.slowTitle', message: 'video.slowMessage' };
    case 'unavailable':
      return { title: 'video.unavailableTitle', message: 'video.unavailable' };
    case 'restricted':
      return { title: 'video.restrictedTitle', message: 'video.restrictedMessage' };
    case 'playback-error':
      return { title: 'video.playbackErrorTitle', message: 'video.playbackErrorMessage' };
    case 'crashed':
      return { title: 'video.crashedTitle', message: 'video.crashedMessage' };
    case 'bridge-error':
      return { title: 'video.bridgeErrorTitle', message: 'video.bridgeErrorMessage' };
    case 'probe':
      return { title: 'video.errorTitle', message: 'video.errorHint' };
  }
}
