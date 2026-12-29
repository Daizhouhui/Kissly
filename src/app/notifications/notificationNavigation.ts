import {
  notificationResponseKey,
  resolveNotificationHref,
  type NotificationResponseLike,
} from './notificationRouting';

type NotificationNavigator = (href: string) => void;

let navigator: NotificationNavigator | null = null;
let pendingHref: string | null = null;
const handledKeys = new Set<string>();
const MAX_HANDLED_KEYS = 50;
const handledObjects = new WeakSet<object>();

function rememberKey(key: string): void {
  handledKeys.add(key);
  if (handledKeys.size > MAX_HANDLED_KEYS) {
    const oldest = handledKeys.values().next().value;
    if (typeof oldest === 'string') handledKeys.delete(oldest);
  }
}

function isDuplicateResponse(response: NotificationResponseLike): boolean {
  if (handledObjects.has(response)) return true;
  handledObjects.add(response);
  const key = notificationResponseKey(response);
  const date = response.notification?.date;
  if (!key || typeof date !== 'number' || !Number.isFinite(date) || date <= 0) return false;
  if (handledKeys.has(key)) return true;
  rememberKey(key);
  return false;
}

export function registerNotificationNavigator(navigate: NotificationNavigator): () => void {
  navigator = navigate;
  const queued = pendingHref;
  pendingHref = null;
  if (queued) navigate(queued);
  return () => {
    if (navigator === navigate) navigator = null;
  };
}

export function handleNotificationResponse(
  response: NotificationResponseLike | null,
): string | null {
  if (!response) return null;
  const href = resolveNotificationHref(response);
  if (!href) return null;
  if (isDuplicateResponse(response)) return null;
  if (navigator) navigator(href);
  else pendingHref = href;
  return href;
}

export function resetNotificationNavigationForTests(): void {
  navigator = null;
  pendingHref = null;
  handledKeys.clear();
}
