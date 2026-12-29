/** F-24：界面语言基础字典（zh-CN / zh-TW / en-US）与纯翻译函数。 */

import { reportMissingKey } from './foundation/i18n';
import { SOURCE_EN } from './i18n-source-en';
import { SOURCE_TW } from './i18n-source-tw';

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
  'studyPlan.today': '今日新增目标',
  'studyPlan.words': '今日新增生词',
  'studyPlan.sentences': '今日新增句子',
  'studyPlan.dailyWords': '每天新增生词',
  'studyPlan.dailySentences': '每天新增句子',
  'studyPlan.reminderSection': '本地提醒',
  'studyPlan.reminderTitle': '每日学习提醒',
  'studyPlan.reminderTime': '提醒时间',
  'studyPlan.saveTime': '保存时间',
  'studyPlan.completed': '已完成',
  'studyPlan.dailyGoals': '每日目标',
  'studyPlan.scheduled': '已排定 · 下次提醒 {time}',
  'studyPlan.waitingPermission': '等待系统通知权限',
  'studyPlan.reminderHint': '开启后每天定时提醒完成今日新增目标',
  'studyPlan.badTime': '时间格式应为 HH:MM，例如 20:00',
  'studyPlan.scheduledToast': '已设置每天 {time} 提醒',
  'studyPlan.disabledToast': '已关闭每日提醒',
  'studyPlan.deniedToast': '通知权限被拒绝，请到系统设置中允许 Kissly 发送通知',
  'studyPlan.failedToast': '无法设置提醒：{message}',
  'studyPlan.goalCard': '今日新增目标',
  'studyPlan.goalProgress': '今日新增生词 {words}/{wordGoal} · 今日新增句子 {sentences}/{sentenceGoal}',
  'studyPlan.needWords': '今日新增 {count} 个生词',
  'studyPlan.needSentences': '今日新增 {count} 个句子',
  'studyPlan.remaining': '今日目标还差：{items}',
  'studyPlan.copySeparator': '、',
  'studyPlan.doneCopy': '今日新增目标已完成，继续保持！',
  'studyPlan.reminderNotificationTitle': 'Kissly 每日学习',
  'studyPlan.reminderNotificationBody': '打开 Kissly，完成今日新增生词与句子收藏目标吧',
  'webdav.error.urlRequired': '请填写 WebDAV 地址',
  'webdav.error.usernameRequired': '请填写 WebDAV 用户名',
  'webdav.error.passwordRequired': '请填写 WebDAV 应用密码',
  'webdav.error.serverUrlRequired': '请填写 WebDAV 服务器地址',
  'webdav.error.urlInvalid': 'WebDAV 地址格式不正确，请输入以 https:// 开头的完整地址',
  'webdav.error.httpsRequiredStrict': 'WebDAV 地址必须使用 https://（明文 http 会暴露账号密码，仅本机回环地址可豁免）',
  'webdav.error.httpsRequired': 'WebDAV 地址必须使用 https://',
  'webdav.profile.defaultName': '自定义 WebDAV',
  'sync.provider.jianguoyun.userPlaceholder': '坚果云注册邮箱',
  'sync.provider.jianguoyun.passwordLabel': '应用密码',
  'sync.provider.jianguoyun.passwordPlaceholder': '第三方应用密码',
  'sync.provider.jianguoyun.helpLabel': '打开坚果云生成应用密码',
  'sync.provider.123pan.userPlaceholder': '123云盘账号',
  'sync.provider.123pan.passwordLabel': '应用密码',
  'sync.provider.123pan.passwordPlaceholder': '第三方挂载应用密码',
  'sync.provider.123pan.helpLabel': '打开 123 云盘生成挂载密码',
  'sync.provider.123pan.note': '在「第三方挂载」里生成应用密码，服务器地址保持 /webdav 路径。',
  'sync.provider.ctfile.userPlaceholder': '城通网盘账号',
  'sync.provider.ctfile.passwordLabel': '账号密码',
  'sync.provider.ctfile.passwordPlaceholder': '城通网盘登录密码',
  'sync.provider.ctfile.helpLabel': '打开城通网盘获取 WebDAV 信息',
  'sync.provider.ctfile.note': '城通 WebDAV 条款不支持同步/备份，地址也可能需要补全个人专属路径。',
  'sync.provider.koofr.userPlaceholder': 'Koofr 登录邮箱',
  'sync.provider.koofr.passwordLabel': '应用密码',
  'sync.provider.koofr.passwordPlaceholder': '应用专用密码',
  'sync.provider.koofr.helpLabel': '打开 Koofr 生成应用密码',
  'sync.provider.pcloud.userPlaceholder': 'pCloud 登录邮箱',
  'sync.provider.pcloud.passwordLabel': '账号密码',
  'sync.provider.pcloud.passwordPlaceholder': 'pCloud 登录密码',
  'sync.provider.pcloud.helpLabel': '查看 pCloud WebDAV 设置',
  'sync.provider.pcloud.note': '欧洲区账号请把地址改为 https://ewebdav.pcloud.com。',
  'sync.provider.infinicloud.userPlaceholder': 'InfiniCLOUD 用户 ID',
  'sync.provider.infinicloud.passwordLabel': '应用密码',
  'sync.provider.infinicloud.passwordPlaceholder': '外部应用连接密码',
  'sync.provider.infinicloud.helpLabel': '查看 InfiniCLOUD WebDAV 设置',
  'sync.provider.infinicloud.note': '每个账号的节点地址不同，请把「你的节点」替换为 My Page 显示的地址。',
  'cache.title': '缓存管理',
  'cache.subtitle': '按分类查看占用并单独清理，不影响用户数据',
  'cache.total': '可清理缓存总计',
  'cache.notCounted': '历史、收藏、生词本、设置与密钥不计入，图片缓存大小未单列',
  'cache.imageTitle': '图片缓存',
  'cache.imageSubtitle': '头像、视频封面、首页大图与播放页海报',
  'cache.imageClearTitle': '清理图片缓存？',
  'cache.imageClearBody': '会清除已缓存的头像、视频封面、首页大图与播放页海报，下次显示时会自动重新下载。不影响订阅、历史与设置。',
  'cache.imageCleared': '图片缓存已清理',
  'cache.clearAll': '清理全部缓存',
  'cache.clear': '清理',
  'cache.items': '{count} 项',
  'cache.cueUsage': '已缓存字幕 {lines} 条，预计节省 {calls} 次翻译调用',
  'cache.emptyCategory': '该分类暂无缓存',
  'cache.clearOneTitle': '清理「{label}」缓存？',
  'cache.clearOneBody': '只清理可自动重建的临时缓存，不影响历史、收藏、生词本和设置。',
  'cache.cancel': '取消',
  'cache.clearedOne': '已清理 {label}',
  'cache.noCache': '当前没有可清理的缓存',
  'cache.clearAllTitle': '清理全部缓存？',
  'cache.clearAllBody': '会清理字幕、AI 断句、订阅流、视频信息、标题翻译、查词等临时缓存，以及头像、封面、大图与海报图片缓存；之后打开视频时会自动重新获取。',
  'cache.clearAllConfirm': '全部清理',
  'cache.clearedAll': '缓存已全部清理',
  'cache.cat.captions': '字幕与翻译',
  'cache.cat.ai-seg': 'AI 断句',
  'cache.cat.feed': '首页与订阅流',
  'cache.cat.video-meta': '视频信息',
  'cache.cat.title-cache': '标题翻译',
  'cache.cat.words': '查词缓存',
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
  'studyPlan.today': '今日新增目標',
  'studyPlan.words': '今日新增生詞',
  'studyPlan.sentences': '今日新增句子',
  'studyPlan.dailyWords': '每天新增生詞',
  'studyPlan.dailySentences': '每天新增句子',
  'studyPlan.reminderSection': '本機提醒',
  'studyPlan.reminderTitle': '每日學習提醒',
  'studyPlan.reminderTime': '提醒時間',
  'studyPlan.saveTime': '儲存時間',
  'studyPlan.completed': '已完成',
  'studyPlan.dailyGoals': '每日目標',
  'studyPlan.scheduled': '已排定 · 下次提醒 {time}',
  'studyPlan.waitingPermission': '等待系統通知權限',
  'studyPlan.reminderHint': '開啟後每天定時提醒完成今日新增目標',
  'studyPlan.badTime': '時間格式應為 HH:MM，例如 20:00',
  'studyPlan.scheduledToast': '已設定每天 {time} 提醒',
  'studyPlan.disabledToast': '已關閉每日提醒',
  'studyPlan.deniedToast': '通知權限被拒絕，請到系統設定中允許 Kissly 發送通知',
  'studyPlan.failedToast': '無法設定提醒：{message}',
  'studyPlan.goalCard': '今日新增目標',
  'studyPlan.goalProgress': '今日新增生詞 {words}/{wordGoal} · 今日新增句子 {sentences}/{sentenceGoal}',
  'studyPlan.needWords': '今日新增 {count} 個生詞',
  'studyPlan.needSentences': '今日新增 {count} 個句子',
  'studyPlan.remaining': '今日目標還差：{items}',
  'studyPlan.copySeparator': '、',
  'studyPlan.doneCopy': '今日新增目標已完成，繼續保持！',
  'studyPlan.reminderNotificationTitle': 'Kissly 每日學習',
  'studyPlan.reminderNotificationBody': '開啟 Kissly，完成今日新增生詞與句子收藏目標吧',
  'webdav.error.urlRequired': '請填寫 WebDAV 地址',
  'webdav.error.usernameRequired': '請填寫 WebDAV 使用者名稱',
  'webdav.error.passwordRequired': '請填寫 WebDAV 應用密碼',
  'webdav.error.serverUrlRequired': '請填寫 WebDAV 伺服器地址',
  'webdav.error.urlInvalid': 'WebDAV 地址格式不正確，請輸入以 https:// 開頭的完整地址',
  'webdav.error.httpsRequiredStrict': 'WebDAV 地址必須使用 https://（明文 http 會暴露帳號密碼，僅本機迴環地址可豁免）',
  'webdav.error.httpsRequired': 'WebDAV 地址必須使用 https://',
  'webdav.profile.defaultName': '自訂 WebDAV',
  'sync.provider.jianguoyun.userPlaceholder': '坚果云註冊信箱',
  'sync.provider.jianguoyun.passwordLabel': '應用密碼',
  'sync.provider.jianguoyun.passwordPlaceholder': '第三方應用密碼',
  'sync.provider.jianguoyun.helpLabel': '打開坚果云生成應用密碼',
  'sync.provider.123pan.userPlaceholder': '123云盘帳號',
  'sync.provider.123pan.passwordLabel': '應用密碼',
  'sync.provider.123pan.passwordPlaceholder': '第三方掛載應用密碼',
  'sync.provider.123pan.helpLabel': '打開 123 云盘生成掛載密碼',
  'sync.provider.123pan.note': '在「第三方掛載」裡生成應用密碼，伺服器地址保留 /webdav 路徑。',
  'sync.provider.ctfile.userPlaceholder': '城通网盘帳號',
  'sync.provider.ctfile.passwordLabel': '帳號密碼',
  'sync.provider.ctfile.passwordPlaceholder': '城通网盘登入密碼',
  'sync.provider.ctfile.helpLabel': '打開城通网盘取得 WebDAV 資訊',
  'sync.provider.ctfile.note': '城通 WebDAV 條款不支援同步/備份，地址也可能需要補全個人專屬路徑。',
  'sync.provider.koofr.userPlaceholder': 'Koofr 登入信箱',
  'sync.provider.koofr.passwordLabel': '應用密碼',
  'sync.provider.koofr.passwordPlaceholder': '應用專用密碼',
  'sync.provider.koofr.helpLabel': '打開 Koofr 生成應用密碼',
  'sync.provider.pcloud.userPlaceholder': 'pCloud 登入信箱',
  'sync.provider.pcloud.passwordLabel': '帳號密碼',
  'sync.provider.pcloud.passwordPlaceholder': 'pCloud 登入密碼',
  'sync.provider.pcloud.helpLabel': '檢視 pCloud WebDAV 設定',
  'sync.provider.pcloud.note': '歐洲區帳號請把地址改為 https://ewebdav.pcloud.com。',
  'sync.provider.infinicloud.userPlaceholder': 'InfiniCLOUD 使用者 ID',
  'sync.provider.infinicloud.passwordLabel': '應用密碼',
  'sync.provider.infinicloud.passwordPlaceholder': '外部應用連線密碼',
  'sync.provider.infinicloud.helpLabel': '檢視 InfiniCLOUD WebDAV 設定',
  'sync.provider.infinicloud.note': '每個帳號的節點地址不同，請把「你的節點」取代為 My Page 顯示的地址。',
  'cache.title': '快取管理',
  'cache.subtitle': '依分類查看佔用並單獨清理，不影響使用者資料',
  'cache.total': '可清理快取總計',
  'cache.notCounted': '歷史、收藏、生詞本、設定與金鑰不計入，圖片快取大小未單列',
  'cache.imageTitle': '圖片快取',
  'cache.imageSubtitle': '頭像、影片封面、首頁大圖與播放頁海報',
  'cache.imageClearTitle': '清理圖片快取？',
  'cache.imageClearBody': '會清除已快取的頭像、影片封面、首頁大圖與播放頁海報，下次顯示時會自動重新下載。不影響訂閱、歷史與設定。',
  'cache.imageCleared': '圖片快取已清理',
  'cache.clearAll': '清理全部快取',
  'cache.clear': '清理',
  'cache.items': '{count} 項',
  'cache.cueUsage': '已快取字幕 {lines} 條，預計節省 {calls} 次翻譯呼叫',
  'cache.emptyCategory': '此分類暫無快取',
  'cache.clearOneTitle': '清理「{label}」快取？',
  'cache.clearOneBody': '只清理可自動重建的暫存快取，不影響歷史、收藏、生詞本和設定。',
  'cache.cancel': '取消',
  'cache.clearedOne': '已清理 {label}',
  'cache.noCache': '目前沒有可清理的快取',
  'cache.clearAllTitle': '清理全部快取？',
  'cache.clearAllBody': '會清理字幕、AI 斷句、訂閱流、影片資訊、標題翻譯、查詞等暫存快取，以及頭像、封面、大圖與海報圖片快取；之後開啟影片時會自動重新取得。',
  'cache.clearAllConfirm': '全部清理',
  'cache.clearedAll': '快取已全部清理',
  'cache.cat.captions': '字幕與翻譯',
  'cache.cat.ai-seg': 'AI 斷句',
  'cache.cat.feed': '首頁與訂閱流',
  'cache.cat.video-meta': '影片資訊',
  'cache.cat.title-cache': '標題翻譯',
  'cache.cat.words': '查詞快取',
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
  'studyPlan.today': 'Today\'s new goals',
  'studyPlan.words': 'New words today',
  'studyPlan.sentences': 'New sentences today',
  'studyPlan.dailyWords': 'New words per day',
  'studyPlan.dailySentences': 'New sentences per day',
  'studyPlan.reminderSection': 'Reminder',
  'studyPlan.reminderTitle': 'Daily study reminder',
  'studyPlan.reminderTime': 'Time',
  'studyPlan.saveTime': 'Save time',
  'studyPlan.completed': 'Completed',
  'studyPlan.dailyGoals': 'Daily goals',
  'studyPlan.scheduled': 'Scheduled · Next reminder {time}',
  'studyPlan.waitingPermission': 'Waiting for notification permission',
  'studyPlan.reminderHint': 'Get a daily reminder to reach today\'s new-word and new-sentence goals',
  'studyPlan.badTime': 'Use HH:MM format, for example 20:00',
  'studyPlan.scheduledToast': 'Daily reminder set for {time}',
  'studyPlan.disabledToast': 'Daily reminder turned off',
  'studyPlan.deniedToast': 'Notification permission denied. Allow Kissly notifications in system settings.',
  'studyPlan.failedToast': 'Could not set reminder: {message}',
  'studyPlan.goalCard': 'Today\'s new goals',
  'studyPlan.goalProgress': 'New words {words}/{wordGoal} · New sentences {sentences}/{sentenceGoal}',
  'studyPlan.needWords': 'Add {count} new word(s) today',
  'studyPlan.needSentences': 'Add {count} new sentence(s) today',
  'studyPlan.remaining': 'Still needed today: {items}',
  'studyPlan.copySeparator': ', ',
  'studyPlan.doneCopy': 'Today\'s new goal is complete. Keep it up!',
  'studyPlan.reminderNotificationTitle': 'Kissly daily study',
  'studyPlan.reminderNotificationBody': "Open Kissly and reach today's new-word and saved-sentence goals",
  'webdav.error.urlRequired': 'Enter WebDAV URL',
  'webdav.error.usernameRequired': 'Enter WebDAV username',
  'webdav.error.passwordRequired': 'Enter WebDAV app password',
  'webdav.error.serverUrlRequired': 'Enter WebDAV server URL',
  'webdav.error.urlInvalid': 'Invalid WebDAV URL. Enter a full URL starting with https://.',
  'webdav.error.httpsRequiredStrict':
    'WebDAV URL must use https:// (plain http exposes credentials; only local loopback is allowed)',
  'webdav.error.httpsRequired': 'WebDAV URL must use https://',
  'webdav.profile.defaultName': 'Custom WebDAV',
  'sync.provider.jianguoyun.userPlaceholder': 'Jianguoyun registration email',
  'sync.provider.jianguoyun.passwordLabel': 'App password',
  'sync.provider.jianguoyun.passwordPlaceholder': 'Third-party app password',
  'sync.provider.jianguoyun.helpLabel': 'Open Jianguoyun to create an app password',
  'sync.provider.123pan.userPlaceholder': '123pan account',
  'sync.provider.123pan.passwordLabel': 'App password',
  'sync.provider.123pan.passwordPlaceholder': 'Third-party mount app password',
  'sync.provider.123pan.helpLabel': 'Open 123pan to create the mount password',
  'sync.provider.123pan.note': 'Create an app password under "Third-party mount"; keep the /webdav path in the server URL.',
  'sync.provider.ctfile.userPlaceholder': 'Ctfile account',
  'sync.provider.ctfile.passwordLabel': 'Account password',
  'sync.provider.ctfile.passwordPlaceholder': 'Ctfile login password',
  'sync.provider.ctfile.helpLabel': 'Open Ctfile for WebDAV details',
  'sync.provider.ctfile.note': 'Ctfile WebDAV terms do not support sync/backup; you may need to complete your personal path.',
  'sync.provider.koofr.userPlaceholder': 'Koofr login email',
  'sync.provider.koofr.passwordLabel': 'App password',
  'sync.provider.koofr.passwordPlaceholder': 'Dedicated app password',
  'sync.provider.koofr.helpLabel': 'Open Koofr to create an app password',
  'sync.provider.pcloud.userPlaceholder': 'pCloud login email',
  'sync.provider.pcloud.passwordLabel': 'Account password',
  'sync.provider.pcloud.passwordPlaceholder': 'pCloud login password',
  'sync.provider.pcloud.helpLabel': 'View pCloud WebDAV settings',
  'sync.provider.pcloud.note': 'European accounts: use https://ewebdav.pcloud.com instead.',
  'sync.provider.infinicloud.userPlaceholder': 'InfiniCLOUD user ID',
  'sync.provider.infinicloud.passwordLabel': 'App password',
  'sync.provider.infinicloud.passwordPlaceholder': 'External app connection password',
  'sync.provider.infinicloud.helpLabel': 'View InfiniCLOUD WebDAV settings',
  'sync.provider.infinicloud.note': 'Each account has a different node address; replace "your-node" with the address shown in My Page.',
  'cache.title': 'Cache management',
  'cache.subtitle': 'Review usage by category and clear each safely',
  'cache.total': 'Clearable cache total',
  'cache.notCounted': 'History, favorites, vocabulary, settings and keys are excluded; image cache size is not listed',
  'cache.imageTitle': 'Image cache',
  'cache.imageSubtitle': 'Avatars, video covers, home posters and player posters',
  'cache.imageClearTitle': 'Clear image cache?',
  'cache.imageClearBody': 'This removes cached avatars, video covers, home posters and player posters. They will download again when shown. Subscriptions, history and settings are untouched.',
  'cache.imageCleared': 'Image cache cleared',
  'cache.clearAll': 'Clear all cache',
  'cache.clear': 'Clear',
  'cache.items': '{count} item(s)',
  'cache.cueUsage': 'Cached subtitles: {lines} lines · est. {calls} translation calls saved',
  'cache.emptyCategory': 'No cache in this category',
  'cache.clearOneTitle': 'Clear "{label}" cache?',
  'cache.clearOneBody': 'Only temporary cache that rebuilds automatically is removed. History, favorites, vocabulary and settings are untouched.',
  'cache.cancel': 'Cancel',
  'cache.clearedOne': 'Cleared {label}',
  'cache.noCache': 'There is no cache to clear',
  'cache.clearAllTitle': 'Clear all cache?',
  'cache.clearAllBody': 'This clears temporary cache for captions, AI segmentation, feeds, video info, title translations and word lookups, plus image cache for avatars, covers, home posters and player posters. It is rebuilt automatically when needed.',
  'cache.clearAllConfirm': 'Clear all',
  'cache.clearedAll': 'All cache cleared',
  'cache.cat.captions': 'Captions & translation',
  'cache.cat.ai-seg': 'AI segmentation',
  'cache.cat.feed': 'Home & subscription feeds',
  'cache.cat.video-meta': 'Video info',
  'cache.cat.title-cache': 'Title translation',
  'cache.cat.words': 'Word lookup cache',
};

