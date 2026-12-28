import { AppError, err, type Result } from '../../foundation/result';
import type { RawCue } from '../types';
import { parseJson3 } from './json3';
import { parseSrv3 } from './srv3';
import { parseVtt } from './vtt';

export type CaptionFormat = 'json3' | 'srv3' | 'vtt';

export function detectCaptionFormat(text: string): CaptionFormat | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) return 'json3';
  if (/<transcript|<timedtext/i.test(trimmed)) return 'srv3';
  if (/^WEBVTT/i.test(trimmed) || /-->/.test(trimmed)) return 'vtt';
  return null;
}

export function parseCaptionText(text: string, languageCode = 'auto'): Result<RawCue[], AppError> {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) {
    return err(AppError.parse('caption payload is empty', { code: 'empty_caption_text' }));
  }
  const format = detectCaptionFormat(trimmed);
  if (format === 'json3') {
    let payload: unknown;
    try {
      payload = JSON.parse(trimmed);
    } catch (cause) {
      return err(
        AppError.parse('caption json3 payload is not valid JSON', {
          code: 'invalid_json',
          cause,
        }),
      );
    }
    return parseJson3(payload, languageCode);
  }
  if (format === 'srv3') return parseSrv3(trimmed, languageCode);
  if (format === 'vtt') return parseVtt(trimmed, languageCode);
  return err(
    AppError.parse('unrecognised caption payload format', {
      code: 'unsupported_caption_format',
    }),
  );
}
