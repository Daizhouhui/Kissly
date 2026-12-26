import type { DefaultTab } from '@/src/core/settings';

export function defaultTabRoute(tab: DefaultTab): string | null {
  if (tab === 'podcast') return '/podcast';
  if (tab === 'learning') return '/learning';
  return null;
}

export function shouldRedirectDefaultTab(tab: DefaultTab): boolean {
  return defaultTabRoute(tab) !== null;
}
