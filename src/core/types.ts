export type AutoFreeProviderId = 'microsoft' | 'google' | 'google2';

export type AutoPaidProviderId =
  | 'deepseek'
  | 'siliconflow'
  | 'openrouter'
  | 'openai';

export type OpenAiProfile = {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
};

export type ProviderId =
  | 'auto'
  | 'system'
  | AutoFreeProviderId
  | AutoPaidProviderId;

export type SubtitleMode = 'bilingual' | 'original' | 'translation';

export type ThemePreference = 'system' | 'light' | 'dark';

export type BackgroundStyle = 'subtle' | 'soft' | 'tinted';

export type ThemeAccent =
  | 'youtube'
  | 'sage'
  | 'violet'
  | 'blue'
  | 'teal'
  | 'orange'
  | 'rose'
  | 'green'
  | 'plum'
  | 'sky'
  | 'gold'
  | 'coral'
  | 'matcha'
  | 'cocoa'
  | 'indigo';

export type DiscoverLayout = 'list' | 'grid' | 'large';

export type TitleTranslationMode = 'none' | 'bilingual' | 'translation';

export type DefaultTab = 'video' | 'podcast' | 'learning';

export type SubtitleScrollMode = 'top' | 'page';

export type SentenceMode = 'smart' | 'whole' | 'ai';

export type SubtitleFont = 'default' | 'rounded' | 'serif' | 'geometric' | 'kai';

export type SubtitleWeight = 'regular' | 'normal' | 'medium' | 'bold' | 'heavy';

export type SubtitleColorId = 'auto' | 'white' | 'yellow' | 'mint' | 'cyan' | 'pink';

export type ListeningOriginalMode = 'after' | 'always' | 'tap';

export type ListeningTranslationMode = 'always' | 'together' | 'tap';

