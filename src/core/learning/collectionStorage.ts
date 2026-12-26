import type { KeyValueStore } from '../foundation/kv';
import type { Logger } from '../foundation/log';
import { err, ok, toAppError, type Result } from '../foundation/result';
import { normalizeTombstones } from './normalize';
import type { CollectionSnapshot } from './types';

/**
 * Local KV persistence for one learning collection.
 *
 * Stored shape `{ version: 1, items, deleted }` matches the WebDAV collection
 * file shape so snapshots can be handed to the sync layer without conversion.
 */

export type CollectionStorage<T> = {
  readonly key: string;
  load(): Promise<Result<CollectionSnapshot<T>>>;
  save(snapshot: CollectionSnapshot<T>): Promise<Result<void>>;
};

export function createCollectionStorage<T>(options: {
  kv: KeyValueStore;
  key: string;
  normalizeItems: (raw: unknown) => T[];
  logger?: Logger;
}): CollectionStorage<T> {
  return {
    key: options.key,
    async load() {
      try {
        const raw = await options.kv.get<unknown>(options.key);
        if (raw === undefined) return ok({ items: [], tombstones: {} });
        if (Array.isArray(raw)) {
          return ok({ items: options.normalizeItems(raw), tombstones: {} });
        }
        const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        return ok({
          items: options.normalizeItems(record.items),
          tombstones: normalizeTombstones(record.deleted ?? record.tombstones),
        });
      } catch (error) {
        const appError = toAppError(error, 'storage');
        options.logger?.warn('collection load failed', { key: options.key }, appError);
        return err(appError);
      }
    },
    async save(snapshot) {
      try {
        await options.kv.set(options.key, {
          version: 1,
          items: snapshot.items,
          deleted: snapshot.tombstones,
        });
        return ok(undefined);
      } catch (error) {
        const appError = toAppError(error, 'storage');
        options.logger?.warn('collection save failed', { key: options.key }, appError);
        return err(appError);
      }
    },
  };
}
