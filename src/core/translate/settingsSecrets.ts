/**
 * 翻译引擎设置的密钥快照。
 *
 * 密钥走系统安全存储，一次读取要 100~300ms。若等页面挂载后才读，就会出现
 * "先整页 45% 灰、过一会儿全部同时变亮"的跳变。这里做进程内快照：
 * 冷启动空闲时预热一次（见 settings-shell 的 warmSettingsArea），
 * 之后打开翻译页直接用缓存渲染。
 *
 * 纯逻辑放在 core，页面与 settings-shell 都只调用这里，避免 UI 反向依赖页面。
 */

import { getSecret } from '../secrets';
import { useAppStore } from '../store';
import { getOpenAiProfileKey } from './credentials';

export type TranslationSecrets = {
  deepseek: string;
  siliconflow: string;
  openrouter: string;
  openai: Record<string, string>;
};

let secretsSnapshot: TranslationSecrets | null = null;
let secretsPending: Promise<TranslationSecrets> | null = null;

export function readTranslationSecrets(): Promise<TranslationSecrets> {
  if (secretsSnapshot) return Promise.resolve(secretsSnapshot);
  if (secretsPending) return secretsPending;
  const profiles = useAppStore.getState().settings.openaiProfiles;
  secretsPending = Promise.all([
    getSecret('deepseek'),
    getSecret('siliconflow'),
    getSecret('openrouter'),
    Promise.all(
      profiles.map(
        async (profile) => [profile.id, await getOpenAiProfileKey(profile.id)] as const
      )
    ),
  ]).then(([deepseek, siliconflow, openrouter, profileEntries]) => {
    secretsSnapshot = {
      deepseek,
      siliconflow,
      openrouter,
      openai: Object.fromEntries(profileEntries),
    };
    secretsPending = null;
    return secretsSnapshot;
  });
  return secretsPending;
}

/** 保存密钥后同步刷新快照，重新进入页面不会读到旧值。 */
export function cacheTranslationSecrets(secrets: TranslationSecrets) {
  secretsSnapshot = secrets;
  secretsPending = null;
}

/** 同步取已缓存的快照；未预热时返回 null，页面用它做首帧渲染。 */
export function peekTranslationSecrets(): TranslationSecrets | null {
  return secretsSnapshot;
}

/** 冷启动空闲时预热，避免第一次打开"翻译引擎"时的灰→亮跳变。 */
export function warmTranslationSecrets() {
  void readTranslationSecrets().catch(() => {});
}