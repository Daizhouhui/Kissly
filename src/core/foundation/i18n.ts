export type InterfaceLang = 'zh-CN' | 'zh-TW' | 'en-US';

/** 缺键时回退到的默认语言（简体中文源字典）。 */
const DEFAULT_LANG: InterfaceLang = 'zh-CN';

export const INTERFACE_LANGUAGES: ReadonlyArray<{
  code: InterfaceLang;
  label: string;
  native: string;
}> = [
  { code: 'zh-CN', label: '简体中文', native: '中文（中国）' },
  { code: 'zh-TW', label: '繁體中文', native: '中文（台灣）' },
  { code: 'en-US', label: 'English', native: 'English (US)' },
];

export function normalizeInterfaceLang(value: unknown): InterfaceLang {
  return INTERFACE_LANGUAGES.some((item) => item.code === value)
    ? (value as InterfaceLang)
    : 'zh-CN';
}

const ZH_CN = {
  'common.cancel': '取消',
  'common.confirm': '确认',
  'common.save': '保存',
  'common.retry': '重试',
  'common.reset': '恢复默认',
  'common.loading': '加载中…',
  'common.empty': '暂无内容',
  'common.search': '搜索设置',
  'common.error': '出错了',
  'errors.network': '网络不可用或超时，请检查网络后重试',
  'errors.parse': '数据格式异常，无法读取',
  'errors.storage': '本地存储读写失败',
  'errors.auth': '需要授权或凭据无效，请到设置中检查',
  'errors.cancelled': '操作已取消',
  'errors.unknown': '出了点问题，请稍后重试',
  'library.unknownChannel': '未知频道',
  'settings.section.general': '通用',
  'settings.section.languages': '语言',
  'settings.section.translation': '翻译',
  'settings.section.subtitle': '字幕样式',
  'settings.section.appearance': '外观',
  'settings.section.playback': '播放',
  'settings.section.voice': '朗读',
  'settings.section.learning': '学习',
  'settings.section.sync': '同步',
  'settings.section.advanced': '高级',
  'settings.section.internal': '内部',
  'settings.sourceLang.label': '原文语言',
  'settings.targetLang.label': '翻译语言',
  'settings.learningLang.label': '学习语言',
  'settings.interfaceLang.label': '界面语言',
  'settings.provider.label': '翻译引擎',
  'settings.autoFallbackDeepSeek.label': '付费引擎兜底',
  'settings.autoFreeOrder.label': '免费引擎顺序',
  'settings.autoPaidOrder.label': '付费引擎顺序',
  'settings.translateTitles.label': '翻译视频标题',
  'settings.titleTranslationMode.label': '标题翻译模式',
  'settings.defaultTab.label': '默认标签页',
  'settings.discoverLayout.label': '首页布局',
  'settings.theme.label': '主题',
  'settings.themeAccent.label': '主题强调色',
  'settings.bgStyle.label': '背景风格',
  'settings.keepAwake.label': '播放时保持常亮',
  'settings.speechRate.label': '朗读语速',
  'settings.speechPitch.label': '朗读音调',
  'settings.speechAccent.label': '朗读口音',
  'settings.playerQualityPref.label': '视频画质',
  'settings.designVersion.label': '设置数据版本',
  'settings.updateUsePreview.label': '检查预发布更新',
  'settings.showExplainerCopy.label': '显示说明文案',
  'settings.showChannelNickname.label': '显示频道昵称',
  'settings.showTranslationBadge.label': '显示翻译引擎标识',
  'settings.karaokeHighlight.label': '逐词高亮',
  'settings.vocabularyHighlight.label': '高亮生词',
  'settings.playerGestures.label': '播放器手势',
  'settings.dailyWordGoal.label': '每日生词目标',
  'settings.dailySentenceGoal.label': '每日句子目标',
  'settings.dailyReminderEnabled.label': '每日学习提醒',
  'settings.dailyReminderTime.label': '提醒时间',
  'settings.subtitle.label': '字幕偏好',
  'settings.customSubtitleTemplates.label': '自定义字幕模板',
  'settings.webdav.label': 'WebDAV 同步',
  'settings.deepseekModel.label': 'DeepSeek 模型',
  'settings.deepseekThinking.label': 'DeepSeek 思考模式',
  'settings.siliconflowModel.label': 'SiliconFlow 模型',
  'settings.openrouterModel.label': 'OpenRouter 模型',
  'settings.openaiProfiles.label': 'OpenAI 兼容端点',
  'settings.openaiProfileId.label': '当前 OpenAI 端点',
  'settings.requestTimeoutMs.label': '请求超时',
  'settings.wordAiDetailConfirmed.label': 'AI 详解付费确认',
  'settings.paidFallbackConfirmed.label': '付费兜底确认',
  'lang.native.zh-CN': '简体中文',
  'lang.native.zh-TW': '繁體中文',
  'lang.native.en': 'English',
  'lang.native.ja': '日本語',
  'lang.native.ko': '한국어',
  'lang.native.es': 'Español',
  'lang.native.fr': 'Français',
  'lang.native.de': 'Deutsch',
  'settings.openaiProfile.default': 'OpenAI 兼容',
  'settings.openaiProfile.numbered': 'OpenAI 兼容 {index}',
  'settings.subtitleTemplate.custom': '自定义模板 {index}',
  'cache.cat.captions': '字幕与翻译',
  'cache.cat.ai-seg': 'AI 断句',
  'cache.cat.feed': '首页与订阅流',
  'cache.cat.video-meta': '视频信息',
  'cache.cat.title-cache': '标题翻译',
  'cache.cat.words': '查词缓存',
  'stats.weekday0': '日',
  'stats.weekday1': '一',
  'stats.weekday2': '二',
  'stats.weekday3': '三',
  'stats.weekday4': '四',
  'stats.weekday5': '五',
  'stats.weekday6': '六',
  'category.all': '全部',
  'category.vlog': 'Vlog',
  'category.animation': '动画',
  'category.music': '音乐',
  'category.film': '影视',
  'category.food': '美食',
  'category.travel': '旅行',
  'category.tech': '科技',
  'category.ai': 'AI',
  'category.science': '科学',
  'category.education': '教育',
  'category.psychology': '心理',
  'category.career': '职业',
  'category.art': '艺术',
  'category.history': '历史',
  'category.sports': '运动',
  'category.health': '健康',
  'category.news': '新闻',
  'category.interview': '访谈',
  'category.speech': '演讲',
  'category.entertainment': '娱乐',
  'category.gaming': '游戏',
} as const;

