/**
 * Speech voice contract — single pure-data source for the TTS rate/pitch Stepper
 * range/step shown in the voice settings UI.
 *
 * This module stays free of React Native / Expo imports and KV access. The
 * normalize layer keeps its own 0.5–2 clamp for persisted values; these specs
 * describe the UI stepping range only and do not change defaults, storage keys
 * or normalization.
 */

/** Numeric speech setting: accepted UI range, step and integer flag. */
export type SpeechRangeSpec = {
  min: number;
  max: number;
  step: number;
  integer: boolean;
};

/** TTS speech rate (× playback speed) Stepper range. */
export const SPEECH_RATE_RANGE = {
  min: 0.5,
  max: 1.5,
  step: 0.05,
  integer: false,
} as const satisfies SpeechRangeSpec;

/** TTS speech pitch Stepper range. */
export const SPEECH_PITCH_RANGE = {
  min: 0.8,
  max: 1.3,
  step: 0.05,
  integer: false,
} as const satisfies SpeechRangeSpec;
