import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';

import {
  isEnglishWordToken,
  normalizeSpeechText,
  normalizeWord,
  resolveSpeechOptions,
  vocabularyKey,
  type DictionarySense,
} from '../../core/learning';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';

export type PronunciationAccent = 'us' | 'uk';

export type WordLookupSource = 'cache' | 'local' | 'online' | 'mixed';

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
  dataSource?: WordLookupSource;
  error?: string;
  saving: boolean;
};

export type PlayerWordCardView = PlayerWordCard & {
  saved: boolean;
  speakingAccent?: PronunciationAccent;
};

export type PlayerWordLookup = {
  card: PlayerWordCardView | null;
  open(rawWord: string, sentence: string): void;
  retry(): void;
  close(): void;
  toggleSave(): void;
  speak(accent: PronunciationAccent): void;
};

function displayWord(rawWord: string): string {
  return String(rawWord ?? '').replace(/[^\p{Script=Latin}'’-]/gu, '');
}

function stripWordEdges(rawWord: string): string {
  return String(rawWord ?? '').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
}

/** 发音音频只接受本仓库既有词典返回的 http(s) 地址，空串/相对路径不进入播放器。 */
function isHttpAudioUrl(value: string | undefined): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function usePlayerWordLookup(controller: PlayerController): PlayerWordLookup {
  const [card, setCard] = useState<PlayerWordCard | null>(null);
  const [speakingAccent, setSpeakingAccent] = useState<PronunciationAccent | undefined>(undefined);
  const seqRef = useRef(0);
  const vocabulary = controller.getVocabulary();
  const vocabularyWords = useSyncExternalStore(
    vocabulary.subscribe,
    vocabulary.get,
    vocabulary.get,
  );
  const audioPlayer = useAudioPlayer();

  // 面板关闭或卸载时停止上一段发音，避免后台继续朗读。
  useEffect(() => {
    return () => {
      try {
        audioPlayer.pause();
      } catch {
        // 播放器已释放，静默忽略。
      }
      Speech.stop().catch(() => undefined);
    };
  }, [audioPlayer]);

  const runLookup = useCallback(
    (rawWord: string, sentence: string) => {
      const word = displayWord(rawWord);
      if (!word) return;
      const seq = ++seqRef.current;
      setSpeakingAccent(undefined);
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
            dataSource: result.value.dataSource,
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
    setSpeakingAccent(undefined);
    try {
      audioPlayer.pause();
    } catch {
      // 播放器已释放，静默忽略。
    }
    Speech.stop().catch(() => undefined);
    setCard(null);
  }, [audioPlayer]);

  const speak = useCallback(
    (accent: PronunciationAccent) => {
      const current = card;
      if (!current || current.loading || current.error) return;
      const word = normalizeSpeechText(current.word);
      if (!word) return;
      const audioUrl = accent === 'us' ? current.phoneticAudioUs : current.phoneticAudioUk;
      // 优先播放词典返回的原生发音音频；失败或缺地址时落到 TTS，两端都不抛错。
      if (isHttpAudioUrl(audioUrl)) {
        try {
          audioPlayer.replace({ uri: audioUrl });
          audioPlayer.play();
          setSpeakingAccent(accent);
          return;
        } catch {
          // 音频资源不可用，继续走 TTS 兜底。
        }
      }
      try {
        Speech.stop().catch(() => undefined);
        const options = resolveSpeechOptions(controller.getState().settings);
        Speech.speak(word, {
          language: accent === 'uk' ? 'en-GB' : 'en-US',
          rate: options.rate,
          pitch: options.pitch,
        });
        setSpeakingAccent(accent);
      } catch {
        // TTS 不可用静默，面板不进入错误态。
      }
    },
    [card, controller, audioPlayer],
  );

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
  return {
    card: card ? { ...card, saved, speakingAccent } : null,
    open,
    retry,
    close,
    toggleSave,
    speak,
  };
}
