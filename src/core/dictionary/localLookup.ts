import { CORE_DICTIONARY_ENTRIES, type LocalDictionaryEntry } from './data/core-entries';

/** 归一化查词 token：小写 + 去首尾空白，不做词形还原（词形还原在学习层完成）。 */
export function normalizeDictionaryToken(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase();
}

/**
 * 在本地精选词条中查词：先精确匹配词头，再按 lemma 回退匹配。
 * 查不到返回 null，由调用方决定是否走在线补全。
 */
export function lookupLocalEntry(
  raw: string,
  entries: LocalDictionaryEntry[] = CORE_DICTIONARY_ENTRIES,
): LocalDictionaryEntry | null {
  const token = normalizeDictionaryToken(raw);
  if (!token) return null;
  const exact = entries.find((entry) => entry.word === token);
  if (exact) return exact;
  return entries.find((entry) => Boolean(entry.lemma) && entry.lemma === token) ?? null;
}
