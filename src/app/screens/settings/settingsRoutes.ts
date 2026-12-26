import type { SettingsKey } from '@/src/core/settings';
import { ROUTES, settingsHref, type SettingsRouteKey } from '@/src/app/nav/routes';

const KEY_ROUTES: Record<SettingsKey, SettingsRouteKey | 'me' | 'feed'> = {
  sourceLang: 'language',
  targetLang: 'language',
  learningLang: 'language',
  interfaceLang: 'language',
  provider: 'translation',
  autoFallbackDeepSeek: 'translation',
  autoFreeOrder: 'translation',
  autoPaidOrder: 'translation',
  translateTitles: 'translation',
  titleTranslationMode: 'translation',
  defaultTab: 'me',
  discoverLayout: 'feed',
  theme: 'appearance',
  themeAccent: 'appearance',
  bgStyle: 'appearance',
  keepAwake: 'playback',
  speechRate: 'voice',
  speechPitch: 'voice',
  speechAccent: 'voice',
  designVersion: 'about',
  updateUsePreview: 'more',
  showExplainerCopy: 'appearance',
  showChannelNickname: 'appearance',
  showTranslationBadge: 'appearance',
  karaokeHighlight: 'subtitle',
  vocabularyHighlight: 'subtitle',
  playerGestures: 'playback',
  playerQualityPref: 'playback',
  dailyWordGoal: 'studyPlan',
  dailySentenceGoal: 'studyPlan',
  dailyReminderEnabled: 'studyPlan',
  dailyReminderTime: 'studyPlan',
  subtitle: 'subtitle',
  customSubtitleTemplates: 'subtitle',
  webdav: 'webdav',
  deepseekModel: 'translation',
  deepseekThinking: 'translation',
  siliconflowModel: 'translation',
  openrouterModel: 'translation',
  openaiProfiles: 'translation',
  openaiProfileId: 'translation',
  requestTimeoutMs: 'translation',
  wordAiDetailConfirmed: 'translation',
  paidFallbackConfirmed: 'translation',
};

export function settingsRouteFor(key: SettingsKey): string {
  const target = KEY_ROUTES[key];
  if (target === 'me') return ROUTES.me;
  if (target === 'feed') return ROUTES.feed;
  return settingsHref(target);
}
