import { selectActiveSheet } from './selectors';
import type { PlayerState } from './types';

export type PlayerBackAction =
  | { kind: 'closeWordLookup' }
  | { kind: 'closeSheet'; sheet: 'main' | 'rate' | 'quality' | 'modeMenu' }
  | { kind: 'openMorePanel'; panel: 'main' }
  | { kind: 'toggleFullscreen' }
  | { kind: 'leave' };

export function decidePlayerBack(state: PlayerState, wordLookupOpen: boolean): PlayerBackAction {
  if (wordLookupOpen) return { kind: 'closeWordLookup' };
  if (state.sheets.more !== null && state.sheets.more !== 'main') {
    return { kind: 'openMorePanel', panel: 'main' };
  }
  const activeSheet = selectActiveSheet(state);
  if (activeSheet === 'main') return { kind: 'closeSheet', sheet: 'main' };
  if (activeSheet) return { kind: 'closeSheet', sheet: activeSheet };
  if (state.fullscreen !== 'portrait') return { kind: 'toggleFullscreen' };
  return { kind: 'leave' };
}
