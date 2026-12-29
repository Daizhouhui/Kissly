import type { LocalDictionaryEntry, LocalDictionarySense } from './data/core-entries';

export type { LocalDictionaryEntry, LocalDictionarySense };

/** 单个词典义项（在线补全或本地兜底均可产出）。 */
export type DictionarySense = {
  pos?: string;
  definition: string;
  example?: string;
  synonyms?: string[];
};

/** 在线免费词典 API 解析出的词条。 */
export type OnlineDictionaryEntry = {
  word: string;
  phoneticUs?: string;
  phoneticUk?: string;
  audioUs?: string;
  audioUk?: string;
  tags: string[];
  senses: DictionarySense[];
  source: 'free-dictionary-api';
};

/** 本地词条与在线词条合并后的查词卡片（消费侧只依赖这一形态）。 */
export type DictionaryCard = {
  phoneticUs?: string;
  phoneticUk?: string;
  audioUs?: string;
  audioUk?: string;
  tags: string[];
  senses: DictionarySense[];
  localHit: boolean;
  /** 本地词表带的中文释义，翻译端口离线/失败时兜底使用。 */
  localTranslation?: string;
};

export interface DictionaryProvider {
  lookup(word: string): Promise<OnlineDictionaryEntry | null>;
}
