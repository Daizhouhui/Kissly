/**
 * Per-key FIFO serialization for storage read-modify-write operations.
 *
 * Tasks sharing the same key run strictly one after another, so a task always
 * sees the result of the previous task. A rejected task never blocks the tasks
 * queued behind it.
 */
export type SerialQueue = <T>(task: () => Promise<T>) => Promise<T>;

const tails = new Map<string, Promise<void>>();

export function createSerialQueue(key: string): SerialQueue {
  return <T>(task: () => Promise<T>): Promise<T> => {
    const previous = tails.get(key) ?? Promise.resolve();
    const result = previous.then(task, task);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    tails.set(key, settled);
    void settled.then(() => {
      if (tails.get(key) === settled) tails.delete(key);
    });
    return result;
  };
}
