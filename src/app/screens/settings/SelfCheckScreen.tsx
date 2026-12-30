import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '@/src/app/i18n/useI18n';
import { presentError } from '@/src/app/errors/presentError';
import { http, kv, sync, useSettings } from '@/src/app/runtime/services';
import { checkReleaseSource } from '@/src/app/root/UpdateCheckService';
import { runSelfCheck, type SelfCheckItem, type SelfCheckStatus } from '@/src/app/root/selfCheck';
import { isAllowedYoutubeProbeUrl, YOUTUBE_LOGIN_PROBE_URL } from '@/src/app/facades/youtubeProbe';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { AppButton, Card } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

const STATUS_ICON: Record<SelfCheckStatus, keyof typeof Ionicons.glyphMap> = {
  pass: 'checkmark-circle',
  fail: 'close-circle',
  warn: 'alert-circle',
  skip: 'remove-circle-outline',
};

export default function SelfCheckScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [running, setRunning] = useState(false);
  const [items, setItems] = useState<SelfCheckItem[] | null>(null);

  const run = async () => {
    setRunning(true);
    try {
      const results = await runSelfCheck(
        {
          isWeb: Platform.OS === 'web',
          getOrientation: async () => Number(await ScreenOrientation.getOrientationAsync()),
          kv,
          webdavEnabled: settings.webdav.enabled,
          testWebdav: () => sync.testConnection(),
          checkUpdateSource: () => checkReleaseSource(http),
          isAllowedProbe: isAllowedYoutubeProbeUrl,
          probeUrl: YOUTUBE_LOGIN_PROBE_URL,
          now: () => Date.now(),
        },
        t,
      );
      setItems(results);
    } catch (error) {
      toast.error(presentError(error, t).message);
    } finally {
      setRunning(false);
    }
  };

  const statusLabel = (status: SelfCheckStatus): string => {
    switch (status) {
      case 'pass':
        return t('settings.selfCheckPass');
      case 'fail':
        return t('settings.selfCheckFail');
      case 'warn':
        return t('settings.selfCheckWarn');
      default:
        return t('settings.selfCheckSkip');
    }
  };

  const statusColor = (status: SelfCheckStatus): string => {
    switch (status) {
      case 'pass':
        return theme.colors.success;
      case 'fail':
        return theme.colors.danger;
      case 'warn':
        return theme.colors.warning;
      default:
        return theme.colors.textTertiary;
    }
  };

  const copyDiagnostics = async () => {
    if (!items) return;
    const lines = items.map(
      (item) =>
        `[${item.status.toUpperCase()}] ${t(item.labelKey)}: ${item.detail} (${t('settings.selfCheckDuration', { ms: item.durationMs })})`,
    );
    await Clipboard.setStringAsync(lines.join('\n'));
    toast.success(t('settings.selfCheckCopied'));
  };

  const passCount = items?.filter((item) => item.status === 'pass').length ?? 0;
  const failCount = items?.filter((item) => item.status === 'fail').length ?? 0;

  return (
    <SettingsScaffold
      title={t('settings.selfCheckTitle')}
      subtitle={t('settings.selfCheckSubtitle')}
    >
      <Card style={styles.introCard}>
        <Text style={[styles.intro, { color: theme.colors.textSecondary }]}>
          {t('settings.selfCheckIntro')}
        </Text>
        <AppButton
          label={running ? t('settings.selfCheckRunning') : t('settings.selfCheckRun')}
          busy={running}
          onPress={() => void run()}
          accessibilityLabel={t('a11y.runSelfCheckButton')}
          style={styles.runButton}
        />
        {items ? (
          <Text style={[styles.summary, { color: theme.colors.text }]}>
            {t('settings.selfCheckPassCount', { pass: passCount, fail: failCount })}
          </Text>
        ) : null}
      </Card>

      {items ? (
        <Card style={styles.card}>
          {items.map((item, index) => {
            const last = index === items.length - 1;
            const color = statusColor(item.status);
            return (
              <View
                key={item.id}
                accessible
                accessibilityLabel={t('a11y.selfCheckItem', {
                  label: t(item.labelKey),
                  status: statusLabel(item.status),
                  detail: item.detail,
                })}
                style={[
                  styles.itemRow,
                  !last && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.divider,
                  },
                ]}
              >
                <Ionicons name={STATUS_ICON[item.status]} size={22} color={color} />
                <View style={styles.flex}>
                  <View style={styles.itemHeader}>
                    <Text
                      numberOfLines={1}
                      style={[styles.itemLabel, { color: theme.colors.text }]}
                    >
                      {t(item.labelKey)}
                    </Text>
                    <Text style={[styles.itemStatus, { color }]}>{statusLabel(item.status)}</Text>
                  </View>
                  <Text
                    selectable
                    style={[styles.itemDetail, { color: theme.colors.textSecondary }]}
                  >
                    {item.detail}
                  </Text>
                  <Text style={[styles.itemDuration, { color: theme.colors.textTertiary }]}>
                    {t('settings.selfCheckDuration', { ms: item.durationMs })}
                  </Text>
                </View>
              </View>
            );
          })}
        </Card>
      ) : null}

      {items ? (
        <AppButton
          label={t('settings.selfCheckCopy')}
          tone="secondary"
          onPress={() => void copyDiagnostics()}
          accessibilityLabel={t('a11y.copyDiagnosticsButton')}
          style={styles.copyButton}
        />
      ) : null}
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  introCard: { gap: 10, marginBottom: 10 },
  intro: { ...TYPE_SCALE.rowDescription },
  runButton: { alignSelf: 'flex-start' },
  summary: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.bold,
    fontVariant: ['tabular-nums'],
  },
  card: { paddingVertical: 2, marginBottom: 10 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 12,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemLabel: { ...TYPE_SCALE.rowTitle, fontWeight: FONT_WEIGHT.bold, flex: 1 },
  itemStatus: {
    ...TYPE_SCALE.fieldLabel,
    fontWeight: FONT_WEIGHT.heavy,
    flexShrink: 0,
  },
  itemDetail: { ...TYPE_SCALE.rowDescription, lineHeight: 19, marginTop: 3 },
  itemDuration: { fontSize: FONT_SIZE.caption, marginTop: 3, fontVariant: ['tabular-nums'] },
  copyButton: { marginTop: 2 },
});
