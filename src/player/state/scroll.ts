export type TranscriptLayoutState = {
  offsets: number[];
  lengths: number[];
  fallback: number;
  dirtyFrom: number;
  total: number;
};

export const DEFAULT_TRANSCRIPT_FALLBACK = 140;
const MIN_FALLBACK = 40;
const FALLBACK_EPSILON = 1;

export function createTranscriptLayout(
  initialFallback: number = DEFAULT_TRANSCRIPT_FALLBACK,
): TranscriptLayoutState {
  return {
    offsets: [0],
    lengths: [],
    fallback:
      Number.isFinite(initialFallback) && initialFallback > 0
        ? initialFallback
        : DEFAULT_TRANSCRIPT_FALLBACK,
    dirtyFrom: 0,
    total: 0,
  };
}

export function ensureTranscriptLayout(state: TranscriptLayoutState, total: number): void {
  const next = Math.max(0, Math.floor(total));
  if (state.total === next) return;
  if (next < state.total) {
    state.lengths.length = next;
    state.offsets.length = next + 1;
  } else {
    while (state.lengths.length < next) state.lengths.push(0);
    while (state.offsets.length < next + 1) state.offsets.push(0);
  }
  state.total = next;
  state.dirtyFrom = 0;
}

function rowLength(state: TranscriptLayoutState, index: number): number {
  const measured = state.lengths[index];
  return measured && measured > 0 ? measured : state.fallback;
}

function rebuildFrom(state: TranscriptLayoutState, from: number): void {
  const start = Math.max(0, Math.min(from, state.total));
  if (state.offsets.length < state.total + 1) state.offsets.length = state.total + 1;
  if (start === 0) state.offsets[0] = 0;
  for (let index = start; index < state.total; index += 1) {
    state.offsets[index + 1] = state.offsets[index] + rowLength(state, index);
  }
  state.dirtyFrom = state.total;
}

export function setTranscriptRowHeight(
  state: TranscriptLayoutState,
  index: number,
  height: number,
): boolean {
  if (!Number.isFinite(height) || height <= 0) return false;
  if (index < 0 || index >= state.total) return false;
  const rounded = Math.round(height * 100) / 100;
  if (state.lengths[index] === rounded) return false;
  state.lengths[index] = rounded;
  if (state.dirtyFrom > index) state.dirtyFrom = index;
  return true;
}

export function updateTranscriptFallback(
  state: TranscriptLayoutState,
  sum: number,
  count: number,
): boolean {
  if (!Number.isFinite(sum) || !Number.isFinite(count) || count < 1) return false;
  const average = sum / count;
  if (!Number.isFinite(average) || average <= 0) return false;
  const next = Math.max(MIN_FALLBACK, Math.round(average));
  if (Math.abs(next - state.fallback) < FALLBACK_EPSILON) return false;
  state.fallback = next;
  state.dirtyFrom = 0;
  return true;
}

export type TranscriptItemLayout = {
  length: number;
  offset: number;
  index: number;
};

export function transcriptItemLayout(
  state: TranscriptLayoutState,
  index: number,
  total: number = state.total,
): TranscriptItemLayout {
  ensureTranscriptLayout(state, total);
  if (state.total === 0) return { length: state.fallback, offset: 0, index };
  const safeIndex = Math.max(0, Math.min(index, state.total - 1));
  if (state.dirtyFrom <= safeIndex) rebuildFrom(state, state.dirtyFrom);
  return {
    length: rowLength(state, safeIndex),
    offset: state.offsets[safeIndex] || 0,
    index,
  };
}

export function transcriptContentHeight(state: TranscriptLayoutState): number {
  ensureTranscriptLayout(state, state.total);
  if (state.total === 0) return 0;
  if (state.dirtyFrom < state.total) rebuildFrom(state, state.dirtyFrom);
  return state.offsets[state.total] || 0;
}

export function resetTranscriptLayout(state: TranscriptLayoutState): void {
  state.offsets = [0];
  state.lengths = [];
  state.dirtyFrom = 0;
  state.total = 0;
}

export function shouldPageJump(
  activeTop: number,
  activeBottom: number,
  viewportTop: number,
  viewportHeight: number,
  margin = 24,
): boolean {
  if (viewportHeight <= 0) return false;
  return activeBottom > viewportTop + viewportHeight - margin;
}

export function pageScrollTarget(activeTop: number, margin = 24): number {
  return Math.max(0, activeTop - margin);
}
