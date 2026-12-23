import type { StateStorage } from 'zustand/middleware';

/**
 * P0 / L7 主 store 持久化适配器（方案 A）：
 * 接收 createJSONStorage 已序列化好的字符串 value：
 * 1) 字符串去重：与待写内容或上次成功写盘内容一致时直接跳过；
 * 2) 400ms 防抖合并：连续 patchSettings 合并为一次 AsyncStorage.setItem；
 * 3) 提供 flush() 供 AppState 切后台 / 锁屏（state !== 'active'）时立即落盘。
 * 不改动水合 getItem、信封 JSON.stringify 与 zustand persist merge 语义。
 */

export const ENABLE_PERSIST_DEBOUNCE = true;
export const PERSIST_DEBOUNCE_MS = 400;

export type PersistKeyValueBackend = {
  getItem(name: string): Promise<string | null>;
  setItem(name: string, value: string): Promise<void>;
  removeItem(name: string): Promise<void>;
};

export type DebouncedPersistOptions = {
  backend: PersistKeyValueBackend;
  recordFailure?: (key: string, error: unknown) => void;
  debounceMs?: number;
  debounceEnabled?: boolean;
};

export function createDebouncedPersistStorage(options: DebouncedPersistOptions): {
  storage: StateStorage;
  flush: () => Promise<void>;
} {
  const debounceMs = options.debounceMs ?? PERSIST_DEBOUNCE_MS;
  const debounceEnabled = options.debounceEnabled ?? ENABLE_PERSIST_DEBOUNCE;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingValue: string | null = null;
  let activeName = '';
  let lastWrittenValue: string | null = null;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const scheduleTimer = (name: string) => {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void writePendingNow(name);
    }, debounceMs);
  };

  const writePendingNow = async (name: string): Promise<void> => {
    clearTimer();
    if (pendingValue === null) return;
    const toWrite = pendingValue;
    // 先清空 pending：若 await 期间又有新写入，新值不会被本次完成覆盖
    pendingValue = null;
    try {
      await options.backend.setItem(name, toWrite);
      lastWrittenValue = toWrite;
    } catch (error) {
      options.recordFailure?.(name, error);
      // 写盘失败时保留未落盘数据，等待下次 setItem 或后台 flush 重试（不无限自动重试）
      if (pendingValue === null) pendingValue = toWrite;
    }
  };

  return {
    flush: async () => {
      // 只有已知 key 时 flush；未写过时无 pending 可直接返回
      await writePendingNow(activeName);
    },
    storage: {
      getItem: async (name: string) => {
        if (pendingValue !== null && name === activeName) return pendingValue;
        const fromDisk = await options.backend.getItem(name);
        lastWrittenValue = fromDisk;
        return fromDisk;
      },
      setItem: async (name: string, value: string) => {
        if (name === activeName && pendingValue !== null && value === pendingValue) {
          // 若之前有失败留下的无定时器 pending，补一个定时器保证重试
          if (debounceEnabled && !timer) scheduleTimer(name);
          return;
        }
        if (name === activeName && pendingValue === null && value === lastWrittenValue) {
          return;
        }
        activeName = name;
        pendingValue = value;
        if (!debounceEnabled) {
          await writePendingNow(name);
          return;
        }
        scheduleTimer(name);
      },
      removeItem: async (name: string) => {
        clearTimer();
        pendingValue = null;
        lastWrittenValue = null;
        await options.backend.removeItem(name);
      },
    },
  };
}