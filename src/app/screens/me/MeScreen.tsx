import { useCallback, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { TARGET_LANGUAGES, type DefaultTab, type TitleTranslationMode } from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import {
  learning,
  settingsStore,
  sync,
  translation,
  useSettings,
  useSyncStatus,
} from '@/src/app/runtime/services';
import { useYoutubeStatus } from '@/src/app/runtime/youtubeStatusStore';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';
import { asHref, settingsHref } from '@/src/app/nav/routes';
import { useScrollToTopEvent } from '@/src/app/nav/tabScrollToTop';
import { presentError } from '@/src/app/errors/presentError';
import { relativeTime } from '@/src/app/format';
import {
  loadQualityPref,
  QUALITY_FIXED_OPTIONS,
  type QualityPref,
} from '@/src/app/facades/qualityFacade';
import { kv } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ChoiceSheet,
  SectionTitle,
  SettingActionRow,
  SettingChoiceRow,
} from '@/src/ui/components/index';
import { upgradeYoutubeAvatarUrl } from '@/src/app/facades/youtubeProbe';

function languageLabel(code: string): string {
  return TARGET_LANGUAGES.find((item) => item.code === code)?.label ?? code;
}

export default function MeScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const settings = useSettings((value) => value);
  const youtube = useYoutubeStatus();
  const syncStatus = useSyncStatus();
  const [dialog, setDialog] = useState<'tab' | 'title' | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [qualityPref, setQualityPref] = useState<QualityPref>('auto');
  const scrollRef = useRef<ScrollViewInstance>(null);

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);
  useScrollToTopEvent('me', scrollToTop);

  const history = useAsyncResource(() => learning.history.list(), []);
  const reloadHistory = history.reload;
  useFocusEffect(
    useCallback(() => {
      reloadHistory();
      let active = true;
      void loadQualityPref(kv).then((saved) => {
        if (active) setQualityPref(saved);
      });
      return () => {
        active = false;
      };
    }, [reloadHistory]),
  );

  const historyCount = history.state.status === 'data' ? history.state.value.length : 0;

  useAndroidBackHandler(() => {
    if (dialog) {
      setDialog(null);
      return true;
    }
    return false;
  }, dialog !== null);
  const avatarUri = upgradeYoutubeAvatarUrl(youtube.avatar) || youtube.avatar;
  const loginValue =
    youtube.status === 'loggedIn'
      ? t('me.loggedIn')
      : youtube.status === 'loggedOut'
        ? t('me.loggedOut')
        : youtube.status === 'failed'
          ? t('youtube.failed')
          : t('me.checking');
  const titleMode: TitleTranslationMode =
    !settings.translateTitles || settings.titleTranslationMode === 'none'
      ? 'none'
      : settings.titleTranslationMode;
  const titleValue =
    titleMode === 'none'
      ? t('me.titleTranslationNone')
      : titleMode === 'bilingual'
        ? t('me.titleTranslationBilingual')
        : t('me.titleTranslationTranslation');
  const tabValue =
    settings.defaultTab === 'podcast'
      ? t('me.tabPodcast')
      : settings.defaultTab === 'learning'
        ? t('me.tabLearning')
        : t('me.tabVideo');
  const appearanceValue =
    settings.theme === 'system'
      ? t('me.appearanceValueSystem')
      : settings.theme === 'light'
        ? t('me.appearanceValueLight')
        : t('me.appearanceValueDark');
  const qualityLabel =
    QUALITY_FIXED_OPTIONS.find((option) => option.value === qualityPref)?.labelKey ??
    'settings.qualityAuto';
  const version = Constants.expoConfig?.version ?? '0.0.0';
  const webdavValue = settings.webdav.enabled
    ? syncStatus.state === 'error'
      ? t('me.webdavError')
      : t('me.webdavEnabled')
    : t('me.webdavDisabled');
  const webdavSubtitle = syncStatus.lastSyncAt
    ? t('me.webdavLastSync', { time: relativeTime(syncStatus.lastSyncAt, t) })
    : t('me.webdavSubtitle');

  const runSync = async () => {
    if (!settings.webdav.enabled) {
      router.push(asHref(settingsHref('webdav')));
      return;
    }
    setSyncing(true);
    const result = await sync.syncNow();
    setSyncing(false);
    if (result.ok) toast.success(t('me.syncSuccess'));
    else toast.error(t('me.syncFailed', { message: presentError(result.error, t).message }));
  };

  const selectTitleMode = (value: string) => {
    const mode = value as TitleTranslationMode;
    void settingsStore
      .patch(
        mode === 'none'
          ? { translateTitles: false, titleTranslationMode: 'none' }
          : { translateTitles: true, titleTranslationMode: mode },
      )
      .then((result) => {
        if (!result.ok)
          toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
      });
  };

  const selectDefaultTab = (value: string) => {
    void settingsStore.patch({ defaultTab: value as DefaultTab }).then((result) => {
      if (!result.ok)
        toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    });
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: theme.colors.background, paddingTop: insets.top + 6 },
      ]}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
          {t('me.title')}
        </Text>

        <Pressable
          onPress={() => router.push(asHref(settingsHref('search')))}
          accessibilityRole="search"
          accessibilityLabel={t('a11y.settingsSearchEntry')}
          style={({ pressed }) => [
            styles.searchEntry,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Ionicons name="search" size={17} color={theme.colors.textTertiary} />
          <Text style={[styles.searchText, { color: theme.colors.textTertiary }]}>
            {t('me.searchSettings')}
          </Text>
        </Pressable>

        <SectionTitle title={t('me.sectionAccount')} />
        <Card style={styles.group}>
          <SettingChoiceRow
            label={t('me.account')}
            description={t('me.accountSubtitle')}
            valueLabel={loginValue}
            leading={
              avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={styles.avatar}
                  contentFit="cover"
                  accessibilityLabel={t('a11y.avatar', { name: t('me.account') })}
                />
              ) : undefined
            }
            onPress={() => router.push(asHref('/youtube-account'))}
          />
          <SettingChoiceRow
            label={t('me.history')}
            valueLabel={t('me.historyCount', { count: historyCount })}
            onPress={() => router.push(asHref('/history'))}
            last
          />
        </Card>

        <SectionTitle title={t('me.sectionPreferences')} />
        <Card style={styles.group}>
          <SettingChoiceRow
            label={t('me.language')}
            valueLabel={t('me.languageValue', {
              learning: languageLabel(settings.learningLang),
              target: languageLabel(settings.targetLang),
            })}
            onPress={() => router.push(asHref(settingsHref('language')))}
          />
          <SettingChoiceRow
            label={t('me.translation')}
            valueLabel={translation.providerDisplayName(settings.provider)}
            onPress={() => router.push(asHref(settingsHref('translation')))}
          />
          <SettingChoiceRow
            label={t('me.voice')}
            valueLabel={t('me.speechLabel', { rate: settings.speechRate.toFixed(2) })}
            onPress={() => router.push(asHref(settingsHref('voice')))}
          />
          <SettingChoiceRow
            label={t('me.appearance')}
            valueLabel={appearanceValue}
            onPress={() => router.push(asHref(settingsHref('appearance')))}
          />
          <SettingChoiceRow
            label={t('me.subtitle')}
            description={t('me.subtitleSubtitle')}
            valueLabel={`${settings.subtitle.fontSize} / ${settings.subtitle.listeningFontSize} / ${settings.subtitle.landscapeFontSize}`}
            onPress={() => router.push(asHref(settingsHref('subtitle')))}
          />
          <SettingChoiceRow
            label={t('me.playback')}
            description={t('me.playbackSubtitle')}
            valueLabel={t(qualityLabel)}
            onPress={() => router.push(asHref(settingsHref('playback')))}
          />
          <SettingChoiceRow
            label={t('me.titleTranslation')}
            valueLabel={titleValue}
            onPress={() => setDialog('title')}
          />
          <SettingChoiceRow
            label={t('me.defaultTab')}
            valueLabel={tabValue}
            onPress={() => setDialog('tab')}
            last
          />
        </Card>

        <SectionTitle title={t('me.sectionSync')} />
        <Card style={styles.group}>
          <SettingChoiceRow
            label={t('me.webdav')}
            description={webdavSubtitle}
            valueLabel={webdavValue}
            onPress={() => router.push(asHref(settingsHref('webdav')))}
          />
          <SettingActionRow
            label={t('me.more')}
            description={t('me.moreSubtitle')}
            onPress={() => router.push(asHref(settingsHref('more')))}
            last
          />
        </Card>

        {settings.webdav.enabled ? (
          <AppButton
            label={syncing || syncStatus.state === 'syncing' ? t('me.syncing') : t('me.syncNow')}
            tone="secondary"
            busy={syncing || syncStatus.state === 'syncing'}
            onPress={() => void runSync()}
            style={styles.syncButton}
          />
        ) : null}

        <Text style={[styles.footer, { color: theme.colors.textTertiary }]}>
          Kissly {version}
          {settings.showExplainerCopy ? ` · ${t('me.footerTagline')}` : ''}
        </Text>
      </ScrollView>

      <ChoiceSheet
        visible={dialog === 'tab'}
        title={t('me.defaultTab')}
        value={settings.defaultTab}
        options={[
          { value: 'video', label: t('me.tabVideo') },
          { value: 'podcast', label: t('me.tabPodcast') },
          { value: 'learning', label: t('me.tabLearning') },
        ]}
        onSelect={selectDefaultTab}
        onClose={() => setDialog(null)}
      />
      <ChoiceSheet
        visible={dialog === 'title'}
        title={t('me.titleTranslation')}
        value={titleMode}
        options={[
          { value: 'none', label: t('me.titleTranslationNone') },
          { value: 'bilingual', label: t('me.titleTranslationBilingual') },
          { value: 'translation', label: t('me.titleTranslationTranslation') },
        ]}
        onSelect={selectTitleMode}
        onClose={() => setDialog(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, marginBottom: 12 },
  searchEntry: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  searchText: { fontSize: 14 },
  group: { marginBottom: 12, paddingVertical: 2 },
  syncButton: { marginTop: 2 },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  footer: { fontSize: 11.5, textAlign: 'center', marginTop: 18 },
});
