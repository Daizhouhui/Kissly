import { useSyncExternalStore } from 'react';

export type ToastKind = 'success' | 'error' | 'info';

export type ToastMessage = {
  id: number;
  kind: ToastKind;
  message: string;
};

let current: ToastMessage | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit(next: ToastMessage | null) {
  current = next;
  for (const listener of listeners) listener();
}

function clearTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

export const toast = {
  success(message: string) {
    toast.show('success', message);
  },
  error(message: string) {
    toast.show('error', message);
  },
  info(message: string) {
    toast.show('info', message);
  },
  show(kind: ToastKind, message: string) {
    clearTimer();
    emit({ id: nextId++, kind, message });
    timer = setTimeout(() => {
      emit(null);
      timer = null;
    }, 3200);
  },
  dismiss() {
    clearTimer();
    emit(null);
  },
};

export function getToastMessage(): ToastMessage | null {
  return current;
}

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToastMessage(): ToastMessage | null {
  return useSyncExternalStore(subscribeToast, getToastMessage);
}
