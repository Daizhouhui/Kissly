import type { ProviderId, Settings } from '../types';

export const AUTO_FREE_PROVIDERS = [
  'microsoft',
  'google',
  'google2',
] as const;

export const AUTO_PAID_PROVIDERS = [
  'deepseek',
  'siliconflow',
  'openrouter',
  'openai',
] as const;

type AutoOrderSettings = Pick<
  Settings,
  'provider' | 'autoFallbackDeepSeek' | 'autoFreeOrder' | 'autoPaidOrder'
>;

function uniqueValid<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: readonly T[]
): T[] {
  const source = Array.isArray(value) ? value : fallback;
  const allowedSet = new Set<string>(allowed);
  const result: T[] = [];
  for (const item of source) {
    if (typeof item !== 'string' || !allowedSet.has(item)) continue;
    if (!result.includes(item as T)) result.push(item as T);
  }
  // The UI only reorders engines; it never removes one. Appending missing
  // providers also repairs old or malformed WebDAV payloads.
  for (const item of allowed) {
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

export function normalizeAutoFreeOrder(value: unknown) {
  return uniqueValid(value, AUTO_FREE_PROVIDERS, AUTO_FREE_PROVIDERS);
}

export function normalizeAutoPaidOrder(value: unknown) {
  const result = uniqueValid(value, AUTO_PAID_PROVIDERS, AUTO_PAID_PROVIDERS);
  // Before OpenRouter existed, OpenAI was the last paid engine. Put the newly
  // added engine in the product order on the first migration instead of after
  // the old tail.
  if (Array.isArray(value) && !value.includes('openrouter')) {
    const routerIndex = result.indexOf('openrouter');
    const openaiIndex = result.indexOf('openai');
    if (openaiIndex >= 0 && routerIndex > openaiIndex) {
      result.splice(routerIndex, 1);
      result.splice(openaiIndex, 0, 'openrouter');
    }
  }
  return result;
}

/** Moves one engine to another slot while keeping the rest in order. */
export function moveAutoOrderItem<T extends string>(
  order: readonly T[],
  from: number,
  to: number
): T[] {
  const next = [...order];
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= next.length ||
    to >= next.length
  ) {
    return next;
  }
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export type AutoPaidProviderId = (typeof AUTO_PAID_PROVIDERS)[number];

function isPaidAiProvider(provider: ProviderId): provider is AutoPaidProviderId {
  return (AUTO_PAID_PROVIDERS as readonly string[]).includes(provider);
}

type AiEngineSettings = Pick<Settings, 'provider' | 'autoPaidOrder'>;

/**
 * AI 断句只在用户明确选择了付费 AI 引擎时运行，不再自动遍历
 * autoPaidOrder 或其它已保存 Key 的引擎，避免后台产生未经确认的付费调用。
 */
export function resolveSegmentationProvider(
  settings: Pick<Settings, 'provider'>
): AutoPaidProviderId | null {
  return isPaidAiProvider(settings.provider) ? settings.provider : null;
}

/**
 * AI 详解由用户主动点击触发：优先用其明确选择的 AI 引擎，否则按
 * autoPaidOrder 的顺序尝试已配置的付费引擎（调用前 UI 会做首次确认）。
 */
export function resolveWordDetailProviderOrder(
  settings: AiEngineSettings
): AutoPaidProviderId[] {
  const explicit = resolveSegmentationProvider(settings);
  const paid = normalizeAutoPaidOrder(settings.autoPaidOrder) as AutoPaidProviderId[];
  const order = explicit ? [explicit, ...paid] : paid;
  return order.filter(
    (provider, index, list) => list.indexOf(provider) === index
  );
}

/**
 * True when the engine is a paid fallback rather than the user's explicit
 * provider choice. The UI asks once before the first paid fallback call.
 */
export function isPaidFallbackProvider(
  settings: Pick<Settings, 'provider' | 'autoFallbackDeepSeek'>,
  provider: ProviderId
): boolean {
  return (
    settings.autoFallbackDeepSeek &&
    !isPaidAiProvider(settings.provider) &&
    isPaidAiProvider(provider)
  );
}

/**
 * Auto mode checks every provider's cached cue list, not only engines in the
 * current chain. This makes a manual trial translation reusable later for free.
 */
export function autoCacheProviders(): ProviderId[] {
  return [
    'auto',
    'system',
    ...AUTO_FREE_PROVIDERS,
    ...AUTO_PAID_PROVIDERS,
  ];
}

function freeProvider(provider: ProviderId): boolean {
  return (
    provider === 'system' ||
    (AUTO_FREE_PROVIDERS as readonly string[]).includes(provider)
  );
}

/**
 * Manual free engines keep the old safety net: when they fail and paid fallback
 * is enabled, try the user's paid order. Paid engines never silently fall back
 * to another provider because the user explicitly chose a model.
 */
export function buildProviderChain(settings: AutoOrderSettings): ProviderId[] {
  const paid = settings.autoFallbackDeepSeek
    ? normalizeAutoPaidOrder(settings.autoPaidOrder)
    : [];

  if (settings.provider !== 'auto') {
    return freeProvider(settings.provider)
      ? [settings.provider, ...paid]
      : [settings.provider];
  }

  return [
    ...normalizeAutoFreeOrder(settings.autoFreeOrder),
    ...paid,
  ].filter((provider, index, list) => list.indexOf(provider) === index);
}
