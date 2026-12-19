/** F-24：界面语言基础字典（zh-CN / zh-TW / en-US）与纯翻译函数。 */

export type InterfaceLang = 'zh-CN' | 'zh-TW' | 'en-US';

export const INTERFACE_LANGUAGES: { code: InterfaceLang; label: string; native: string }[] = [
  { code: 'zh-CN', label: '简体中文', native: '中文（中国）' },
  { code: 'zh-TW', label: '繁體中文', native: '中文（台灣）' },
  { code: 'en-US', label: 'English', native: 'English (US)' },
];

export function normalizeInterfaceLang(value: unknown): InterfaceLang {
  return INTERFACE_LANGUAGES.some((item) => item.code === value)
    ? (value as InterfaceLang)
    : 'zh-CN';
}

type Dict = Record<string, string>;

const ZH_CN: Dict = {
  'tab.videos': '视频',
  'tab.podcast': '播客',
  'tab.learning': '学习',
  'tab.me': '我的',
  'settings.language.title': '语言',
  'settings.language.subtitle': '学习语言、翻译语言与界面语言',
  'settings.language.learning': '学习中',
  'settings.language.target': '翻译语言',
  'settings.language.interface': '界面语言',
  'settings.language.chooseLearning': '选择学习语言',
  'settings.language.chooseTarget': '选择翻译语言',
  'settings.language.chooseInterface': '选择界面语言',
  'settings.language.explainer': '学习语言用于选择 YouTube 字幕轨道；翻译语言是字幕译成的目标语言。界面语言会切换底部导航与新增功能的界面文案。',
  'studyPlan.title': '学习计划',
  'studyPlan.subtitle': '每日目标与本地提醒',
  'studyPlan.today': '今日目标',
  'studyPlan.words': '收藏生词',
  'studyPlan.sentences': '收藏句子',
  'studyPlan.dailyWords': '每天收藏生词',
  'studyPlan.dailySentences': '每天收藏句子',
  'studyPlan.reminderSection': '本地提醒',
  'studyPlan.reminderTitle': '每日学习提醒',
  'studyPlan.reminderTime': '提醒时间',
  'studyPlan.saveTime': '保存时间',
  'studyPlan.completed': '已完成',
  'studyPlan.dailyGoals': '每日目标',
  'studyPlan.scheduled': '已排定 · 下次提醒 {time}',
  'studyPlan.waitingPermission': '等待系统通知权限',
  'studyPlan.reminderHint': '开启后每天定时提醒复习生词与句子',
  'studyPlan.badTime': '时间格式应为 HH:MM，例如 20:00',
  'studyPlan.scheduledToast': '已设置每天 {time} 提醒',
  'studyPlan.disabledToast': '已关闭每日提醒',
  'studyPlan.deniedToast': '通知权限被拒绝，请到系统设置中允许 Kissly 发送通知',
  'studyPlan.failedToast': '无法设置提醒：{message}',
  'studyPlan.needWords': '收藏 {count} 个生词',
  'studyPlan.needSentences': '收藏 {count} 个句子',
  'studyPlan.remaining': '今天还差：{items}',
  'studyPlan.copySeparator': '、',
  'studyPlan.doneCopy': '今日学习目标已完成，继续保持！',
};

