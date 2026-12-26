import { memo, useMemo } from 'react';
import { Text } from 'react-native';

import { normalizeWord, vocabularyKey } from '@/src/core/vocabulary';
import {
  buildVocabularyWordSet,
  cueHasVocabularyWord,
  cueWordTokens,
  shouldRenderRichOverlay,
  tokenKaraokeState,
} from '@/src/core/srs';
import { useAppStore } from '@/src/core/store';
import type { Cue } from '@/src/core/types';
import { hasWordTiming, useKaraokeClock } from '@/src/ui/useKaraokeClock';

type Props = {
  cue: Cue;
  color: string;
  playing: boolean;
  progressRef: { current: { current: number; duration: number } };
  rateRef: { current: number };
  lastReportAtRef: { current: number };
  current: number;
};

/**
 * 横屏字幕的逐词着色层。
 *
 * 之前这套逻辑（10Hz 卡拉OK 时钟 + 逐词高亮 + 生词下划线）挂在 `app/player.tsx` 的页面体上：
 * ① 横屏播放时每 100ms 让整页重渲染一次；② 点「逐词高亮 / 生词高亮」开关会让整页跟着提交。
 * 现在时钟与两个开关都收在这一层里，页面体既不会再被 10Hz 驱动，也不必为这两个字段重渲染。
 *
 * 没有命中任何高亮时直接吐纯文本，与原来「不传 renderOriginal 就用 cue.text」的兜底一致。
 */
export const OverlayCueTokens = memo(function OverlayCueTokens({
  cue,
  color,
  playing,
  progressRef,
  rateRef,
  lastReportAtRef,
  current,
}: Props) {
  const karaokeHighlight = useAppStore((state) => state.settings.karaokeHighlight);
  const vocabularyHighlight = useAppStore(
    (state) => state.settings.vocabularyHighlight
  );
  const vocabulary = useAppStore((state) => state.vocabulary);

  const tokens = useMemo(() => cueWordTokens(cue), [cue]);
  const tokensReady = useMemo(() => hasWordTiming(tokens), [tokens]);
  const vocabularyWordSet = useMemo(
    () => buildVocabularyWordSet(vocabulary),
    [vocabulary]
  );
  const vocabularyHit = useMemo(
    () => (vocabularyHighlight ? cueHasVocabularyWord(cue, vocabularyWordSet) : false),
    [vocabularyHighlight, cue, vocabularyWordSet]
  );
  const liveTime = useKaraokeClock({
    enabled: karaokeHighlight && tokensReady,
    playing,
    current,
    progressRef,
    rateRef,
    lastReportAtRef,
  });
  const karaokeStates = useMemo(() => {
    if (!karaokeHighlight || !tokensReady) return [];
    if (liveTime < cue.start - 0.2 || liveTime > cue.end + 0.6) return [];
    return tokenKaraokeState(tokens, liveTime, false);
  }, [karaokeHighlight, tokensReady, tokens, liveTime, cue.start, cue.end]);

  const rich = shouldRenderRichOverlay({
    karaokeHighlight,
    hasKaraokeStates: karaokeStates.length > 0,
    vocabularyHighlight,
    hasVocabularyHit: vocabularyHit,
  });
  if (!rich) return <>{cue.text}</>;

  const timed = karaokeStates.length === tokens.length ? karaokeStates : [];
  return (
    <>
      {tokens.map((token, index) => {
        const normalized = token.isWord ? normalizeWord(token.text) : '';
        const inVocabulary =
          token.isWord &&
          vocabularyHighlight &&
          Boolean(normalized) &&
          vocabularyWordSet.has(vocabularyKey(normalized));
        const state = timed.length > 0 ? timed[index] : undefined;
        return (
          <Text
            key={`overlay-token-${index}`}
            style={[
              { color },
              state === 'current'
                ? {
                    backgroundColor: 'rgba(255,255,255,0.24)',
                    borderRadius: 5,
                    paddingHorizontal: 2,
                    overflow: 'hidden' as const,
                  }
                : null,
              inVocabulary ? { textDecorationLine: 'underline' as const } : null,
            ]}
          >
            {token.text}
          </Text>
        );
      })}
    </>
  );
});