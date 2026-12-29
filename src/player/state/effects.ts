import type { KeyValueStore, Clock, Logger } from '../../core/foundation';
import { SENTENCE_FAVORITE_LIMIT } from '../../core/learning';
import { watchRecoveryUrlFor, watchUrlFor } from '../bridge/navigation';
import type { CaptionCoordinator } from './captions';
import type { BufferStore, PlaybackClockStore } from './clock';
import type { ProgressPersister } from './history';
import type { BridgeSender, PlayerPlatform } from './platform';
import { saveQualityPref } from './quality';
import type { PlayerSettingsStore } from './settings';
import type { Effect, PlayerEvent, PlayerState, TimerId } from './types';

export type EffectHost = {
  getState(): PlayerState;
  dispatch(event: PlayerEvent): void;
  getBridge(): BridgeSender | null;
  getCaptions(): CaptionCoordinator;
  getPersister(): ProgressPersister;
  getClockStore(): PlaybackClockStore;
  getBufferStore(): BufferStore;
  getSettingsStore(): PlayerSettingsStore;
  getPlatform(): PlayerPlatform;
  getClock(): Clock;
  getLogger(): Logger;
  getKv(): KeyValueStore;
  armTimer(id: TimerId, ms: number): void;
  clearTimer(id: TimerId): void;
  setReloadUri(uri: string): void;
  notifyReload(uri: string): void;
  clearPreview(): void;
  cancelDrag(): void;
  leave(): void;
  maybeSeekStart(): void;
  /** Update the controller-side session cache for a cue favorite toggle. */
  noteCueFavorite(cueStart: number, active: boolean): void;
};

