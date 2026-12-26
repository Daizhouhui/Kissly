/**
 * Recommended channels for the "add subscription" page: language profiles,
 * category blueprints and per-learning-language query derivation.
 * Pure data and derivation; no React, no network.
 */

export type LanguageProfile = {
  code: string;
  name: string;
  languageTokens: string[];
  learningTerms: string[];
  vlogQueries: string[];
  hl: string;
  gl: string;
  latinTitle: boolean;
};

export const LANGUAGE_PROFILES: Record<string, LanguageProfile> = {
  en: {
    code: 'en',
    name: 'English',
    languageTokens: ['english', 'grammar', 'vocabulary', 'ielts', 'toefl', 'esl'],
    learningTerms: [
      'learn',
      'learning',
      'lesson',
      'lessons',
      'teach',
      'teacher',
      'speak',
      'speaking',
      'conversation',
      'grammar',
      'vocabulary',
      'pronunciation',
      'fluency',
      'accent',
      'listening',
      'study',
      'course',
      'class',
      'practice',
      'language',
    ],
    vlogQueries: ['daily vlog', 'day in my life vlog', 'lifestyle vlogger', 'morning routine vlog'],
    hl: 'en',
    gl: 'US',
    latinTitle: true,
  },
  es: {
    code: 'es',
    name: 'Spanish',
    languageTokens: ['spanish', 'español', 'espanol'],
    learningTerms: [
      'learn',
      'learning',
      'lesson',
      'lessons',
      'teach',
      'teacher',
      'speak',
      'speaking',
      'conversation',
      'grammar',
      'vocabulary',
      'pronunciation',
      'course',
      'class',
      'practice',
      'language',
      'aprend',
      'leccion',
      'lección',
      'lecciones',
      'clases',
      'curso',
      'hablar',
      'conversación',
      'conversacion',
      'gramática',
      'gramatica',
      'vocabulario',
      'pronunciación',
      'pronunciacion',
      'idioma',
      'español',
      'espanol',
    ],
    vlogQueries: ['vlog diario', 'un día en mi vida', 'rutina de la mañana', 'vlog en español'],
    hl: 'es',
    gl: 'ES',
    latinTitle: true,
  },
  fr: {
    code: 'fr',
    name: 'French',
    languageTokens: ['french', 'français', 'francais'],
    learningTerms: [
      'learn',
      'learning',
      'lesson',
      'lessons',
      'teach',
      'teacher',
      'speak',
      'speaking',
      'conversation',
      'grammar',
      'vocabulary',
      'pronunciation',
      'course',
      'class',
      'practice',
      'language',
      'apprendre',
      'leçon',
      'lecon',
      'leçons',
      'lecons',
      'cours',
      'parler',
      'conversation',
      'grammaire',
      'vocabulaire',
      'prononciation',
      'français',
      'francais',
      'langue',
      'école',
      'ecole',
    ],
    vlogQueries: [
      'vlog quotidien',
      'une journée dans ma vie',
      'routine du matin',
      'vlog en français',
    ],
    hl: 'fr',
    gl: 'FR',
    latinTitle: true,
  },
  de: {
    code: 'de',
    name: 'German',
    languageTokens: ['german', 'deutsch'],
    learningTerms: [
      'learn',
      'learning',
      'lesson',
      'lessons',
      'teach',
      'teacher',
      'speak',
      'speaking',
      'conversation',
      'grammar',
      'vocabulary',
      'pronunciation',
      'course',
      'class',
      'practice',
      'language',
      'lernen',
      'lektion',
      'lektionen',
      'kurs',
      'sprechen',
      'gespräch',
      'gesprach',
      'grammatik',
      'wortschatz',
      'aussprache',
      'deutsch',
      'sprache',
      'unterricht',
    ],
    vlogQueries: ['täglicher vlog', 'ein tag in meinem leben', 'morgenroutine', 'vlog auf deutsch'],
    hl: 'de',
    gl: 'DE',
    latinTitle: true,
  },
  ja: {
    code: 'ja',
    name: 'Japanese',
    languageTokens: ['japanese', '日本語', 'にほんご', '日语', '日語'],
    learningTerms: [
      'learn',
      'learning',
      'lesson',
      'lessons',
      'teach',
      'teacher',
      'speak',
      'speaking',
      'conversation',
      'grammar',
      'vocabulary',
      'pronunciation',
      'course',
      'class',
      'practice',
      'language',
      '日本語',
      'にほんご',
      '日语',
      '日語',
      '勉強',
      '学習',
      'レッスン',
      '会話',
      '文法',
      '単語',
      '発音',
      '講座',
      '教室',
      '話す',
      '学ぶ',
      '学べる',
    ],
    vlogQueries: ['毎日vlog', '一日の過ごし方', 'モーニングルーティン', 'vlog 日本語'],
    hl: 'ja',
    gl: 'JP',
    latinTitle: false,
  },
  ko: {
    code: 'ko',
    name: 'Korean',
    languageTokens: ['korean', '한국어', '한국말', '韩语', '韓語'],
    learningTerms: [
      'learn',
      'learning',
      'lesson',
      'lessons',
      'teach',
      'teacher',
      'speak',
      'speaking',
      'conversation',
      'grammar',
      'vocabulary',
      'pronunciation',
      'course',
      'class',
      'practice',
      'language',
      '한국어',
      '한국말',
      '韩语',
      '韓語',
      '공부',
      '배우',
      '레슨',
      '수업',
      '회화',
      '문법',
      '단어',
      '발음',
      '강의',
      '말하기',
    ],
    vlogQueries: ['일상 vlog', '브이로그', '하루 루틴', 'vlog 한국어'],
    hl: 'ko',
    gl: 'KR',
    latinTitle: false,
  },
};

