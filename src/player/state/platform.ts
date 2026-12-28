import type { Cue, SubtitleStoreHandle } from '../../core/captions';
import type { AppError, Result } from '../../core/foundation';
import type { HistoryPatch, WordLookupResult } from '../../core/learning';
import type { BridgeCommand } from '../bridge/types';
import type { LoadErrorKind } from './types';

export type BridgeSender = {
  send(command: BridgeCommand): void;
  reload(): void;
};

export type PdfExportInput = {
  videoId: string;
  title: string;
  author: string;
  store: SubtitleStoreHandle;
  bilingual: boolean;
};

export type ShareInput = {
  videoId: string;
  title: string;
};

export type ShareTextFileInput = {
  filename: string;
  content: string;
  mimeType: string;
  dialogTitle: string;
  uti: string;
};

export type CueFavoriteToggleResult = 'added' | 'removed' | 'limit';

export type VocabularyWordInput = {
  word: string;
  meaning: string;
  sentence: string;
  phoneticUs?: string;
  phoneticUk?: string;
  videoId: string;
  videoTitle?: string;
  now: number;
};

export type VocabularyToggleResult = 'added' | 'removed' | 'limit';

export type ExternalSettingsTarget = 'translation' | 'vocabulary' | 'channel' | 'youtubeAccount';

export type PlayerPlatform = {
  lockOrientation(orientation: 'portrait' | 'landscape'): Promise<boolean>;
  setSystemBarsHidden(hidden: boolean): Promise<void>;
  setKeepAwake(enabled: boolean): Promise<void>;
  probeNetwork(): Promise<LoadErrorKind>;
  shareVideo(input: ShareInput): Promise<boolean>;
  shareTextFile(input: ShareTextFileInput): Promise<boolean>;
  openExternal(url: string): Promise<void>;
  openExternalSettings(target: ExternalSettingsTarget): Promise<void>;
  exportPdf(input: PdfExportInput): Promise<boolean>;
  confirmPaidFallback(providerName: string): Promise<boolean>;
  loadResumeAt(videoId: string): Promise<number>;
  isFavorite(videoId: string): Promise<boolean>;
  toggleFavorite(videoId: string): Promise<boolean>;
  isCueFavorite(videoId: string, cueStart: number): Promise<boolean>;
  toggleCueFavorite(input: {
    videoId: string;
    title: string;
    author: string;
    cue: Cue;
  }): Promise<CueFavoriteToggleResult>;
  record(patch: HistoryPatch, now: number): Promise<void>;
  loadVocabularyWords(): Promise<string[]>;
  lookupWord(
    rawWord: string,
    sentence: string,
    targetLang: string,
  ): Promise<Result<WordLookupResult, AppError>>;
  toggleVocabularyWord(
    input: VocabularyWordInput,
  ): Promise<Result<VocabularyToggleResult, AppError>>;
};
