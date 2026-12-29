import { AppError, ok, systemClock, type Result } from '../../foundation';
import { toTranslationError } from '../errors';
import {
  assertSystemLanguageSupported,
  resolveSystemSource,
  UnsupportedSystemLanguageError,
} from '../systemLanguage';
import type { TranslateOptions, TranslationEngine } from '../types';
import { resolveEngineTimeout, withTimeout, type EngineDeps } from './shared';

export type { SystemTranslateBridge } from './shared';

export async function isSystemTranslationAvailable(
  deps: Pick<EngineDeps, 'systemBridge' | 'logger'>,
): Promise<boolean> {
  const bridge = deps.systemBridge;
  if (!bridge) return false;
  try {
    return await bridge.isAvailable();
  } catch (error) {
    deps.logger?.warn('system translation availability check failed', undefined, error);
    return false;
  }
}

function languageError(error: UnsupportedSystemLanguageError): AppError {
  return AppError.unknown(error.message, {
    code: error.code,
    details: { languageTag: error.languageTag, field: error.field },
  });
}

export function createSystemEngine(deps: EngineDeps): TranslationEngine {
  const clock = deps.clock ?? systemClock;

  return {
    id: 'system',
    async translate(texts: string[], opts: TranslateOptions) {
      if (!texts.length) return ok([]);
      const bridge = deps.systemBridge;
      if (!bridge) {
        return {
          ok: false,
          error: AppError.unknown('System translation bridge is not available', {
            code: 'SYSTEM_UNAVAILABLE',
          }),
        };
      }
      const settings = deps.getSettings();
      const from = opts.from ?? settings.sourceLang;
      const to = opts.to ?? settings.targetLang;
      const timeoutMs = resolveEngineTimeout(settings, opts);
      if (opts.signal?.aborted) {
        return {
          ok: false,
          error: AppError.cancelled('System translation cancelled', {
            code: 'ABORTED',
          }),
        };
      }
      // Bridge present but the on-device pack is unavailable (language pack not
      // prepared / native module not ready) is a distinct state from "no bridge
      // at all"; callers can surface a non-retryable "not ready" message.
      if (!(await isSystemTranslationAvailable(deps))) {
        return {
          ok: false,
          error: AppError.unknown('System translation language pack is not ready', {
            code: 'SYSTEM_NOT_READY',
          }),
        };
      }
      let source: string;
      let target: string;
      try {
        source = assertSystemLanguageSupported(
          resolveSystemSource(from, settings.learningLang),
          'source',
        );
        target = assertSystemLanguageSupported(to, 'target');
      } catch (error) {
        if (error instanceof UnsupportedSystemLanguageError) {
          return { ok: false, error: languageError(error) };
        }
        return { ok: false, error: toTranslationError(error) };
      }
      try {
        await withTimeout(
          bridge.prepare(source, target),
          timeoutMs,
          clock,
          'System translation model preparation timed out',
        );
        const translated = await withTimeout(
          bridge.translate(texts, source, target, timeoutMs),
          timeoutMs,
          clock,
          'System translation timed out',
        );
        return ok(translated.map((value) => String(value)));
      } catch (error) {
        return { ok: false, error: toTranslationError(error, 'network') };
      }
    },
  };
}

export async function prepareSystemLanguagePack(
  deps: Pick<EngineDeps, 'systemBridge' | 'getSettings' | 'clock' | 'logger'>,
  from: string,
  to: string,
): Promise<Result<void>> {
  const bridge = deps.systemBridge;
  if (!bridge) {
    return {
      ok: false,
      error: AppError.unknown('System translation bridge is not available', {
        code: 'SYSTEM_UNAVAILABLE',
      }),
    };
  }
  const settings = deps.getSettings();
  try {
    const source = assertSystemLanguageSupported(
      resolveSystemSource(from, settings.learningLang),
      'source',
    );
    const target = assertSystemLanguageSupported(to, 'target');
    await bridge.prepare(source, target);
    return ok(undefined);
  } catch (error) {
    if (error instanceof UnsupportedSystemLanguageError) {
      return { ok: false, error: languageError(error) };
    }
    return { ok: false, error: toTranslationError(error) };
  }
}
