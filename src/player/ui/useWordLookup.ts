import { useCallback, useRef, useState, useSyncExternalStore } from 'react';

import {
  isEnglishWordToken,
  normalizeWord,
  vocabularyKey,
  type DictionarySense,
} from '../../core/learning';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';

export type PlayerWordCard = {
  word: string;
  sentence: string;
  loading: boolean;
  meaning?: string;
  lemma?: string;
  phoneticUs?: string;
  phoneticUk?: string;
  phoneticAudioUs?: string;
  phoneticAudioUk?: string;
  tags?: string[];
  senses?: DictionarySense[];
  localHit?: boolean;
  error?: string;
  saving: boolean;
};

export type PlayerWordCardView = PlayerWordCard & { saved: boolean };

export type PlayerWordLookup = {
  card: PlayerWordCardView | null;
  open(rawWord: string, sentence: string): void;
  retry(): void;
  close(): void;
  toggleSave(): void;
};

function displayWord(rawWord: string): string {
  return String(rawWord ?? '').replace(/[^\p{Script=Latin}'’-]/gu, '');
}

function stripWordEdges(rawWord: string): string {
  return String(rawWord ?? '').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
}

export function usePlayerWordLookup(controller: PlayerController): PlayerWordLookup {
  const [card, setCard] = useState<PlayerWordCard | null>(null);
  const seqRef = useRef(0);
  const vocabulary = controller.getVocabulary();
  const vocabularyWords = useSyncExternalStore(
    vocabulary.subscribe,
    vocabulary.get,
    vocabulary.get,
  );

  const runLookup = useCallback(
    (rawWord: string, sentence: string) => {
      const word = displayWord(rawWord);
      if (!word) return;
      const seq = ++seqRef.current;
      setCard({ word, sentence, loading: true, saving: false });
      const targetLang = controller.getState().settings.targetLang;
      void controller.lookupWord(rawWord, sentence, targetLang).then((result) => {
        if (seq !== seqRef.current) return;
        setCard((prev) => {
          if (!prev) return prev;
          if (!result.ok) {
            return { ...prev, loading: false, error: playerT('word.lookupFailed') };
          }
          return {
            ...prev,
            loading: false,
            error: undefined,
            meaning: result.value.meaning,
            lemma: result.value.lemma,
            phoneticUs: result.value.phoneticUs,
            phoneticUk: result.value.phoneticUk,
            phoneticAudioUs: result.value.phoneticAudioUs,
            phoneticAudioUk: result.value.phoneticAudioUk,
            tags: result.value.tags,
            senses: result.value.senses,
            localHit: result.value.localHit,
          };
        });
      });
    },
    [controller],
  );

  const open = useCallback(
    (rawWord: string, sentence: string) => {
      if (!isEnglishWordToken(stripWordEdges(rawWord))) return;
      runLookup(rawWord, sentence);
    },
    [runLookup],
  );

  const retry = useCallback(() => {
    if (!card) return;
    runLookup(card.word, card.sentence);
  }, [card, runLookup]);

  const close = useCallback(() => {
    seqRef.current += 1;
    setCard(null);
  }, []);

  const toggleSave = useCallback(() => {
    if (!card || card.loading || card.error || card.saving) return;
    const target = card;
    setCard((prev) => (prev ? { ...prev, saving: true } : prev));
    const state = controller.getState();
    void controller
      .toggleVocabularyWord({
        word: target.word,
        meaning: target.meaning ?? '',
        sentence: target.sentence,
        phoneticUs: target.phoneticUs,
        phoneticUk: target.phoneticUk,
        videoId: state.videoId,
        videoTitle: state.title || undefined,
        now: Date.now(),
      })
      .finally(() => {
        setCard((prev) => (prev && prev.word === target.word ? { ...prev, saving: false } : prev));
      });
  }, [card, controller]);

  const saved = card ? vocabularyWords.has(vocabularyKey(normalizeWord(card.word))) : false;
  return { card: card ? { ...card, saved } : null, open, retry, close, toggleSave };
}
