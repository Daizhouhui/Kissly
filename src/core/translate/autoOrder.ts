import type { AutoPaidProviderId, Settings } from '../settings';
import {
  AUTO_FREE_PROVIDERS,
  AUTO_PAID_PROVIDERS,
  autoCacheProviders,
  buildProviderChain,
  isPaidAiProvider,
  isPaidFallbackProvider,
  moveAutoOrderItem,
  normalizeAutoFreeOrder,
  normalizeAutoPaidOrder,
} from './routing';

// The provider lists, order normalization, chain construction and paid-fallback
// predicates live in routing.ts as the single source of truth; this module only
// holds the segmentation / word-detail order decisions. Re-export the shared
// primitives so existing imports keep working unchanged.
export {
  AUTO_FREE_PROVIDERS,
  AUTO_PAID_PROVIDERS,
  autoCacheProviders,
  buildProviderChain,
  isPaidAiProvider,
  isPaidFallbackProvider,
  moveAutoOrderItem,
  normalizeAutoFreeOrder,
  normalizeAutoPaidOrder,
};
export type { AutoFreeProviderId, AutoPaidProviderId } from '../settings';

type AiEngineSettings = Pick<Settings, 'provider' | 'autoPaidOrder'>;

/**
 * AI 断句只在用户明确选择了付费 AI 引擎时运行，不再自动遍历
 * autoPaidOrder 或其它已保存 Key 的引擎，避免后台产生未经确认的付费调用。
 */
export function resolveSegmentationProvider(
  settings: Pick<Settings, 'provider'>,
): AutoPaidProviderId | null {
  return isPaidAiProvider(settings.provider) ? settings.provider : null;
}

/**
 * AI 详解由用户主动点击触发：优先用其明确选择的 AI 引擎，否则按
 * autoPaidOrder 的顺序尝试已配置的付费引擎（调用前 UI 会做首次确认）。
 */
export function resolveWordDetailProviderOrder(
  settings: AiEngineSettings,
): AutoPaidProviderId[] {
  const explicit = resolveSegmentationProvider(settings);
  const paid = normalizeAutoPaidOrder(settings.autoPaidOrder);
  const order = explicit ? [explicit, ...paid] : paid;
  return order.filter((provider, index, list) => list.indexOf(provider) === index);
}
