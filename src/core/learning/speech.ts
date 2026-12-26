import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type AppError, type Result } from '../foundation/result';
import type { Settings } from '../settings';

/** Text-to-speech options and controller (platform synthesizer injected). */

export type SpeechOptions = {
  language: string;
  rate: number;
  pitch: number;
};

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolve system speech parameters so vocabulary, player word taps and voice
 * preview all follow the accent / rate / pitch settings (same ranges as
 * settings normalization).
 */
export function resolveSpeechOptions(
  settings: Pick<Settings, 'speechAccent' | 'speechRate' | 'speechPitch'>,
): SpeechOptions {
  return {
    language: settings.speechAccent === 'en-GB' ? 'en-GB' : 'en-US',
    rate: clampNumber(settings.speechRate, 0.5, 2, 0.9),
    pitch: clampNumber(settings.speechPitch, 0.5, 2, 1),
  };
}

/** Trim and collapse whitespace; empty text is not worth speaking. */
export function normalizeSpeechText(text: string): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SpeechSynthesizer {
  speak(text: string, options: SpeechOptions): Promise<void>;
  stop(): Promise<void>;
}

export type SpeechState =
  { status: 'idle' } | { status: 'speaking'; text: string } | { status: 'error'; error: AppError };

export type SpeechController = {
  getState(): SpeechState;
  speak(text: string, options: SpeechOptions): Promise<Result<void>>;
  stop(): Promise<Result<void>>;
};

export function createSpeechController(
  synthesizer: SpeechSynthesizer,
  logger?: Logger,
): SpeechController {
  let state: SpeechState = { status: 'idle' };
  let generation = 0;

  return {
    getState: () => state,
    async speak(text, options) {
      const normalized = normalizeSpeechText(text);
      if (!normalized) {
        state = { status: 'idle' };
        return ok(undefined);
      }
      const current = ++generation;
      state = { status: 'speaking', text: normalized };
      try {
        await synthesizer.speak(normalized, options);
        if (current === generation) state = { status: 'idle' };
        return ok(undefined);
      } catch (error) {
        const appError = toAppError(error, 'unknown');
        logger?.warn('speech failed', { language: options.language }, appError);
        if (current === generation) state = { status: 'error', error: appError };
        return err(appError);
      }
    },
    async stop() {
      generation += 1;
      try {
        await synthesizer.stop();
        state = { status: 'idle' };
        return ok(undefined);
      } catch (error) {
        const appError = toAppError(error, 'unknown');
        logger?.warn('speech stop failed', undefined, appError);
        state = { status: 'error', error: appError };
        return err(appError);
      }
    },
  };
}
