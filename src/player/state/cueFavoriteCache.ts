/**
 * Session-scoped favorite state per cue, keyed by cue start time. Kept beside
 * the controller so a favorite toggle does not re-read the platform snapshot on
 * the next active-cue refresh; cleared when the controller disposes.
 */
export type CueFavoriteCache = {
  get(start: number): boolean | undefined;
  set(start: number, active: boolean): void;
  clear(): void;
};

export function createCueFavoriteCache(): CueFavoriteCache {
  const values = new Map<number, boolean>();
  return {
    get: (start) => values.get(start),
    set: (start, active) => values.set(start, active),
    clear: () => values.clear(),
  };
}
