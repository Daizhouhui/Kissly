import { BRIDGE_PROTOCOL_VERSION, type BridgeInit } from '../types';
import { audioSegment } from './audio';
import { captionsSegment } from './captions';
import { commandsSegment } from './commands';
import { domSegment } from './dom';
import { gesturesSegment } from './gestures';
import { guardSegment } from './guard';
import { loopSegment } from './loop';
import { playerSegment } from './player';
import { qualitySegment } from './quality';
import { seekSegment } from './seek';

export const BRIDGE_SCRIPT_SEGMENTS = [
  'guard',
  'dom',
  'player',
  'seek',
  'gestures',
  'captions',
  'quality',
  'audio',
  'commands',
  'loop',
] as const;

export type BridgeScriptSegmentName = (typeof BRIDGE_SCRIPT_SEGMENTS)[number];

const ORIGIN_GUARD =
  "if(location.protocol!=='https:'||!/(^|\\.)youtube\\.com$/.test(location.hostname)){return;}";

function normalizeInit(init: BridgeInit): BridgeInit {
  const startAt = Number(init.startAt);
  return {
    v: BRIDGE_PROTOCOL_VERSION,
    startAt: Number.isFinite(startAt) ? Math.max(0, startAt) : 0,
    startPaused: init.startPaused === true,
    startPreset: init.startPreset === true,
    qualityPref: init.qualityPref ?? 'auto',
    gesturesEnabled: init.gesturesEnabled === true,
    watchCss: typeof init.watchCss === 'string' ? init.watchCss : '',
    hostAllowlist: Array.isArray(init.hostAllowlist) ? [...init.hostAllowlist] : [],
  };
}

export function buildBridgeSegment(name: BridgeScriptSegmentName, init: BridgeInit): string {
  const normalized = normalizeInit(init);
  switch (name) {
    case 'guard':
      return guardSegment(normalized);
    case 'dom':
      return domSegment();
    case 'player':
      return playerSegment();
    case 'seek':
      return seekSegment();
    case 'gestures':
      return gesturesSegment();
    case 'captions':
      return captionsSegment();
    case 'quality':
      return qualitySegment();
    case 'audio':
      return audioSegment();
    case 'commands':
      return commandsSegment();
    case 'loop':
      return loopSegment();
  }
}

/**
 * Build the injected watch-page bridge script.
 *
 * The script validates its own origin before touching anything, tears down a
 * previous injection, then installs the protocol, player controls, caption
 * capture, quality/audio handling and the `window.__kiss` command surface.
 */
export function buildBridgeScript(init: BridgeInit): string {
  const normalized = normalizeInit(init);
  const body = BRIDGE_SCRIPT_SEGMENTS.map((name) => buildBridgeSegment(name, normalized)).join(
    '\n',
  );
  return `(function(){try{${ORIGIN_GUARD}${body}}catch(error){try{if(location.protocol==='https:'&&/(^|\\.)youtube\\.com$/.test(location.hostname)){window.ReactNativeWebView.postMessage(JSON.stringify({v:1,kind:'problem',reason:'bridge',text:String(error)}));}}catch(e){return;}}})();\ntrue;`;
}