export type Category = {
  id: string;
  label: string;
  queries: string[];
  keywords?: string[];
  keywordGroups?: string[][];
  excludeNonLatinTitle?: boolean;
  allowKeywordFallback?: boolean;
};

export type CategoryBlueprint = Omit<
  Category,
  'queries' | 'keywordGroups' | 'excludeNonLatinTitle' | 'allowKeywordFallback'
> & {
  queries: string[];
};

export const CATEGORY_BLUEPRINTS: CategoryBlueprint[] = [
  {
    id: 'all',
    label: '全部',
    queries: ['{lang} learning', 'learn {lang}', '{lang} lessons', '{lang} speaking practice'],
  },
  {
    id: 'vlog',
    label: 'Vlog',
    queries: [
      '{lang} vlog',
      'daily vlog in {lang}',
      '{lang} speaking vlog',
      '{lang} lifestyle vlog',
    ],
    keywords: ['vlog', 'vlogger', 'daily life', 'lifestyle'],
  },
  {
    id: 'animation',
    label: '动画',
    queries: [
      '{lang} animation',
      'animated stories in {lang}',
      'learn {lang} with cartoons',
      '{lang} cartoon',
    ],
    keywords: ['animat', 'cartoon', 'toon', 'animation'],
  },
  {
    id: 'music',
    label: '音乐',
    queries: [
      '{lang} songs',
      '{lang} music with lyrics',
      'learn {lang} with songs',
      'popular {lang} music',
    ],
    keywords: ['music', 'song', 'lyrics', 'singer', 'band', 'album', 'topic'],
  },
  {
    id: 'film',
    label: '影视',
    queries: [
      '{lang} movie clips',
      '{lang} film analysis',
      'learn {lang} with movies',
      '{lang} movie scenes',
    ],
    keywords: ['film', 'movie', 'cinema', 'trailer', 'series', 'tv show'],
  },
  {
    id: 'food',
    label: '美食',
    queries: [
      '{lang} food vlog',
      'cooking in {lang}',
      'easy recipes in {lang}',
      '{lang} cooking channel',
    ],
    keywords: ['food', 'cook', 'recipe', 'cuisine', 'baking', 'chef', 'kitchen'],
  },
  {
    id: 'travel',
    label: '旅行',
    queries: [
      '{lang} travel vlog',
      'travel in {lang}',
      '{lang} travel channel',
      'travel guide in {lang}',
    ],
    keywords: ['travel', 'trip', 'journey', 'destination', 'tour', 'backpack'],
  },
  {
    id: 'tech',
    label: '科技',
    queries: [
      '{lang} tech review',
      'technology in {lang}',
      'tech reviews in {lang}',
      '{lang} tech channel',
    ],
    keywords: ['tech', 'gadget', 'review', 'phone', 'computer', 'software', 'hardware'],
  },
  {
    id: 'ai',
    label: 'AI',
    queries: [
      'AI in {lang}',
      'artificial intelligence in {lang}',
      'AI news in {lang}',
      'learn AI in {lang}',
    ],
    keywords: ['ai', 'artificial intelligence', 'machine learning', 'chatgpt', 'llm'],
  },
  {
    id: 'science',
    label: '科学',
    queries: [
      'science in {lang}',
      '{lang} science',
      'science channels in {lang}',
      '{lang} science documentary',
    ],
    keywords: ['science', 'physics', 'chemistry', 'biology', 'space', 'astronomy'],
  },
  {
    id: 'education',
    label: '教育',
    queries: ['{lang} learning', 'learn {lang}', '{lang} lessons', '{lang} study tips'],
  },
  {
    id: 'psychology',
    label: '心理',
    queries: [
      'psychology in {lang}',
      '{lang} psychology',
      'psychology explained in {lang}',
      '{lang} psychology podcast',
    ],
    keywords: ['psychology', 'mind', 'mental', 'brain', 'behavior', 'therapy'],
  },
  {
    id: 'career',
    label: '职业',
    queries: [
      'career advice in {lang}',
      '{lang} career advice',
      'career tips in {lang}',
      '{lang} productivity',
    ],
    keywords: ['career', 'job', 'work', 'productivity', 'business', 'interview'],
  },
  {
    id: 'art',
    label: '艺术',
    queries: [
      'art in {lang}',
      'drawing tutorial in {lang}',
      '{lang} art channel',
      'painting tutorial in {lang}',
    ],
    keywords: ['art', 'drawing', 'paint', 'illustration', 'design', 'sketch'],
  },
  {
    id: 'history',
    label: '历史',
    queries: [
      'history in {lang}',
      '{lang} history documentary',
      'history explained in {lang}',
      '{lang} history channel',
    ],
    keywords: ['history', 'historical', 'ancient', 'war', 'civilization'],
  },
  {
    id: 'sports',
    label: '运动',
    queries: [
      'sports in {lang}',
      '{lang} sports',
      'sports news in {lang}',
      '{lang} football analysis',
    ],
    keywords: ['sport', 'football', 'basketball', 'soccer', 'tennis', 'fitness', 'workout', 'run'],
  },
  {
    id: 'health',
    label: '健康',
    queries: [
      'health in {lang}',
      '{lang} health',
      'health tips in {lang}',
      '{lang} fitness channel',
    ],
    keywords: ['health', 'fitness', 'wellness', 'diet', 'nutrition', 'medical', 'doctor'],
  },
  {
    id: 'news',
    label: '新闻',
    queries: [
      '{lang} news',
      'world news in {lang}',
      '{lang} news channel',
      'news in simple {lang}',
    ],
    keywords: ['news', 'politics', 'world', 'report', 'breaking'],
  },
  {
    id: 'interview',
    label: '访谈',
    queries: [
      'interview in {lang}',
      '{lang} interview',
      '{lang} podcast interview',
      'celebrity interview in {lang}',
    ],
    keywords: ['interview', 'podcast', 'conversation', 'talk'],
  },
  {
    id: 'speech',
    label: '演讲',
    queries: [
      '{lang} speech',
      'speeches in {lang}',
      '{lang} motivational speech',
      'TED talks in {lang}',
    ],
    keywords: ['speech', 'talk', 'ted', 'motivation', 'keynote'],
  },
  {
    id: 'entertainment',
    label: '娱乐',
    queries: [
      '{lang} entertainment',
      'entertainment news in {lang}',
      '{lang} celebrity interview',
      '{lang} talk show',
    ],
    keywords: ['entertainment', 'celebrity', 'movie', 'music', 'comedy', 'show', 'tv'],
  },
  {
    id: 'gaming',
    label: '游戏',
    queries: ['{lang} gaming', 'gaming in {lang}', '{lang} gameplay', '{lang} gaming channel'],
    keywords: [
      'game',
      'gaming',
      'gameplay',
      'minecraft',
      'fortnite',
      'esports',
      'playstation',
      'xbox',
    ],
  },
];

export function profileFor(learningLang: string): LanguageProfile {
  return LANGUAGE_PROFILES[learningLang] ?? LANGUAGE_PROFILES.en;
}

export function buildCategories(learningLang: string): Category[] {
  const profile = profileFor(learningLang);
  return CATEGORY_BLUEPRINTS.map((item) => {
    const languageLearning = item.id === 'all' || item.id === 'education';
    const queries =
      item.id === 'vlog'
        ? profile.vlogQueries
        : item.queries.map((query) => query.replace(/\{lang\}/g, profile.name));
    return {
      ...item,
      queries,
      // All / education must match both the target language and learning
      // terms; other categories rely on query + locale context only.
      keywords: languageLearning ? item.keywords : undefined,
      keywordGroups: languageLearning ? [profile.languageTokens, profile.learningTerms] : undefined,
      excludeNonLatinTitle: profile.latinTitle,
      allowKeywordFallback: languageLearning && profile.code !== 'en',
    };
  });
}
