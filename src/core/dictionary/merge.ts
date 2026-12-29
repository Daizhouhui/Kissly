import type {
  DictionaryCard,
  DictionarySense,
  LocalDictionaryEntry,
  OnlineDictionaryEntry,
} from './types';

/**
 * 合并本地精选词条与在线词条：在线词条优先填充音标/释义/词性；
 * 在线不可用时回落到本地词条；音频只来自在线（本地不带发音音频）。
 */
export function mergeDictionaryCard(
  local: LocalDictionaryEntry | null,
  online: OnlineDictionaryEntry | null,
): DictionaryCard {
  const localSenses: DictionarySense[] = (local?.senses ?? []).map((sense) => ({
    pos: sense.pos ?? undefined,
    definition: sense.definition,
  }));
  const onlineSenses = online?.senses ?? [];
  const tags = online && online.tags.length > 0 ? online.tags : (local?.tags ?? []);

  return {
    phoneticUs: online?.phoneticUs ?? local?.phonetic ?? undefined,
    phoneticUk: online?.phoneticUk ?? undefined,
    audioUs: online?.audioUs,
    audioUk: online?.audioUk,
    tags,
    senses: onlineSenses.length > 0 ? onlineSenses : localSenses,
    localHit: local != null,
    localTranslation: local?.translation ?? undefined,
  };
}