const DICTS: Record<InterfaceLang, Dict> = {
  'zh-CN': ZH_CN,
  'zh-TW': ZH_TW,
  'en-US': EN_US,
};

/** Snapshot of the three-language key dict, exposed for parity/consistency tests. */
export const KEY_DICTS: Record<InterfaceLang, Dict> = DICTS;

/**
 * 历史页面文案以简体中文原文作为 key，迁移时无需为每条临时发明语义 key。
 * 未收录的文案自动回退为简体中文，保证增量迁移期间界面不丢字。
 */

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] === undefined ? match : String(vars[name])
  );
}

export function t(lang: string, key: string, fallback?: string): string {
  const normalized = normalizeInterfaceLang(lang);
  return DICTS[normalized][key] ?? ZH_CN[key] ?? fallback ?? key;
}

let runtimeLang: InterfaceLang = 'zh-CN';

export function setRuntimeLang(value: unknown): void {
  runtimeLang = normalizeInterfaceLang(value);
}

/** Key-based runtime translator: resolves a catalog key against the active runtime language, mirroring tr(). */
export function tk(key: string, fallback?: string): string {
  return t(runtimeLang, key, fallback);
}

/**
 * 按运行语言解析中文原文；SOURCE 映射缺失时回退简体原文（安全兜底），
 * 同时上报缺键诊断，避免静默丢失去向。
 */
function resolveSource(lang: InterfaceLang, source: string): string {
  if (lang === 'en-US') {
    const mapped = SOURCE_EN[source];
    if (mapped !== undefined) return mapped;
    reportMissingKey({ lang, key: source, fallback: 'fallback-lang', resolvedTo: source });
    return source;
  }
  if (lang === 'zh-TW') {
    const mapped = SOURCE_TW[source];
    if (mapped !== undefined) return mapped;
    reportMissingKey({ lang, key: source, fallback: 'fallback-lang', resolvedTo: source });
    return source;
  }
  return source;
}

export function tr(
  source: string,
  vars?: Record<string, string | number>
): string {
  return interpolate(resolveSource(runtimeLang, source), vars);
}

export function trIn(
  lang: string,
  source: string,
  vars?: Record<string, string | number>
): string {
  return interpolate(resolveSource(normalizeInterfaceLang(lang), source), vars);
}

export function createTranslator(lang: string): (key: string, fallback?: string) => string {
  const normalized = normalizeInterfaceLang(lang);
  return (key, fallback) => t(normalized, key, fallback);
}