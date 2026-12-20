import { useAppStore } from '../core/store';

/**
 * 是否显示冗余说明 / 过度解释文案（Over-explaining Copy）。
 * 默认关闭：隐藏那些把一眼能懂或界面已表达的内容再解释一遍的提示和描述。
 */
export function useShowExplainerCopy(): boolean {
  return useAppStore((state) => state.settings.showExplainerCopy === true);
}