export type SubtitlePrefs = {
  /** Portrait transcript font size. */
  fontSize: number;
  /** Precision-listening card font size, independent from the transcript. */
  listeningFontSize: number;
  /** Landscape / fullscreen overlay font size, independent from portrait. */
  landscapeFontSize: number;
  mode: SubtitleMode;
  /** 横屏 / 全屏字幕垂直位置：0 = 顶部，1 = 底部，中间为连续位置。 */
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
  /** 原文字幕颜色；auto 沿用主题 / 高亮规则。 */
  originalColor: SubtitleColorId;
  /** 译文字幕颜色；auto 沿用主题规则。 */
  translationColor: SubtitleColorId;
  /** Blind-listening mode advances to the next sentence automatically. */
  autoNext: boolean;
  /** Listening mode hides the video and uses the whole screen for subtitles. */
  hideVideo: boolean;
  /** Player header hides the video title and channel name. */
  hideTitle: boolean;
  /** How many times a sentence is played in sentence-loop mode. */
  repeatCount: number;
  /** Pause between repeats, in seconds. */
  repeatInterval: number;
  /** When the original text appears during precision listening. */
  listeningOriginalMode: ListeningOriginalMode;
  /** When the translation appears during precision listening. */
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
>;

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

/** Accent used by system speech and by non-original English audio tracks. */
export type SpeechAccent = 'en-US' | 'en-GB';

export type Settings = {
  sourceLang: string;
  targetLang: string;
  /** Language the learner is studying; also drives caption-track selection. */
  learningLang: string;
  /** Only Simplified Chinese ships today; kept for the Android-reference row. */
  interfaceLang: string;
  provider: ProviderId;
  autoFallbackDeepSeek: boolean;
  /** Auto mode tries these free engines in this order. */
  autoFreeOrder: AutoFreeProviderId[];
  /** Paid engines tried after the free chain when fallback is enabled. */
  autoPaidOrder: AutoPaidProviderId[];
  translateTitles: boolean;
  titleTranslationMode: TitleTranslationMode;
  defaultTab: DefaultTab;
  discoverLayout: DiscoverLayout;
  theme: ThemePreference;
  themeAccent: ThemeAccent;
  /** 背景风格：纯净、柔和（默认）、主题染；浅色与深色模式共用。 */
  bgStyle: BackgroundStyle;
  keepAwake: boolean;
  speechRate: number;
  speechPitch: number;
  /** Default English accent for speech preview and dub-only audio tracks. */
  speechAccent: SpeechAccent;
  /** 设置数据迁移版本：1.4.0 基线为 1，后续版本递增并在 settingsMigration 中追加迁移。 */
  designVersion: number;
  /** 检查更新时包含 GitHub 预发布版本（预览版）；关闭后只检查正式版。 */
  updateUsePreview: boolean;
  /** 显示冗余说明文案（默认关闭：隐藏过度解释的提示/描述）。 */
  showExplainerCopy: boolean;
  /** 显示视频首页订阅头像下方的昵称（默认关闭）。 */
  showChannelNickname: boolean;
  /** 显示播放页顶部的翻译引擎说明（如“译 · 微软翻译”，默认关闭）。 */
  showTranslationBadge: boolean;
  /** iOS 26+ 底部 Tab 使用系统液态玻璃悬浮胶囊（默认开启；其他系统自动回退默认底栏）。 */
  tabBarLiquidGlass: boolean;
  /** F-07：逐词高亮（有词级时间轴时按词染色，无词级时间整句高亮）。 */
  karaokeHighlight: boolean;
  /** F-22：字幕中高亮生词本里的单词。 */
  vocabularyHighlight: boolean;
  /** F-11：播放器手势（长按 2× 倍速、双击左右 ±10s）。 */
  playerGestures: boolean;
  /** F-21：每日学习目标。 */
  dailyWordGoal: number;
  dailySentenceGoal: number;
  dailyReminderEnabled: boolean;
  /** HH:MM 24 小时制。 */
  dailyReminderTime: string;
  subtitle: SubtitlePrefs;
  /** 用户保存的字幕样式模板（本地样式，不随 WebDAV 设置同步）。 */
  customSubtitleTemplates: SubtitleCustomTemplate[];
  webdav: WebDavConfig;
  deepseekModel: string;
  /** DeepSeek 思考模式；默认关闭，避免字幕翻译先写思维链导致变慢、变贵。 */
  deepseekThinking: boolean;
  siliconflowModel: string;
  openrouterModel: string;
  /** Saved OpenAI-compatible endpoints; the active one is selected by openaiProfileId. */
  openaiProfiles: OpenAiProfile[];
  openaiProfileId: string;
  requestTimeoutMs: number;
  /** 用户已确认过 AI 详解会调用付费引擎（首次点击时弹确认）。 */
  wordAiDetailConfirmed: boolean;
  /** 用户已确认过免费引擎失败时允许自动兜底到付费引擎（首次兜底时弹确认）。 */
  paidFallbackConfirmed: boolean;
};

export type Subscription = {
  channelId: string;
  title: string;
  handle?: string;
  avatar?: string;
  group?: string;
  subscriberCount?: string;
  videoCount?: string;
  addedAt: number;
  /** Display order. Lower values come first; kept in sync across devices. */
  order?: number;
};

export type VideoItem = {
  videoId: string;
  title: string;
  translatedTitle?: string;
  channelId: string;
  channelTitle: string;
  channelAvatar?: string;
  published: number;
  thumbnail: string;
  duration?: number;
  viewCount?: number;
  isShort?: boolean;
};

export type CueToken = {
  text: string;
  start: number;
  end: number;
};

export type CueTimingPrecision = 'word' | 'cue';

export type Cue = {
  start: number;
  end: number;
  text: string;
  translation?: string;
  /** Timed pieces from auto-generated captions; absent on cue-only tracks. */
  tokens?: CueToken[];
  timingPrecision?: CueTimingPrecision;
  /** Speech bounds used by precision listening (without padding). */
  speechStart?: number;
  speechEnd?: number;
};

export type CaptionTrack = {
  baseUrl: string;
  languageCode: string;
  name: string;
  kind?: string;
  isTranslatable?: boolean;
};

export type VideoMeta = {
  videoId: string;
  title: string;
  author: string;
  channelId?: string;
  lengthSeconds: number;
  thumbnail: string;
  captionTracks: CaptionTrack[];
  visitorData?: string;
};

export type PlayerPayload = {
  meta: Pick<VideoMeta, 'videoId' | 'title' | 'author' | 'lengthSeconds'> & {
    thumbnail?: string;
  };
  cues: Cue[];
  subtitle: SubtitlePrefs;
  theme: 'light' | 'dark';
  quality?: string;
};

export type FavoriteItem = {
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  savedAt: number;
  progress?: number;
  duration?: number;
};

export type HistoryItem = {
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  /** First time this video entered history; never rewritten. */
  savedAt: number;
  /** Last time progress was accepted; drives "最近观看". */
  lastWatchedAt: number;
  /** Furthest watched fraction, monotonic. */
  progress: number;
  /** Last playback position in seconds. */
  resumeAt?: number;
  duration?: number;
};

export type VocabularyMastery = 'new' | 'learning' | 'known';

/** F-01/F-02：单个生词条目（全局按归一化单词唯一）。 */
export type WordEntry = {
  id: string;
  word: string;
  lemma?: string;
  phoneticUs?: string;
  phoneticUk?: string;
  meaning: string;
  sentence: string;
  sentenceTranslation?: string;
  videoId: string;
  videoTitle?: string;
  tokenStart?: number;
  tokenEnd?: number;
  createdAt: number;
  mastery: VocabularyMastery;
  reviewCount: number;
  dueAt: number;
  lastReviewedAt?: number;
  updatedAt?: number;
  /** F-13：AI 详解结果缓存（词根词缀/例句/搭配）。 */
  aiDetail?: string;
};

export type SentenceFavorite = {
  /** Stable per video + cue start time. */
  id: string;
  videoId: string;
  videoTitle: string;
  videoAuthor: string;
  thumbnail?: string;
  start: number;
  end: number;
  text: string;
  translation?: string;
  savedAt: number;
};

export type ProviderResult = {
  texts: string[];
  provider: ProviderId;
};
