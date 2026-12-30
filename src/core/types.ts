import type {
  OpenAiProfile,
  Settings,
  SubtitlePrefs,
  ThemeAccent,
  ThemePreference,
  WebDavConfig,
} from './settings/types';

// A-23：设置类类型以 settings/types.ts 为唯一来源，这里仅做 type-only 再导出，
// 保留既有门面导出路径，不改动历史 import。运行时零变化（类型在编译期擦除）。
export type {
  OpenAiProfile,
  Settings,
  SubtitlePrefs,
  ThemeAccent,
  ThemePreference,
  WebDavConfig,
};

export type AutoFreeProviderId = 'microsoft' | 'google' | 'google2';

export type AutoPaidProviderId =
  | 'deepseek'
  | 'siliconflow'
  | 'openrouter'
  | 'openai';

export type ProviderId =
  | 'auto'
  | 'system'
  | AutoFreeProviderId
  | AutoPaidProviderId;

export type SubtitleMode = 'bilingual' | 'original' | 'translation';

export type BackgroundStyle = 'subtle' | 'soft' | 'tinted';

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

/** Accent used by system speech and by non-original English audio tracks. */
export type SpeechAccent = 'en-US' | 'en-GB';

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