const ZH_TW: Dict = {
  'tab.videos': '影片',
  'tab.podcast': '播客',
  'tab.learning': '學習',
  'tab.me': '我的',
  'settings.language.title': '語言',
  'settings.language.subtitle': '學習語言、翻譯語言與介面語言',
  'settings.language.learning': '學習中',
  'settings.language.target': '翻譯語言',
  'settings.language.interface': '介面語言',
  'settings.language.chooseLearning': '選擇學習語言',
  'settings.language.chooseTarget': '選擇翻譯語言',
  'settings.language.chooseInterface': '選擇介面語言',
  'settings.language.explainer': '學習語言用於選擇 YouTube 字幕軌道；翻譯語言是字幕譯成的目標語言。介面語言會切換底部導覽與新增功能的介面文案。',
  'studyPlan.title': '學習計畫',
  'studyPlan.subtitle': '每日目標與本機提醒',
  'studyPlan.today': '今日目標',
  'studyPlan.words': '收藏生詞',
  'studyPlan.sentences': '收藏句子',
  'studyPlan.dailyWords': '每天收藏生詞',
  'studyPlan.dailySentences': '每天收藏句子',
  'studyPlan.reminderSection': '本機提醒',
  'studyPlan.reminderTitle': '每日學習提醒',
  'studyPlan.reminderTime': '提醒時間',
  'studyPlan.saveTime': '儲存時間',
  'studyPlan.completed': '已完成',
  'studyPlan.dailyGoals': '每日目標',
  'studyPlan.scheduled': '已排定 · 下次提醒 {time}',
  'studyPlan.waitingPermission': '等待系統通知權限',
  'studyPlan.reminderHint': '開啟後每天定時提醒複習生詞與句子',
  'studyPlan.badTime': '時間格式應為 HH:MM，例如 20:00',
  'studyPlan.scheduledToast': '已設定每天 {time} 提醒',
  'studyPlan.disabledToast': '已關閉每日提醒',
  'studyPlan.deniedToast': '通知權限被拒絕，請到系統設定中允許 Kissly 發送通知',
  'studyPlan.failedToast': '無法設定提醒：{message}',
  'studyPlan.needWords': '收藏 {count} 個生詞',
  'studyPlan.needSentences': '收藏 {count} 個句子',
  'studyPlan.remaining': '今天還差：{items}',
  'studyPlan.copySeparator': '、',
  'studyPlan.doneCopy': '今日學習目標已完成，繼續保持！',
};

const EN_US: Dict = {
  'tab.videos': 'Videos',
  'tab.podcast': 'Podcast',
  'tab.learning': 'Learning',
  'tab.me': 'Me',
  'settings.language.title': 'Language',
  'settings.language.subtitle': 'Learning, translation and interface language',
  'settings.language.learning': 'Learning',
  'settings.language.target': 'Translation',
  'settings.language.interface': 'Interface',
  'settings.language.chooseLearning': 'Choose learning language',
  'settings.language.chooseTarget': 'Choose translation language',
  'settings.language.chooseInterface': 'Choose interface language',
  'settings.language.explainer': 'Learning language selects the YouTube caption track; translation language is the target for subtitles. Interface language switches the bottom tabs and newer feature screens.',
  'studyPlan.title': 'Study Plan',
  'studyPlan.subtitle': 'Daily goals and local reminders',
  'studyPlan.today': 'Today',
  'studyPlan.words': 'Saved words',
  'studyPlan.sentences': 'Saved sentences',
  'studyPlan.dailyWords': 'Words per day',
  'studyPlan.dailySentences': 'Sentences per day',
  'studyPlan.reminderSection': 'Reminder',
  'studyPlan.reminderTitle': 'Daily study reminder',
  'studyPlan.reminderTime': 'Time',
  'studyPlan.saveTime': 'Save time',
  'studyPlan.completed': 'Completed',
  'studyPlan.dailyGoals': 'Daily goals',
  'studyPlan.scheduled': 'Scheduled · Next reminder {time}',
  'studyPlan.waitingPermission': 'Waiting for notification permission',
  'studyPlan.reminderHint': 'Get a daily reminder to review saved words and sentences',
  'studyPlan.badTime': 'Use HH:MM format, for example 20:00',
  'studyPlan.scheduledToast': 'Daily reminder set for {time}',
  'studyPlan.disabledToast': 'Daily reminder turned off',
  'studyPlan.deniedToast': 'Notification permission denied. Allow Kissly notifications in system settings.',
  'studyPlan.failedToast': 'Could not set reminder: {message}',
  'studyPlan.needWords': 'Save {count} word(s)',
  'studyPlan.needSentences': 'Save {count} sentence(s)',
  'studyPlan.remaining': 'Left today: {items}',
  'studyPlan.copySeparator': ', ',
  'studyPlan.doneCopy': 'Today\'s goal is complete. Keep it up!',
};

const DICTS: Record<InterfaceLang, Dict> = {
  'zh-CN': ZH_CN,
  'zh-TW': ZH_TW,
  'en-US': EN_US,
};

export function t(lang: string, key: string, fallback?: string): string {
  const normalized = normalizeInterfaceLang(lang);
  return DICTS[normalized][key] ?? ZH_CN[key] ?? fallback ?? key;
}

export function createTranslator(lang: string): (key: string, fallback?: string) => string {
  const normalized = normalizeInterfaceLang(lang);
  return (key, fallback) => t(normalized, key, fallback);
}