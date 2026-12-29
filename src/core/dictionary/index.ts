export { CORE_DICTIONARY_ENTRIES } from './data/core-entries';
export {
  FREE_DICTIONARY_API_BASE,
  FREE_DICTIONARY_TIMEOUT_MS,
  createFreeDictionaryProvider,
  parseFreeDictionaryApi,
} from './onlineProvider';
export { lookupLocalEntry, normalizeDictionaryToken } from './localLookup';
export { mergeDictionaryCard } from './merge';
export type {
  DictionaryCard,
  DictionaryProvider,
  DictionarySense,
  LocalDictionaryEntry,
  LocalDictionarySense,
  OnlineDictionaryEntry,
} from './types';
