import { useCallback, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import { writeFailureTracker, useSetting } from '@/src/app/runtime/services';
import {
  getCurrentBuild,
  getCurrentVersion,
  RELEASES_URL,
} from '@/src/app/root/UpdateCheckService';
import { openExternalUrl } from '@/src/app/files/openExternal';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Card, SettingActionRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

const GITHUB_URL = 'https://github.com/Daizhouhui/Kissly';
const UPSTREAM_URL = 'https://github.com/fishjar/kiss-translator';
const LICENSE_URL = 'https://www.gnu.org/licenses/gpl-3.0.html';

export default function AboutSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const showExplainer = useSetting('showExplainerCopy');
  const [failureCount, setFailureCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setFailureCount(writeFailureTracker.stats().total);
    }, []),
  );

  const version = getCurrentVersion();
  const build = getCurrentBuild();
  const open = (url: string) => {
    void openExternalUrl(url);
  };

  return (
    <SettingsScaffold title={t('settings.aboutTitle')} subtitle={t('settings.aboutSubtitle')}>
      <View style={styles.hero}>
        <Image
          source={require('../../../../assets/images/icon.png')}
          style={styles.icon}
          accessibilityLabel={t('settings.aboutSubtitle')}
        />
        <Text style={[styles.appName, { color: theme.colors.text }]}>Kissly</Text>
        <Text style={[styles.version, { color: theme.colors.textTertiary }]}>
          {t('settings.aboutVersion', { version, build: build ? ` · ${build}` : '' })}
        </Text>
        {showExplainer ? (
          <Text style={[styles.explainer, { color: theme.colors.textSecondary }]}>
            {t('settings.aboutExplainer')}
          </Text>
        ) : null}
      </View>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.aboutLinks')}
      </Text>
      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.aboutGithub')}
          description={t('settings.aboutGithubSubtitle')}
          onPress={() => open(GITHUB_URL)}
        />
        <SettingActionRow
          label={t('settings.aboutUpstream')}
          description={t('settings.aboutUpstreamSubtitle')}
          onPress={() => open(UPSTREAM_URL)}
        />
        <SettingActionRow
          label={t('settings.aboutLicense')}
          description={t('settings.aboutLicenseSubtitle')}
          onPress={() => open(LICENSE_URL)}
        />
        <SettingActionRow
          label={t('settings.aboutLatestBuild')}
          description={t('settings.aboutLatestBuildSubtitle')}
          accessibilityLabel={[
            t('settings.aboutLatestBuild'),
            t('settings.aboutLatestBuildSubtitle'),
            RELEASES_URL,
          ]
            .filter(Boolean)
            .join('，')}
          onPress={() => open(RELEASES_URL)}
          last
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.aboutDiagnostics')}
      </Text>
      <Card style={styles.card}>
        <Text selectable style={[styles.diagnostics, { color: theme.colors.textSecondary }]}>
          {failureCount > 0
            ? t('settings.aboutStorageFailures', { count: failureCount })
            : t('settings.aboutStorageFailuresNone')}
        </Text>
      </Card>
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 12, paddingBottom: 8 },
  icon: { width: 88, height: 88, borderRadius: 22, borderCurve: 'continuous' },
  appName: {
    fontSize: FONT_SIZE.display,
    fontWeight: FONT_WEIGHT.heavy,
    marginTop: 14,
    letterSpacing: -0.4,
  },
  version: { ...TYPE_SCALE.fieldHelper, marginTop: 4, fontVariant: ['tabular-nums'] },
  explainer: {
    ...TYPE_SCALE.rowDescription,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 320,
  },
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: { paddingVertical: 2 },
  diagnostics: { ...TYPE_SCALE.rowDescription, lineHeight: 19, paddingVertical: 10 },
});
