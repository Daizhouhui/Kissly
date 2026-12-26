export type VocabularyStore = {
  get(): ReadonlySet<string>;
  set(words: Iterable<string>): void;
  subscribe(listener: () => void): () => void;
};

export function createVocabularyStore(): VocabularyStore {
  let current: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(words) {
      const next = new Set<string>();
      for (const word of words) {
        const value = String(word ?? '')
          .trim()
          .toLowerCase();
        if (value) next.add(value);
      }
      if (next.size === current.size) {
        let same = true;
        for (const word of next) {
          if (!current.has(word)) {
            same = false;
            break;
          }
        }
        if (same) return;
      }
      current = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
