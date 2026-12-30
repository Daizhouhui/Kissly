import { useRef, useState } from 'react';
import { Share, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import { http, kv, settingsStore, useSetting } from '@/src/app/runtime/services';
import { saveQualityPref } from '@/src/app/facades/qualityFacade';
import { presentError } from '@/src/app/errors/presentError';
import { asHref, settingsHref } from '@/src/app/nav/routes';
import { openExternalUrl } from '@/src/app/files/openExternal';
import {
  checkForUpdate,
  currentUpdatePlatform,
  getCurrentVersion,
  openReleasePage,
  RELEASES_URL,
} from '@/src/app/root/UpdateCheckService';
import { appAlert } from '@/src/ui/alert/alert';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Card, ConfirmDialog, SettingActionRow, SettingSwitchRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

const FEEDBACK_URL = 'https://github.com/Daizhouhui/Kissly/issues';

export default function MoreSettingsScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const usePreview = useSetting('updateUsePreview');
  const [resetOpen, setResetOpen] = useState(false);
  const resetTriggerRef = useRef<unknown>(null);
  const [resetting, setResetting] = useState(false);
  const [checking, setChecking] = useState(false);

  const resetDefaults = async () => {
    setResetting(true);
    const result = await settingsStore.reset();
    const qualitySaved = result.ok ? await saveQualityPref(kv, 'auto') : false;
    setResetting(false);
    setResetOpen(false);
    if (!result.ok) {
      toast.error(t('settings.resetFailed', { message: presentError(result.error, t).message }));
    } else if (!qualitySaved) {
      toast.error(t('common.saveFailed', { message: t('common.unknownError') }));
    } else {
      toast.success(t('settings.resetDone'));
    }
  };

  const shareApp = async () => {
    try {
      await Share.share({ message: t('settings.shareMessage') });
    } catch (error) {
      toast.error(presentError(error, t).message);
    }
  };

  const checkUpdate = async () => {
    setChecking(true);
    const current = getCurrentVersion();
    const channel = usePreview ? t('settings.channelPreview') : t('settings.channelStable');
    const result = await checkForUpdate(http, {
      currentVersion: current,
      platform: currentUpdatePlatform(),
      usePreview,
    });
    setChecking(false);
    if (!result.ok) {
      toast.error(t('settings.updateFailed', { message: presentError(result.error, t).message }));
      return;
    }
    const { release, hasUpdate } = result.value;
    if (!release) {
      toast.success(t('settings.updateLatestBody', { current, channel }));
      return;
    }
    if (!hasUpdate) {
      toast.success(t('settings.updateLatestBody', { current, channel }));
      return;
    }
    appAlert.show(
      release.prerelease ? t('settings.updateFoundPreviewTitle') : t('settings.updateFoundTitle'),
      t('settings.updateFoundBody', { version: release.version, current }),
      [
        { text: t('settings.updateLater'), style: 'cancel' },
        {
          text: t('settings.updateOpenRelease'),
          onPress: async () => {
            const opened = await openReleasePage(release.htmlUrl ?? RELEASES_URL);
            if (!opened.ok) {
              toast.error(
                t('settings.updateOpenFailed', { message: presentError(opened.error, t).message }),
              );
            }
          },
        },
      ],
    );
  };

  const togglePreview = async (value: boolean) => {
    const result = await settingsStore.patch({ updateUsePreview: value });
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  return (
    <SettingsScaffold title={t('settings.moreTitle')} subtitle={t('settings.moreSubtitle')}>
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupLearning')}
      </Text>
      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.studyPlan')}
          description={t('settings.studyPlanSubtitle')}
          onPress={() => router.push(asHref(settingsHref('studyPlan')))}
        />
        <SettingActionRow
          label={t('settings.vocabulary')}
          description={t('settings.vocabularySubtitle')}
          onPress={() => router.push(asHref('/vocabulary'))}
        />
        <SettingActionRow
          label={t('settings.stats')}
          description={t('settings.statsSubtitle')}
          onPress={() => router.push(asHref('/learning-stats'))}
          last
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupStorage')}
      </Text>
      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.cache')}
          description={t('settings.cacheSubtitle')}
          onPress={() => router.push(asHref(settingsHref('cache')))}
        />
        <SettingActionRow
          label={t('settings.export')}
          description={t('settings.exportSubtitle')}
          onPress={() => router.push(asHref(settingsHref('export')))}
          last
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupReset')}
      </Text>
      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.resetDefaults')}
          description={t('settings.resetDefaultsSubtitle')}
          onPress={() => setResetOpen(true)}
          last
          triggerRef={resetTriggerRef}
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupSupport')}
      </Text>
      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.share')}
          description={t('settings.shareSubtitle')}
          onPress={() => void shareApp()}
        />
        <SettingActionRow
          label={t('settings.feedback')}
          description={t('settings.feedbackSubtitle')}
          onPress={() => void openExternalUrl(FEEDBACK_URL)}
        />
        <SettingActionRow
          label={t('settings.selfCheck')}
          description={t('settings.selfCheckSubtitle')}
          onPress={() => router.push(asHref(settingsHref('selfCheck')))}
        />
        <SettingActionRow
          label={t('settings.about')}
          description={t('settings.aboutSubtitle')}
          onPress={() => router.push(asHref(settingsHref('about')))}
        />
        <SettingSwitchRow
          label={t('settings.usePreview')}
          description={t('settings.usePreviewSubtitle')}
          value={usePreview}
          onValueChange={(value) => void togglePreview(value)}
        />
        <SettingActionRow
          label={checking ? t('settings.checkingUpdate') : t('settings.checkUpdate')}
          description={t('settings.checkUpdateSubtitle', {
            channel: usePreview ? t('settings.channelPreview') : t('settings.channelStable'),
          })}
          busy={checking}
          onPress={() => void checkUpdate()}
          last
        />
      </Card>

      <ConfirmDialog
        visible={resetOpen}
        title={t('settings.resetConfirmTitle')}
        message={t('settings.resetConfirmBody')}
        confirmLabel={t('settings.resetConfirmAction')}
        destructive
        busy={resetting}
        onConfirm={() => void resetDefaults()}
        onCancel={() => setResetOpen(false)}
        returnFocusRef={resetTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: { paddingVertical: 2 },
});
