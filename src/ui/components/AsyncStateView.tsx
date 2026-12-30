import type { ReactNode } from 'react';
import { useI18n } from '@/src/app/i18n/useI18n';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { LoadingState } from './LoadingState';
import type { AsyncState } from './asyncState';

export type AsyncStateViewProps<T> = {
  state: AsyncState<T>;
  loading?: ReactNode;
  error?: (error: unknown, retry?: () => void) => ReactNode;
  empty?: (value: T) => boolean;
  emptyView?: ReactNode;
  onRetry?: () => void;
  onSettings?: () => void;
  children: (value: T) => ReactNode;
};

export function AsyncStateView<T>({
  state,
  loading,
  error,
  empty,
  emptyView,
  onRetry,
  onSettings,
  children,
}: AsyncStateViewProps<T>) {
  const { t } = useI18n();
  if (state.status === 'loading') return <>{loading ?? <LoadingState />}</>;
  if (state.status === 'error') {
    if (state.error.kind === 'cancelled') return null;
    const retry = state.retry ?? onRetry;
    if (error) return <>{error(state.error, retry)}</>;
    return <ErrorState error={state.error} onRetry={retry} onSettings={onSettings} />;
  }
  if (empty && empty(state.value)) {
    return (
      <>{emptyView ?? <EmptyState title={t('common.emptyTitle')} body={t('common.emptyBody')} />}</>
    );
  }
  return <>{children(state.value)}</>;
}

export type ListStateViewProps<T> = {
  state: AsyncState<T[]>;
  emptyTitle: string;
  emptyBody?: string;
  emptyIcon?: Parameters<typeof EmptyState>[0]['icon'];
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onRetry?: () => void;
  loading?: ReactNode;
  children: (value: T[]) => ReactNode;
};

export function ListStateView<T>({
  state,
  emptyTitle,
  emptyBody,
  emptyIcon,
  emptyActionLabel,
  onEmptyAction,
  onRetry,
  loading,
  children,
}: ListStateViewProps<T>) {
  return (
    <AsyncStateView
      state={state}
      loading={loading}
      onRetry={onRetry}
      empty={(value) => value.length === 0}
      emptyView={
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          body={emptyBody}
          actionLabel={emptyActionLabel}
          onAction={onEmptyAction}
        />
      }
    >
      {children}
    </AsyncStateView>
  );
}
