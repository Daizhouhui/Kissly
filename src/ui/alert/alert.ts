import { useSyncExternalStore } from 'react';

export type AlertButtonStyle = 'default' | 'cancel' | 'destructive';

export type AlertButton = {
  text: string;
  style?: AlertButtonStyle;
  onPress?: () => void | Promise<void>;
};

export type AlertRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
};

let current: AlertRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: AlertRequest | null) {
  current = next;
  for (const listener of listeners) listener();
}

export const appAlert = {
  show(title: string, message: string | undefined, buttons: AlertButton[]) {
    const ordered = [...buttons].sort((a, b) => {
      const aCancel = a.style === 'cancel' ? 0 : 1;
      const bCancel = b.style === 'cancel' ? 0 : 1;
      return aCancel - bCancel;
    });
    emit({ id: nextId++, title, message, buttons: ordered });
  },
  hide() {
    emit(null);
  },
};

export function getAlertRequest(): AlertRequest | null {
  return current;
}

export function subscribeAlert(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAlertRequest(): AlertRequest | null {
  return useSyncExternalStore(subscribeAlert, getAlertRequest);
}