export type TranslationKey = keyof typeof ZH_CN;

const ZH_TW: Record<TranslationKey, string> = {
  'common.cancel': '取消',
  'common.confirm': '確認',
  'common.save': '儲存',
  'common.retry': '重試',
  'common.reset': '恢復預設',
  'common.loading': '載入中…',
  'common.empty': '暫無內容',
  'common.search': '搜尋設定',
  'common.error': '出錯了',
  'errors.network': '網路不可用或超時，請檢查網路后重試',
  'errors.parse': '資料格式異常，無法讀取',
  'errors.storage': '本地儲存讀寫失敗',
  'errors.auth': '需要授權或憑據無效，請到設定中檢查',
  'errors.cancelled': '操作已取消',
  'errors.unknown': '出了點問題，請稍后重試',
  'library.unknownChannel': '未知頻道',
  'settings.section.general': '一般',
  'settings.section.languages': '語言',
  'settings.section.translation': '翻譯',
  'settings.section.subtitle': '字幕樣式',
  'settings.section.appearance': '外觀',
  'settings.section.playback': '播放',
  'settings.section.voice': '朗讀',
  'settings.section.learning': '學習',
  'settings.section.sync': '同步',
  'settings.section.advanced': '進階',
  'settings.section.internal': '內部',
  'settings.sourceLang.label': '原文語言',
  'settings.targetLang.label': '翻譯語言',
  'settings.learningLang.label': '學習語言',
  'settings.interfaceLang.label': '介面語言',
  'settings.provider.label': '翻譯引擎',
  'settings.autoFallbackDeepSeek.label': '付費引擎備援',
  'settings.autoFreeOrder.label': '免費引擎順序',
  'settings.autoPaidOrder.label': '付費引擎順序',
  'settings.translateTitles.label': '翻譯影片標題',
  'settings.titleTranslationMode.label': '標題翻譯模式',
  'settings.defaultTab.label': '預設分頁',
  'settings.discoverLayout.label': '首頁版面',
  'settings.theme.label': '主題',
  'settings.themeAccent.label': '主題強調色',
  'settings.bgStyle.label': '背景風格',
  'settings.keepAwake.label': '播放時保持常亮',
  'settings.speechRate.label': '朗讀語速',
  'settings.speechPitch.label': '朗讀音調',
  'settings.speechAccent.label': '朗讀口音',
  'settings.playerQualityPref.label': '影片畫質',
  'settings.designVersion.label': '設定資料版本',
  'settings.updateUsePreview.label': '檢查預發布更新',
  'settings.showExplainerCopy.label': '顯示說明文字',
  'settings.showChannelNickname.label': '顯示頻道暱稱',
  'settings.showTranslationBadge.label': '顯示翻譯引擎標識',
  'settings.karaokeHighlight.label': '逐詞高亮',
  'settings.vocabularyHighlight.label': '高亮生詞',
  'settings.playerGestures.label': '播放器手勢',
  'settings.dailyWordGoal.label': '每日生詞目標',
  'settings.dailySentenceGoal.label': '每日句子目標',
  'settings.dailyReminderEnabled.label': '每日學習提醒',
  'settings.dailyReminderTime.label': '提醒時間',
  'settings.subtitle.label': '字幕偏好',
  'settings.customSubtitleTemplates.label': '自訂字幕模板',
  'settings.webdav.label': 'WebDAV 同步',
  'settings.deepseekModel.label': 'DeepSeek 模型',
  'settings.deepseekThinking.label': 'DeepSeek 思考模式',
  'settings.siliconflowModel.label': 'SiliconFlow 模型',
  'settings.openrouterModel.label': 'OpenRouter 模型',
  'settings.openaiProfiles.label': 'OpenAI 相容端點',
  'settings.openaiProfileId.label': '目前 OpenAI 端點',
  'settings.requestTimeoutMs.label': '請求逾時',
  'settings.wordAiDetailConfirmed.label': 'AI 詳解付費確認',
  'settings.paidFallbackConfirmed.label': '付費備援確認',
  'lang.native.zh-CN': '简体中文',
  'lang.native.zh-TW': '繁體中文',
  'lang.native.en': 'English',
  'lang.native.ja': '日本語',
  'lang.native.ko': '한국어',
  'lang.native.es': 'Español',
  'lang.native.fr': 'Français',
  'lang.native.de': 'Deutsch',
  'settings.openaiProfile.default': 'OpenAI 相容',
  'settings.openaiProfile.numbered': 'OpenAI 相容 {index}',
  'settings.subtitleTemplate.custom': '自定義模板 {index}',
  'cache.cat.captions': '字幕與翻譯',
  'cache.cat.ai-seg': 'AI 斷句',
  'cache.cat.feed': '首頁與訂閱流',
  'cache.cat.video-meta': '影片資訊',
  'cache.cat.title-cache': '標題翻譯',
  'cache.cat.words': '查詞快取',
  'stats.weekday0': '日',
  'stats.weekday1': '一',
  'stats.weekday2': '二',
  'stats.weekday3': '三',
  'stats.weekday4': '四',
  'stats.weekday5': '五',
  'stats.weekday6': '六',
  'category.all': '全部',
  'category.vlog': 'Vlog',
  'category.animation': '動畫',
  'category.music': '音樂',
  'category.film': '影視',
  'category.food': '美食',
  'category.travel': '旅行',
  'category.tech': '科技',
  'category.ai': 'AI',
  'category.science': '科學',
  'category.education': '教育',
  'category.psychology': '心理',
  'category.career': '職業',
  'category.art': '藝術',
  'category.history': '歷史',
  'category.sports': '運動',
  'category.health': '健康',
  'category.news': '新聞',
  'category.interview': '訪談',
  'category.speech': '演講',
  'category.entertainment': '娛樂',
  'category.gaming': '遊戲',
};

