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
  openaiBaseUrl: string;
  openaiModel: string;
  autoFreeOrder?: string[];
  autoPaidOrder?: string[];
};

export function titleScopeOf(settings: TitleTranslationSettings): string {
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
    settings.openaiBaseUrl,
    settings.openaiModel,
    settings.autoFreeOrder ?? [],
    settings.autoPaidOrder ?? [],
  ]);
}