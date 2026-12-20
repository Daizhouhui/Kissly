import { useEffect, useMemo, useState } from 'react';

import { searchCues } from '@/src/core/cueSearch';
import type { Cue } from '@/src/core/types';

/**
 * Subtitle search query state and matched cue indexes, reset on source change.
 */
export function useCueSearch(cues: Cue[], resetKey: string) {
  const [query, setQuery] = useState('');
  const matches = useMemo(() => searchCues(cues, query), [cues, query]);

  useEffect(() => {
    setQuery('');
  }, [resetKey]);

  return { query, setQuery, matches };
}