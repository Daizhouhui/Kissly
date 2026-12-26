import { toAppError, type AppErrorKind } from '@/src/core/foundation';
import { t, type AppKey } from '@/src/app/i18n/i18nFacade';

export type PresentedError = {
  key: AppKey;
  message: string;
  retryable: boolean;
  kind: AppErrorKind;
  showSettings: boolean;
};

const KIND_KEYS: Record<AppErrorKind, AppKey> = {
  network: 'errors.network',
  parse: 'errors.parse',
  storage: 'errors.storage',
  auth: 'errors.auth',
  cancelled: 'errors.cancelled',
  unknown: 'errors.unknown',
};

export function presentError(
  error: unknown,
  translate: (key: AppKey) => string = t,
): PresentedError {
  const appError = toAppError(error);
  if (appError.kind === 'cancelled') {
    return {
      key: 'errors.cancelled',
      message: '',
      retryable: false,
      kind: 'cancelled',
      showSettings: false,
    };
  }
  const customKey =
    typeof appError.details?.messageKey === 'string' ? appError.details.messageKey : null;
  const key = (customKey as AppKey | null) ?? KIND_KEYS[appError.kind];
  return {
    key,
    message: translate(key),
    retryable: appError.kind !== 'auth',
    kind: appError.kind,
    showSettings: appError.kind === 'auth',
  };
}
