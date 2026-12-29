import { handleNotificationResponse } from './notificationNavigation';
import type { NotificationResponseLike } from './notificationRouting';

export type NotificationResponseSubscription = {
  remove?: () => void;
};

export type NotificationResponsePort = {
  addNotificationResponseReceivedListener: (
    listener: (response: NotificationResponseLike) => void,
  ) => NotificationResponseSubscription;
};

export function attachNotificationResponseListener(port: NotificationResponsePort): boolean {
  try {
    port.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response);
    });
    return true;
  } catch {
    return false;
  }
}

export function processInitialNotificationResponse(
  readLast: () => NotificationResponseLike | null,
  clearLast: () => void,
): string | null {
  let last: NotificationResponseLike | null = null;
  try {
    last = readLast();
  } catch {
    return null;
  }
  if (!last) return null;
  try {
    return handleNotificationResponse(last);
  } finally {
    try {
      clearLast();
    } catch {
      // Clearing is best-effort; an already-consumed payload is still deduplicated.
    }
  }
}
