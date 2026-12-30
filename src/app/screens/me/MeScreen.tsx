import { useCallback, useMemo, useRef, useState } from 'react';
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
import { err, ok } from '@/src/core/foundation';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { computeLearningStats, type LearningStats } from '@/src/core/learning';
import {
  targetLanguageLabel,
  type DefaultTab,
  type TitleTranslationMode,
} from '@/src/core/settings';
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
  ErrorState,
  SectionTitle,
  SettingActionRow,
  SettingChoiceRow,
  SkeletonGrid,
} from '@/src/ui/components/index';
import { upgradeYoutubeAvatarUrl } from '@/src/app/facades/youtubeProbe';

function languageLabel(code: string): string {
  return targetLanguageLabel(code);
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
  const titleTriggerRef = useRef<unknown>(null);
  const tabTriggerRef = useRef<unknown>(null);
  const [qualityPref, setQualityPref] = useState<QualityPref>('auto');
  const scrollRef = useRef<ScrollViewInstance>(null);

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);
  useScrollToTopEvent('me', scrollToTop);

  const overview = useAsyncResource(async () => {
    const [vocabulary, sentences, history] = await Promise.all([
      learning.vocabulary.list(),
      learning.sentences.list(),
      learning.history.list(),
    ]);
    if (!vocabulary.ok) return err(vocabulary.error);
    if (!sentences.ok) return err(sentences.error);
    if (!history.ok) return err(history.error);
    return ok({
      vocabulary: vocabulary.value,
      sentences: sentences.value,
      history: history.value,
    });
  }, []);
  const reloadOverview = overview.reload;
  useFocusEffect(
    useCallback(() => {
      reloadOverview();
      let active = true;
      void loadQualityPref(kv).then((saved) => {
        if (active) setQualityPref(saved);
      });
      return () => {
        active = false;
      };
    }, [reloadOverview]),
  );

  const overviewData = overview.state.status === 'data' ? overview.state.value : null;
  const historyCount = overviewData?.history.length ?? 0;
  const learningStats = useMemo<LearningStats | null>(
    () =>
      overviewData
        ? computeLearningStats({
            history: overviewData.history,
            vocabulary: overviewData.vocabulary,
            sentenceFavorites: overviewData.sentences,
          })
        : null,
    [overviewData],
  );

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

        <View
          testID={overview.state.status === 'loading' ? 'me-stats-skeleton' : 'me-stats-row'}
          style={styles.statsRow}
        >
          {overview.state.status === 'loading' ? (
            <SkeletonGrid columns={3} count={3} variant="statCard" showIcon gap={10} />
          ) : overview.state.status === 'error' ? (
            <ErrorState error={overview.state.error} onRetry={overview.reload} compact />
          ) : (
            <>
              <StatCard
                value={learningStats ? String(learningStats.streakDays) : '—'}
                unit={t('me.statUnitDays')}
                label={t('me.statStreak')}
                color={theme.colors.primary}
                accessibilityLabel={
                  learningStats
                    ? `${t('me.statStreak')} ${learningStats.streakDays} ${t('me.statUnitDays')}`
                    : t('me.statStreak')
                }
              />
              <StatCard
                value={learningStats ? String(learningStats.totalWords) : '—'}
                unit={t('me.statUnitWords')}
                label={t('me.statWords')}
                color={theme.colors.accentLearning}
                accessibilityLabel={
                  learningStats
                    ? `${t('me.statWords')} ${learningStats.totalWords} ${t('me.statUnitWords')}`
                    : t('me.statWords')
                }
              />
              <StatCard
                value={learningStats ? String(learningStats.totalSentences) : '—'}
                unit={t('me.statUnitSentences')}
                label={t('me.statSentences')}
                color={theme.colors.success}
                accessibilityLabel={
                  learningStats
                    ? `${t('me.statSentences')} ${learningStats.totalSentences} ${t('me.statUnitSentences')}`
                    : t('me.statSentences')
                }
              />
            </>
          )}
        </View>

        <SectionTitle title={t('me.sectionAccount')} />
        <Card style={styles.group}>
          <SettingChoiceRow
            label={t('me.account')}
            description={t('me.accountSubtitle')}
            valueLabel={loginValue}
            icon="person-circle-outline"
            iconTone="primary"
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
            icon="time-outline"
            iconTone="primary"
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
            icon="language-outline"
            iconTone="learning"
            onPress={() => router.push(asHref(settingsHref('language')))}
          />
          <SettingChoiceRow
            label={t('me.translation')}
            valueLabel={translation.providerDisplayName(settings.provider)}
            icon="swap-horizontal-outline"
            iconTone="primary"
            onPress={() => router.push(asHref(settingsHref('translation')))}
          />
          <SettingChoiceRow
            label={t('me.voice')}
            valueLabel={t('me.speechLabel', { rate: settings.speechRate.toFixed(2) })}
            icon="volume-medium-outline"
            iconTone="success"
            onPress={() => router.push(asHref(settingsHref('voice')))}
          />
          <SettingChoiceRow
            label={t('me.appearance')}
            valueLabel={appearanceValue}
            icon="contrast-outline"
            iconTone="learning"
            onPress={() => router.push(asHref(settingsHref('appearance')))}
          />
          <SettingChoiceRow
            label={t('me.subtitle')}
            description={t('me.subtitleSizes', {
              main: settings.subtitle.fontSize,
              listening: settings.subtitle.listeningFontSize,
              landscape: settings.subtitle.landscapeFontSize,
            })}
            valueLabel={String(settings.subtitle.fontSize)}
            icon="text-outline"
            iconTone="primary"
            onPress={() => router.push(asHref(settingsHref('subtitle')))}
          />
          <SettingChoiceRow
            label={t('me.playback')}
            description={t('me.playbackSubtitle')}
            valueLabel={t(qualityLabel)}
            icon="play-circle-outline"
            iconTone="warning"
            onPress={() => router.push(asHref(settingsHref('playback')))}
          />
          <SettingChoiceRow
            label={t('me.titleTranslation')}
            valueLabel={titleValue}
            icon="globe-outline"
            iconTone="success"
            onPress={() => setDialog('title')}
            triggerRef={titleTriggerRef}
          />
          <SettingChoiceRow
            label={t('me.defaultTab')}
            valueLabel={tabValue}
            icon="home-outline"
            iconTone="danger"
            onPress={() => setDialog('tab')}
            last
            triggerRef={tabTriggerRef}
          />
        </Card>

        <SectionTitle title={t('me.sectionSync')} />
        <Card style={styles.group}>
          <SettingChoiceRow
            label={t('me.webdav')}
            description={webdavSubtitle}
            valueLabel={webdavValue}
            icon="cloud-upload-outline"
            iconTone="primary"
            onPress={() => router.push(asHref(settingsHref('webdav')))}
          />
          <SettingActionRow
            label={t('me.more')}
            description={t('me.moreSubtitle')}
            icon="ellipsis-horizontal-circle-outline"
            iconTone="neutral"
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
        returnFocusRef={tabTriggerRef}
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
        returnFocusRef={titleTriggerRef}
      />
    </View>
  );
}

