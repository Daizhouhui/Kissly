import { getSecret, openaiProfileSecretName } from '../secrets';
import type { Settings } from '../types';
import { activeOpenAiProfile } from './openaiProfiles';

/** Read the key for the active OpenAI-compatible profile. */
export async function getActiveOpenAiKey(settings: Settings): Promise<string> {
  const profile = activeOpenAiProfile(settings);
  return getOpenAiProfileKey(profile.id);
}

export async function getOpenAiProfileKey(id: string): Promise<string> {
  return getSecret(openaiProfileSecretName(id));
}
