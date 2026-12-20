import { useRef, useState } from 'react';

import { tr } from '@/src/core/i18n';
import { useAppStore } from '@/src/core/store';
import type { Cue, WordEntry } from '@/src/core/types';
import {
  createWordEntry,
  normalizeWord,
  vocabularyKey,
} from '@/src/core/vocabulary';
import {
  explainWordWithAi,
  hasAiWordDetailProvider,
  hasCachedWordAiDetail,
} from '@/src/core/wordDetail';
import { lookupWord } from '@/src/core/wordLookup';
import { appAlert } from '@/src/ui/app-alert';
import { playerToast } from '@/src/ui/playerHelpers';

function confirmPaidAiWordDetail(): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    appAlert.alert(
      tr("AI 详解可能产生费用"),
      tr("将调用已配置的付费 AI 引擎，可能产生 API 费用。是否继续？"),
      [
        { text: tr("取消"), style: 'cancel', onPress: () => finish(false) },
        { text: tr("继续"), onPress: () => finish(true) },
      ],
      { cancelable: true, onDismiss: () => finish(false) }
    );
  });
}

export type WordCardState = {
  cueIndex: number;
  word: string;
  sentence: string;
  lemma?: string;
  phoneticUs?: string;
  phoneticUk?: string;
  meaning?: string;
  loading: boolean;
  error?: string;
  saving?: boolean;
  aiDetail?: string;
  aiLoading?: boolean;
  aiError?: string;
} | null;

type WordLookupHost = {
  videoId: string;
  videoTitle: string;
  targetLang: string;
  cues: Cue[];
  vocabulary: WordEntry[];
  toggleVocabulary: (entry: WordEntry) => 'added' | 'removed' | 'limit';
  seekTo: (seconds: number) => void;
  send: (script: string) => void;
  mirrorPlaying: (value: boolean) => void;
};

/**
 * Long-press word lookup card: dictionary lookup, vocabulary toggle, AI detail,
 * and sentence replay around the selected cue.
 */
export function useWordLookup({
  videoId,
  videoTitle,
  targetLang,
  cues,
  vocabulary,
  toggleVocabulary,
  seekTo,
  send,
  mirrorPlaying,
}: WordLookupHost) {
  const [wordCard, setWordCard] = useState<WordCardState>(null);
  const wordLookupSeqRef = useRef(0);
  const wordPressGuardRef = useRef(0);

  const handleWordLongPress = async (cue: Cue, cueIndex: number, rawWord: string) => {
    const word = normalizeWord(rawWord);
    if (!word) return;
    wordPressGuardRef.current = Date.now();
    const seq = ++wordLookupSeqRef.current;
    setWordCard({
      cueIndex,
      word: rawWord.replace(/[^A-Za-z'’-]/g, ''),
      sentence: cue.text,
      loading: true,
    });
    try {
      const result = await lookupWord(rawWord, cue.text, {
        targetLang,
      });
      if (seq !== wordLookupSeqRef.current) return;
      setWordCard((prev) =>
        prev && prev.word === rawWord.replace(/[^A-Za-z'’-]/g, '')
          ? {
              ...prev,
              lemma: result.lemma,
              phoneticUs: result.phoneticUs,
              phoneticUk: result.phoneticUk,
              meaning: result.meaning,
              loading: false,
              error: undefined,
            }
          : prev
      );
    } catch (error) {
      if (seq !== wordLookupSeqRef.current) return;
      setWordCard((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              error: error instanceof Error ? error.message : tr("查询失败，请稍后重试"),
            }
          : prev
      );
    }
  };

  const toggleWordSave = () => {
    if (!wordCard || wordCard.loading || wordCard.error) return;
    const existing = vocabulary.find(
      (entry) => vocabularyKey(entry.word) === vocabularyKey(wordCard.word)
    );
    if (existing) {
      const result = toggleVocabulary(existing);
      if (result === 'removed') playerToast.info(tr("已移出生词本"));
      setWordCard((prev) => (prev ? { ...prev } : prev));
      return;
    }
    const entry = createWordEntry({
      word: wordCard.word,
      phoneticUs: wordCard.phoneticUs,
      phoneticUk: wordCard.phoneticUk,
      meaning: wordCard.meaning ?? '',
      sentence: wordCard.sentence,
      videoId,
      videoTitle,
      now: Date.now(),
    });
    const result = toggleVocabulary(entry);
    if (result === 'limit') {
      playerToast.error(tr("生词本已满 2000 词，请先清理部分生词"));
      return;
    }
    if (result === 'added') playerToast.success(tr("已收藏到生词本"));
  };

  const requestAiWordDetail = async () => {
    if (!wordCard || wordCard.aiLoading) return;
    const target = wordCard;
    const seq = wordLookupSeqRef.current;
    setWordCard({ ...target, aiLoading: true, aiError: undefined });

    const settings = useAppStore.getState().settings;
    if (!settings.wordAiDetailConfirmed) {
      const cached = await hasCachedWordAiDetail(target.word, targetLang);
      if (seq !== wordLookupSeqRef.current) return;
      if (!cached) {
        const hasProvider = await hasAiWordDetailProvider();
        if (seq !== wordLookupSeqRef.current) return;
        if (hasProvider) {
          const confirmed = await confirmPaidAiWordDetail();
          if (seq !== wordLookupSeqRef.current) return;
          if (!confirmed) {
            setWordCard((prev) =>
              prev && prev.word === target.word
                ? { ...prev, aiLoading: false, aiError: undefined }
                : prev
            );
            return;
          }
          useAppStore.getState().patchSettings({ wordAiDetailConfirmed: true });
        }
      }
    }

    try {
      const result = await explainWordWithAi(
        target.word,
        target.sentence,
        target.meaning ?? '',
        { targetLang }
      );
      if (seq !== wordLookupSeqRef.current) return;
      setWordCard((prev) =>
        prev && prev.word === target.word
          ? { ...prev, aiLoading: false, aiDetail: result.detail, aiError: undefined }
          : prev
      );
    } catch (error) {
      if (seq !== wordLookupSeqRef.current) return;
      setWordCard((prev) =>
        prev && prev.word === target.word
          ? {
              ...prev,
              aiLoading: false,
              aiError: error instanceof Error ? error.message : tr("AI 详解失败"),
            }
          : prev
      );
    }
  };

  const replayWordCardCue = () => {
    if (!wordCard) return;
    const cue = cues[wordCard.cueIndex];
    if (!cue) return;
    seekTo(cue.start);
    send('window.__kiss && window.__kiss.play(); true;');
    mirrorPlaying(true);
  };

  return {
    wordCard,
    setWordCard,
    wordLookupSeqRef,
    wordPressGuardRef,
    handleWordLongPress,
    toggleWordSave,
    requestAiWordDetail,
    replayWordCardCue,
  };
}