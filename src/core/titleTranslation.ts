import type { OpenAiProfile } from './types';

export type TitleTranslationSettings = {
  translateTitles: boolean;
  titleTranslationMode: string;
  provider: string;
  sourceLang: string;
  targetLang: string;
  deepseekModel: string;
  deepseekThinking?: boolean;
  siliconflowModel: string;
  openrouterModel: string;
  openaiProfiles?: OpenAiProfile[];
  openaiProfileId?: string;
  autoFreeOrder?: string[];
  autoPaidOrder?: string[];
};

export function titleScopeOf(settings: TitleTranslationSettings): string {
  const activeProfile =
    settings.openaiProfiles?.find(
      (profile) => profile.id === settings.openaiProfileId
    ) ?? settings.openaiProfiles?.[0];
  return JSON.stringify([
    settings.translateTitles,
    settings.titleTranslationMode,
    settings.provider,
    settings.sourceLang,
    settings.targetLang,
    settings.deepseekModel,
    settings.deepseekThinking ?? false,
    settings.siliconflowModel,
    settings.openrouterModel,
    activeProfile?.baseUrl ?? 'https://api.openai.com/v1',
    activeProfile?.model ?? 'gpt-4o-mini',
    settings.autoFreeOrder ?? [],
    settings.autoPaidOrder ?? [],
  ]);
}