import type { Settings } from './types';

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
 * 统一解析系统朗读参数，保证生词本、播放页念单词与发音试听三处都遵循
 * 「发音与朗读」里的口音 / 语速 / 音高设置（范围与 settingsNormalize 保持一致）。
 */
export function resolveSpeechOptions(
  settings: Pick<Settings, 'speechAccent' | 'speechRate' | 'speechPitch'>
): SpeechOptions {
  return {
    language: settings.speechAccent === 'en-GB' ? 'en-GB' : 'en-US',
    rate: clampNumber(settings.speechRate, 0.5, 2, 0.9),
    pitch: clampNumber(settings.speechPitch, 0.5, 2, 1),
  };
}