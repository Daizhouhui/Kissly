import type { WordEntry } from '../types';
import {
  collectionPayloadChanged,
  mergeCollection,
  tombstonesChanged,
} from './collection';
import type { CollectionTombstones, MergedCollection } from './collection';

/** F-14：生词本 WebDAV 同步（vocabulary.json，与 progress.json 同级）。 */
export const VOCABULARY_SYNC_LIMIT = 2000;

export type VocabularyFile = {
  version: 2;
  updatedAt: number;
  items: WordEntry[];
  deleted: CollectionTombstones;
};

function validMastery(value: unknown): WordEntry['mastery'] {
  return value === 'learning' || value === 'known' ? value : 'new';
}

export function normalizeVocabularyEntry(value: unknown): WordEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const word = typeof raw.word === 'string' ? raw.word.trim().toLowerCase() : '';
  if (!word) return null;
  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `w:${word}`;
  const createdAt = Number(raw.createdAt) || 0;
  return {
    id,
    word,
    lemma: typeof raw.lemma === 'string' && raw.lemma ? raw.lemma : undefined,
    phoneticUs:
      typeof raw.phoneticUs === 'string' && raw.phoneticUs
        ? raw.phoneticUs
        : undefined,
    phoneticUk:
      typeof raw.phoneticUk === 'string' && raw.phoneticUk
        ? raw.phoneticUk
        : undefined,
    meaning: typeof raw.meaning === 'string' ? raw.meaning : '',
    sentence: typeof raw.sentence === 'string' ? raw.sentence : '',
    sentenceTranslation:
      typeof raw.sentenceTranslation === 'string' && raw.sentenceTranslation
        ? raw.sentenceTranslation
        : undefined,
    videoId: typeof raw.videoId === 'string' ? raw.videoId : '',
    videoTitle:
      typeof raw.videoTitle === 'string' && raw.videoTitle
        ? raw.videoTitle
        : undefined,
    tokenStart:
      typeof raw.tokenStart === 'number' && Number.isFinite(raw.tokenStart)
        ? raw.tokenStart
        : undefined,
    tokenEnd:
      typeof raw.tokenEnd === 'number' && Number.isFinite(raw.tokenEnd)
        ? raw.tokenEnd
        : undefined,
    createdAt,
    mastery: validMastery(raw.mastery),
    reviewCount: Math.max(0, Math.floor(Number(raw.reviewCount) || 0)),
    dueAt: Number(raw.dueAt) || createdAt,
    lastReviewedAt:
      typeof raw.lastReviewedAt === 'number' && Number.isFinite(raw.lastReviewedAt)
        ? raw.lastReviewedAt
        : undefined,
    updatedAt: Number(raw.updatedAt) || createdAt,
    aiDetail:
      typeof raw.aiDetail === 'string' && raw.aiDetail ? raw.aiDetail : undefined,
  };
}

function normalizeList(items: unknown): WordEntry[] {
  if (!Array.isArray(items)) return [];
  const result: WordEntry[] = [];
  const seen = new Set<string>();
  for (const value of items) {
    const item = normalizeVocabularyEntry(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function mergeVocabulary(
  local: WordEntry[],
  remote: unknown,
  localDeleted: CollectionTombstones = {},
  remoteDeleted: CollectionTombstones = {}
): MergedCollection<WordEntry> {
  return mergeCollection<WordEntry>({
    local,
    remote: normalizeList(remote),
    localDeleted,
    remoteDeleted,
    idOf: (item) => item.id,
    timeOf: (item) => Math.max(item.updatedAt ?? 0, item.createdAt ?? 0),
    limit: VOCABULARY_SYNC_LIMIT,
  });
}

function shapeOf(item: WordEntry) {
  return {
    id: item.id,
    word: item.word,
    lemma: item.lemma ?? '',
    phoneticUs: item.phoneticUs ?? '',
    phoneticUk: item.phoneticUk ?? '',
    meaning: item.meaning,
    sentence: item.sentence,
    sentenceTranslation: item.sentenceTranslation ?? '',
    videoId: item.videoId,
    videoTitle: item.videoTitle ?? '',
    tokenStart: item.tokenStart ?? null,
    tokenEnd: item.tokenEnd ?? null,
    createdAt: item.createdAt,
    mastery: item.mastery,
    reviewCount: item.reviewCount,
    dueAt: item.dueAt,
    lastReviewedAt: item.lastReviewedAt ?? null,
    updatedAt: item.updatedAt ?? item.createdAt,
    aiDetail: item.aiDetail ?? '',
  };
}

export function vocabularyPayloadChanged(
  merged: MergedCollection<WordEntry>,
  remote: VocabularyFile | undefined | null
): boolean {
  return collectionPayloadChanged(merged, remote, shapeOf);
}

export function vocabularyLocalChanged(
  local: WordEntry[],
  localDeleted: CollectionTombstones,
  merged: MergedCollection<WordEntry>
): boolean {
  if (
    JSON.stringify(local.map(shapeOf)) !==
    JSON.stringify(merged.items.map(shapeOf))
  ) {
    return true;
  }
  return tombstonesChanged(localDeleted, merged.tombstones);
}

export function vocabularyPayload(
  merged: MergedCollection<WordEntry>,
  updatedAt: number
): VocabularyFile {
  return {
    version: 2,
    updatedAt,
    items: merged.items,
    deleted: merged.tombstones,
  };
}