const EN_US: Record<TranslationKey, string> = {
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.save': 'Save',
  'common.retry': 'Retry',
  'common.reset': 'Reset to defaults',
  'common.loading': 'Loading…',
  'common.empty': 'Nothing here',
  'common.search': 'Search settings',
  'common.error': 'Something went wrong',
  'errors.network': 'Network unavailable or timed out; check your connection and retry',
  'errors.parse': 'Unexpected data format; could not read',
  'errors.storage': 'Local storage read/write failed',
  'errors.auth': 'Authorization required or credentials invalid; check settings',
  'errors.cancelled': 'Action cancelled',
  'errors.unknown': 'Something went wrong; please try again later',
  'library.unknownChannel': 'Unknown channel',
  'settings.section.general': 'General',
  'settings.section.languages': 'Languages',
  'settings.section.translation': 'Translation',
  'settings.section.subtitle': 'Subtitles',
  'settings.section.appearance': 'Appearance',
  'settings.section.playback': 'Playback',
  'settings.section.voice': 'Voice',
  'settings.section.learning': 'Learning',
  'settings.section.sync': 'Sync',
  'settings.section.advanced': 'Advanced',
  'settings.section.internal': 'Internal',
  'settings.sourceLang.label': 'Original language',
  'settings.targetLang.label': 'Translation language',
  'settings.learningLang.label': 'Learning language',
  'settings.interfaceLang.label': 'Interface language',
  'settings.provider.label': 'Translation engine',
  'settings.autoFallbackDeepSeek.label': 'Paid engine fallback',
  'settings.autoFreeOrder.label': 'Free engine order',
  'settings.autoPaidOrder.label': 'Paid engine order',
  'settings.translateTitles.label': 'Translate video titles',
  'settings.titleTranslationMode.label': 'Title translation mode',
  'settings.defaultTab.label': 'Default tab',
  'settings.discoverLayout.label': 'Home layout',
  'settings.theme.label': 'Theme',
  'settings.themeAccent.label': 'Accent color',
  'settings.bgStyle.label': 'Background style',
  'settings.keepAwake.label': 'Keep screen awake',
  'settings.speechRate.label': 'Speech rate',
  'settings.speechPitch.label': 'Speech pitch',
  'settings.speechAccent.label': 'Speech accent',
  'settings.playerQualityPref.label': 'Video quality',
  'settings.designVersion.label': 'Settings data version',
  'settings.updateUsePreview.label': 'Preview updates',
  'settings.showExplainerCopy.label': 'Show explainer copy',
  'settings.showChannelNickname.label': 'Show channel nickname',
  'settings.showTranslationBadge.label': 'Show translation badge',
  'settings.karaokeHighlight.label': 'Word highlighting',
  'settings.vocabularyHighlight.label': 'Highlight vocabulary',
  'settings.playerGestures.label': 'Player gestures',
  'settings.dailyWordGoal.label': 'Daily word goal',
  'settings.dailySentenceGoal.label': 'Daily sentence goal',
  'settings.dailyReminderEnabled.label': 'Daily reminder',
  'settings.dailyReminderTime.label': 'Reminder time',
  'settings.subtitle.label': 'Subtitle preferences',
  'settings.customSubtitleTemplates.label': 'Custom subtitle templates',
  'settings.webdav.label': 'WebDAV sync',
  'settings.deepseekModel.label': 'DeepSeek model',
  'settings.deepseekThinking.label': 'DeepSeek thinking mode',
  'settings.siliconflowModel.label': 'SiliconFlow model',
  'settings.openrouterModel.label': 'OpenRouter model',
  'settings.openaiProfiles.label': 'OpenAI-compatible endpoints',
  'settings.openaiProfileId.label': 'Active OpenAI endpoint',
  'settings.requestTimeoutMs.label': 'Request timeout',
  'settings.wordAiDetailConfirmed.label': 'AI detail paid confirmation',
  'settings.paidFallbackConfirmed.label': 'Paid fallback confirmation',
  'lang.native.zh-CN': '简体中文',
  'lang.native.zh-TW': '繁體中文',
  'lang.native.en': 'English',
  'lang.native.ja': '日本語',
  'lang.native.ko': '한국어',
  'lang.native.es': 'Español',
  'lang.native.fr': 'Français',
  'lang.native.de': 'Deutsch',
  'settings.openaiProfile.default': 'OpenAI Compatible',
  'settings.openaiProfile.numbered': 'OpenAI Compatible {index}',
  'settings.subtitleTemplate.custom': 'Custom Template {index}',
  'cache.cat.captions': 'Captions & translation',
  'cache.cat.ai-seg': 'AI segmentation',
  'cache.cat.feed': 'Home & subscription feeds',
  'cache.cat.video-meta': 'Video info',
  'cache.cat.title-cache': 'Title translation',
  'cache.cat.words': 'Word lookup cache',
  'stats.weekday0': 'Sun',
  'stats.weekday1': 'Mon',
  'stats.weekday2': 'Tue',
  'stats.weekday3': 'Wed',
  'stats.weekday4': 'Thu',
  'stats.weekday5': 'Fri',
  'stats.weekday6': 'Sat',
  'category.all': 'All',
  'category.vlog': 'Vlog',
  'category.animation': 'Animation',
  'category.music': 'Music',
  'category.film': 'Film & TV',
  'category.food': 'Food',
  'category.travel': 'Travel',
  'category.tech': 'Tech',
  'category.ai': 'AI',
  'category.science': 'Science',
  'category.education': 'Education',
  'category.psychology': 'Psychology',
  'category.career': 'Career',
  'category.art': 'Art',
  'category.history': 'History',
  'category.sports': 'Sports',
  'category.health': 'Health',
  'category.news': 'News',
  'category.interview': 'Interviews',
  'category.speech': 'Talks',
  'category.entertainment': 'Entertainment',
  'category.gaming': 'Gaming',
};