function StatCard({
  value,
  unit,
  label,
  color,
  accessibilityLabel,
}: {
  value: string;
  unit: string;
  label: string;
  color: string;
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.statCard,
        { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
      ]}
    >
      <View style={styles.statValueRow}>
        <Text style={[styles.statValue, { color }]}>{value}</Text>
        <Text style={[styles.statUnit, { color: theme.colors.textSecondary }]}>{unit}</Text>
      </View>
      <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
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
  title: {
    fontSize: FONT_SIZE.hero,
    fontWeight: FONT_WEIGHT.heavy,
    letterSpacing: -0.4,
    marginBottom: 12,
  },
  searchEntry: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  searchText: { fontSize: FONT_SIZE.body },
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: {
    flex: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 84,
    gap: 8,
  },
  statValueRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 4 },
  statValue: { ...TYPE_SCALE.statNumberSmall, fontVariant: ['tabular-nums'] },
  statUnit: { ...TYPE_SCALE.fieldHelper, fontWeight: FONT_WEIGHT.semibold },
  statLabel: { ...TYPE_SCALE.fieldHelper },
  group: { marginBottom: 12, paddingVertical: 2 },
  syncButton: { marginTop: 2 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  footer: { fontSize: FONT_SIZE.caption, textAlign: 'center', marginTop: 18 },
});
