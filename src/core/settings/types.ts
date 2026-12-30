export type AutoFreeProviderId = 'microsoft' | 'google' | 'google2';

export type AutoPaidProviderId = 'deepseek' | 'siliconflow' | 'openrouter' | 'openai';

export type OpenAiProfile = {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
};

export type ProviderId = 'auto' | 'system' | AutoFreeProviderId | AutoPaidProviderId;

export type SubtitleMode = 'bilingual' | 'original' | 'translation';

export type BackgroundStyle = 'subtle' | 'soft' | 'tinted';

export type ThemePreference = 'system' | 'light' | 'dark';

export type ThemeAccent = 'blue' | 'violet' | 'red' | 'amber' | 'teal' | 'rose' | 'olive' | 'cocoa';

export type DiscoverLayout = 'list' | 'grid' | 'large';

export type TitleTranslationMode = 'none' | 'bilingual' | 'translation';

export type DefaultTab = 'video' | 'podcast' | 'learning';

export type SubtitleScrollMode = 'top' | 'page';

export type SentenceMode = 'smart' | 'whole' | 'ai';

export type SubtitleFont = 'default' | 'rounded' | 'serif' | 'geometric' | 'kai';

export type SubtitleWeight = 'regular' | 'normal' | 'medium' | 'bold' | 'heavy';

export type SubtitleColorId = 'auto' | 'white' | 'yellow' | 'mint' | 'cyan' | 'pink';

export type SubtitleEdgeStyle = 'none' | 'shadow';

export type ListeningOriginalMode = 'after' | 'always' | 'tap';

export type ListeningTranslationMode = 'always' | 'together' | 'tap';

export type SpeechAccent = 'en-US' | 'en-GB';

export type PlayerQualityPref =
  | 'auto'
  | 'highres'
  | 'hd2880'
  | 'hd2160'
  | 'hd1440'
  | 'hd1080'
  | 'hd720'
  | 'large'
  | 'medium'
  | 'small'
  | 'tiny';

export type SubtitlePrefs = {
  fontSize: number;
  listeningFontSize: number;
  landscapeFontSize: number;
  mode: SubtitleMode;
  landscapePosition: number;
  backgroundOpacity: number;
  showOnVideo: boolean;
  transcript: boolean;
  scrollMode: SubtitleScrollMode;
  sentenceMode: SentenceMode;
  originalFont: SubtitleFont;
  translationFont: SubtitleFont;
  originalWeight: SubtitleWeight;
  translationWeight: SubtitleWeight;
  originalColor: SubtitleColorId;
  translationColor: SubtitleColorId;
  edgeStyle: SubtitleEdgeStyle;
  autoNext: boolean;
  hideVideo: boolean;
  hideTitle: boolean;
  repeatCount: number;
  repeatInterval: number;
  listeningOriginalMode: ListeningOriginalMode;
  listeningTranslationMode: ListeningTranslationMode;
};

export type SubtitleStylePatch = Pick<
  SubtitlePrefs,
  | 'fontSize'
  | 'landscapeFontSize'
  | 'mode'
  | 'backgroundOpacity'
  | 'originalFont'
  | 'translationFont'
  | 'originalWeight'
  | 'translationWeight'
  | 'landscapePosition'
  | 'originalColor'
  | 'translationColor'
> & {
  /** Old custom-template snapshots may predate this field; normalize fills the default. */
  edgeStyle?: SubtitleEdgeStyle;
};

export type SubtitleCustomTemplate = {
  id: string;
  name: string;
  patch: SubtitleStylePatch;
};

export type WebDavConfig = {
  url: string;
  username: string;
  password: string;
  enabled: boolean;
  folder: string;
};

export type Settings = {
  sourceLang: string;
  targetLang: string;
  learningLang: string;
  interfaceLang: string;
  provider: ProviderId;
  autoFallbackDeepSeek: boolean;
  autoFreeOrder: AutoFreeProviderId[];
  autoPaidOrder: AutoPaidProviderId[];
  translateTitles: boolean;
  titleTranslationMode: TitleTranslationMode;
  defaultTab: DefaultTab;
  discoverLayout: DiscoverLayout;
  theme: ThemePreference;
  themeAccent: ThemeAccent;
  bgStyle: BackgroundStyle;
  keepAwake: boolean;
  speechRate: number;
  speechPitch: number;
  speechAccent: SpeechAccent;
  playerQualityPref: PlayerQualityPref;
  designVersion: number;
  updateUsePreview: boolean;
  showExplainerCopy: boolean;
  showChannelNickname: boolean;
  showTranslationBadge: boolean;
  karaokeHighlight: boolean;
  vocabularyHighlight: boolean;
  playerGestures: boolean;
  dailyWordGoal: number;
  dailySentenceGoal: number;
  dailyReminderEnabled: boolean;
  dailyReminderTime: string;
  subtitle: SubtitlePrefs;
  customSubtitleTemplates: SubtitleCustomTemplate[];
  webdav: WebDavConfig;
  deepseekModel: string;
  deepseekThinking: boolean;
  siliconflowModel: string;
  openrouterModel: string;
  openaiProfiles: OpenAiProfile[];
  openaiProfileId: string;
  requestTimeoutMs: number;
  wordAiDetailConfirmed: boolean;
  paidFallbackConfirmed: boolean;
};

export type SettingsKey = keyof Settings;
