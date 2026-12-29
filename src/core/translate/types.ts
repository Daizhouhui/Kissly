import type { AppError, Result } from '../foundation';
import type { ProviderId, Settings } from '../settings';

/**
 * Subtitle cue shape consumed by the translation module.
 *
 * `refactor/youtube-data` does not include the foundation layer yet, so the
 * translation branch cannot import `RawCue` from `src/core/youtube`. The shape
 * below is the exact contract from the T2 alignment note:
 * `{ start, end, text }` plus optional word-level timing extensions.
 */
export type RawCue = {
  start: number;
  end: number;
  text: string;
  tokens?: readonly unknown[];
  timingPrecision?: 'word' | 'cue';
};

export type Cue = RawCue & { translation?: string };

export type TranslationSettings = Pick<
  Settings,
  | 'provider'
  | 'sourceLang'
  | 'targetLang'
  | 'learningLang'
  | 'autoFallbackDeepSeek'
  | 'autoFreeOrder'
  | 'autoPaidOrder'
  | 'deepseekModel'
  | 'deepseekThinking'
  | 'siliconflowModel'
  | 'openrouterModel'
  | 'openaiProfiles'
  | 'openaiProfileId'
  | 'requestTimeoutMs'
  | 'paidFallbackConfirmed'
>;

export type TranslateOptions = {
  from?: string;
  to?: string;
  contextTitle?: string;
  /** Lets a caller (for example a screen that was left) stop between batches. */
  shouldStop?: () => boolean;
  /** Bypass saved batches for an explicit "translate again" action. */
  ignoreCache?: boolean;
  /** Initial playback position, in seconds. */
  anchorTime?: number;
  /** Read the current playback position for dynamic re-prioritization. */
  getAnchorTime?: () => number;
  /** Called before the first paid fallback attempt after a free engine fails. */
  confirmPaidFallback?: (provider: ProviderId) => Promise<boolean>;
  /** Overrides the request timeout resolved from settings. */
  timeoutMs?: number;
  /**
   * Optional abort signal for the in-flight request chain. Additive only:
   * engines forward it to the HTTP layer; an aborted request settles as a
   * cancelled result instead of backfilling a stopped/ switched session.
   */
  signal?: AbortSignal;
};

export type TranslatedBatch = {
  texts: string[];
  provider: ProviderId;
};

/** §6.1 contract: every engine returns a Result and never throws for provider failures. */
export interface TranslationEngine {
  id: ProviderId;
  translate(texts: string[], opts: TranslateOptions): Promise<Result<string[]>>;
}

export type ConcreteProviderId = Exclude<ProviderId, 'auto'>;

export type AiProviderId = 'deepseek' | 'siliconflow' | 'openrouter' | 'openai';

export type EngineError = AppError;