export type MessageCatalog = Record<InterfaceLang, Record<TranslationKey, string>>;

export const CORE_MESSAGES: MessageCatalog = {
  'zh-CN': ZH_CN,
  'zh-TW': ZH_TW,
  'en-US': EN_US,
};

export type InterpolationVars = Record<string, string | number>;

export function interpolate(template: string, vars?: InterpolationVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] === undefined ? match : String(vars[name]),
  );
}

/** 缺键回退路径：fallback-lang 表示当前语言缺键、已回退默认语言；absent 表示默认语言也没有。 */
export type MissingKeyFallback = 'fallback-lang' | 'absent';

export interface MissingKeyReport {
  lang: InterfaceLang;
  key: string;
  fallback: MissingKeyFallback;
  resolvedTo: string;
}

const MISSING_KEY_RING_CAPACITY = 50;
const missingKeyRing: MissingKeyReport[] = [];
const missingKeyListeners = new Set<(report: MissingKeyReport) => void>();

export function reportMissingKey(report: MissingKeyReport): void {
  missingKeyRing.push(report);
  if (missingKeyRing.length > MISSING_KEY_RING_CAPACITY) missingKeyRing.shift();
  for (const listener of missingKeyListeners) {
    try {
      listener(report);
    } catch {
      // 诊断回调自身失败不得影响翻译结果。
    }
  }
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn('[i18n] missing translation key', report);
  }
}