export function executeEffect(effect: Effect, host: EffectHost): void {
  const logger = host.getLogger();
  const platform = host.getPlatform();
  const captions = host.getCaptions();
  const bridge = host.getBridge();
  const state = host.getState();
  switch (effect.type) {
    case 'send':
      bridge?.send(effect.command);
      return;
    case 'armTimer':
      host.armTimer(effect.id, effect.ms);
      return;
    case 'clearTimer':
      host.clearTimer(effect.id);
      return;
    case 'recordHistory':
      host.getPersister().record({
        patch: effect.patch,
        force: effect.force,
        playing: effect.playing,
        ended: effect.ended,
      });
      return;
    case 'flushHistory':
      host.getPersister().flush();
      return;
    case 'startTranslation':
      captions.startTranslation();
      return;
    case 'stopTranslation':
      void captions.stopTranslation();
      return;
    case 'setAnchor':
      captions.setAnchor(effect.timeSec);
      return;
    case 'setPlaybackState':
      captions.setPlaybackState({
        playing: effect.playing,
        foreground: effect.foreground,
        ad: effect.ad,
        seeking: effect.seeking,
      });
      return;
    case 'orientationLock':
      void platform
        .lockOrientation(effect.orientation)
        .then((ok) => {
          host.dispatch({ type: 'orientationLockSettled', ok, orientation: effect.orientation });
        })
        .catch((error: unknown) => {
          logger.warn('orientation lock failed', { orientation: effect.orientation }, error);
          host.dispatch({
            type: 'orientationLockSettled',
            ok: false,
            orientation: effect.orientation,
          });
        });
      return;
    case 'systemBars':
      void platform.setSystemBarsHidden(effect.hidden).catch((error: unknown) => {
        logger.warn('system bars update failed', { hidden: effect.hidden }, error);
      });
      return;
    case 'keepAwake':
      void platform.setKeepAwake(effect.enabled).catch((error: unknown) => {
        logger.warn('keep awake update failed', { enabled: effect.enabled }, error);
      });
      return;
    case 'log':
      logger.log(effect.level, effect.message, effect.data);
      return;
    case 'probeNetwork':
      void platform
        .probeNetwork()
        .then((kind) => {
          host.dispatch({ type: 'networkProbe', kind });
        })
        .catch((error: unknown) => {
          logger.warn('network probe failed', undefined, error);
          host.dispatch({ type: 'networkProbe', kind: 'unavailable' });
        });
      return;
    case 'reloadAt': {
      const uri = watchRecoveryUrlFor(state.videoId, effect.targetSec, state.reloadNonce);
      host.setReloadUri(uri);
      host.notifyReload(uri);
      return;
    }
    case 'reload': {
      const uri = watchUrlFor(state.videoId);
      host.setReloadUri(uri);
      host.notifyReload(uri);
      return;
    }
    case 'requestAudioTracks':
      host.armTimer('audioTracks', effect.delayMs);
      return;
    case 'armSeekIfNeeded':
      host.maybeSeekStart();
      return;
    case 'armPrecisionPause':
      bridge?.send({ v: 1, cmd: 'pauseAt', endSec: effect.endSec });
      return;
    case 'cancelPrecisionPause':
      bridge?.send({ v: 1, cmd: 'pauseAt', endSec: -1 });
      return;
    case 'notify':
      host.dispatch({ type: 'notice', tone: effect.tone, key: effect.key, vars: effect.vars });
      return;
    case 'loadCaptions':
      void captions.load(effect.force);
      return;
    case 'clearPreview':
      host.clearPreview();
      return;
    case 'cancelDrag':
      host.cancelDrag();
      return;
    case 'resetBuffer':
      host.getBufferStore().reset();
      return;
    case 'recalibrate':
      host.getClockStore().set(effect.timeSec);
      host.getBufferStore().reset();
      return;
    case 'clearSleep':
    case 'hideControls':
      return;
    case 'saveQualityPref':
      void saveQualityPref(host.getKv(), effect.pref).catch((error: unknown) => {
        logger.warn('quality pref save failed', { pref: effect.pref }, error);
      });
      return;
    case 'patchSettings':
      void host
        .getSettingsStore()
        .patch(effect.patch)
        .then((result) => {
          if (!result.ok) logger.warn('settings patch failed', undefined, result.error);
        });
      return;
    case 'share':
      void platform
        .shareVideo({ videoId: state.videoId, title: state.title })
        .then((ok) => {
          if (!ok) host.dispatch({ type: 'notice', tone: 'error', key: 'notices.shareFailed' });
        })
        .catch((error: unknown) => {
          logger.warn('share failed', undefined, error);
          host.dispatch({ type: 'notice', tone: 'error', key: 'notices.shareFailed' });
        });
      return;
    case 'openExternal':
      void platform.openExternal(effect.url).catch((error: unknown) => {
        logger.warn('open external failed', { url: effect.url }, error);
      });
      return;
    case 'openExternalSettings':
      void platform.openExternalSettings(effect.target).catch((error: unknown) => {
        logger.warn('open external settings failed', { target: effect.target }, error);
      });
      return;
    case 'exportPdf':
      void platform
        .exportPdf({
          videoId: state.videoId,
          title: state.title,
          author: state.author,
          store: captions.getStore(),
          bilingual: state.settings.subtitle.mode !== 'original',
        })
        .then((ok) => {
          host.dispatch({
            type: 'notice',
            tone: ok ? 'success' : 'error',
            key: ok ? 'more.exportPdfSuccess' : 'more.exportPdfFailedShort',
          });
        })
        .catch((error: unknown) => {
          logger.warn('pdf export failed', undefined, error);
          host.dispatch({ type: 'notice', tone: 'error', key: 'more.exportPdfFailedShort' });
        });
      return;
    case 'toggleFavorite':
      void platform
        .toggleFavorite(state.videoId)
        .then((favorite) => {
          host.dispatch({ type: 'favoriteChanged', favorite });
          host.dispatch({
            type: 'notice',
            tone: 'success',
            key: favorite ? 'notices.favorited' : 'notices.unfavorited',
          });
        })
        .catch((error: unknown) => {
          logger.warn('favorite toggle failed', undefined, error);
        });
      return;
    case 'toggleCueFavorite': {
      const cue = captions.cueAt(effect.cueIndex);
      if (effect.cueIndex < 0 || !cue) return;
      void platform
        .toggleCueFavorite({
          videoId: state.videoId,
          title: state.title,
          author: state.author,
          cue,
        })
        .then((result) => {
          if (result === 'limit') {
            host.dispatch({
              type: 'notice',
              tone: 'error',
              key: 'notices.cueFavoriteLimit',
              vars: { limit: SENTENCE_FAVORITE_LIMIT },
            });
            return;
          }
          const active = result === 'added';
          host.noteCueFavorite(cue.start, active);
          host.dispatch({ type: 'cueFavoriteChanged', active });
          host.dispatch({
            type: 'notice',
            tone: 'success',
            key: active ? 'notices.cueFavorited' : 'notices.cueUnfavorited',
          });
        })
        .catch((error: unknown) => {
          logger.warn('cue favorite toggle failed', { index: effect.cueIndex }, error);
        });
      return;
    }
    case 'leave':
      host.leave();
      return;
    case 'clearNotice':
      host.dispatch({ type: 'noticeDismissed', id: effect.id });
      return;
  }
}
