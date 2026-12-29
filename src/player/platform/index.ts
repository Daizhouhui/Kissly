import type { Logger } from '../../core/foundation';
import type { TranslationService } from '../../core/translate/translation';
import type { PlayerPlatform } from '../state/platform';
import type { PlayerSettingsStore } from '../state/settings';
import { createPlayerLearningStore } from './learning';
import { getPlayerRuntime, type PlayerRuntime } from './runtime';
import {
  confirmPaidFallback,
  exportPdf,
  lockOrientation,
  openExternal,
  openExternalSettings,
  probeNetwork,
  setKeepAwake,
  setSystemBarsHidden,
  shareVideo,
  shareTextFile,
} from './system';

export type PlayerPlatformContext = {
  videoId: string;
  title: string;
  author: string;
  runtime?: PlayerRuntime;
  settingsStore: PlayerSettingsStore;
  translation: TranslationService;
  logger?: Logger;
};

export function createPlayerPlatform(ctx: PlayerPlatformContext): PlayerPlatform {
  const runtime = ctx.runtime ?? getPlayerRuntime();
  const logger = ctx.logger ?? runtime.logger;
  const learning = createPlayerLearningStore({
    kv: runtime.kv,
    http: runtime.http,
    translateWord: (text, options) =>
      ctx.translation.translateOne(text, {
        to: options.to,
        contextTitle: options.contextTitle,
      }),
    logger,
  });
  return {
    lockOrientation: (orientation) => lockOrientation(orientation),
    setSystemBarsHidden: (hidden) => setSystemBarsHidden(hidden),
    setKeepAwake: (enabled) => setKeepAwake(enabled),
    probeNetwork: () => probeNetwork(),
    shareVideo: (input) => shareVideo(input),
    shareTextFile: (input) => shareTextFile(input),
    openExternal: (url) => openExternal(url, logger),
    openExternalSettings: (target) => openExternalSettings(target, ctx.author),
    exportPdf: (input) => exportPdf(input, logger),
    confirmPaidFallback: (providerName) => confirmPaidFallback(providerName),
    loadResumeAt: (videoId) => learning.loadResumeAt(videoId),
    isFavorite: (videoId) => learning.isFavorite(videoId),
    toggleFavorite: (videoId) =>
      learning.toggleFavorite({ videoId, title: ctx.title, author: ctx.author }),
    isCueFavorite: (videoId, cueStart) => learning.isCueFavorite(videoId, cueStart),
    toggleCueFavorite: (input) => learning.toggleCueFavorite(input),
    record: (patch, now) => learning.record(patch, now),
    loadVocabularyWords: () => learning.loadVocabularyWords(),
    lookupWord: (rawWord, sentence, targetLang) =>
      learning.lookupWord(rawWord, sentence, targetLang),
    toggleVocabularyWord: (input) => learning.toggleVocabularyWord(input),
  };
}