/** 订阅缺键诊断；返回取消订阅函数。 */
export function subscribeMissingKey(listener: (report: MissingKeyReport) => void): () => void {
  missingKeyListeners.add(listener);
  return () => {
    missingKeyListeners.delete(listener);
  };
}

/** 取出并清空本轮缺键诊断快照（测试/排查用），避免静默丢失去向。 */
export function takeMissingKeyReports(): MissingKeyReport[] {
  const snapshot = [...missingKeyRing];
  missingKeyRing.length = 0;
  return snapshot;
}

export type I18n = {
  readonly language: InterfaceLang;
  setLanguage(value: unknown): InterfaceLang;
  t(key: TranslationKey, vars?: InterpolationVars): string;
  scope(prefix: string): {
    t(key: TranslationKey, vars?: InterpolationVars): string;
  };
  subscribe(listener: (language: InterfaceLang) => void): () => void;
};

export function translate(
  catalog: MessageCatalog,
  lang: InterfaceLang,
  key: TranslationKey,
  vars?: InterpolationVars,
): string {
  const current = catalog[lang][key];
  if (current !== undefined) return interpolate(current, vars);
  const fallback = catalog[DEFAULT_LANG][key];
  if (fallback !== undefined) {
    reportMissingKey({ lang, key, fallback: 'fallback-lang', resolvedTo: fallback });
    return interpolate(fallback, vars);
  }
  reportMissingKey({ lang, key, fallback: 'absent', resolvedTo: '' });
  return '';
}

export function createI18n(
  initialLanguage: InterfaceLang = 'zh-CN',
  catalog: MessageCatalog = CORE_MESSAGES,
): I18n {
  let current = normalizeInterfaceLang(initialLanguage);
  const listeners = new Set<(language: InterfaceLang) => void>();

  const api: I18n = {
    get language() {
      return current;
    },
    setLanguage(value) {
      const next = normalizeInterfaceLang(value);
      if (next !== current) {
        current = next;
        for (const listener of listeners) listener(current);
      }
      return current;
    },
    t(key, vars) {
      return translate(catalog, current, key, vars);
    },
    scope(prefix) {
      return {
        t(key, vars) {
          const scoped = `${prefix}.${String(key)}` as TranslationKey;
          const resolved = scoped in catalog[current] ? scoped : key;
          return translate(catalog, current, resolved, vars);
        },
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return api;
}

export const i18n = createI18n();
