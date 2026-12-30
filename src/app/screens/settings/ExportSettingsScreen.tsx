import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { redactSettingsForExport, type Settings } from '@/src/core/settings';
import { TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning, settingsStore, subscriptions, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { parseSettingsImport } from '@/src/app/facades/syncFacade';
import { pickTextFile, shareTextFile } from '@/src/app/files/fileTransfer';
import { favoritesToCsv, historyToCsv, sentencesToCsv } from '@/src/app/files/csvExport';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ConfirmDialog,
  SettingActionRow,
  SettingCustomRow,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

type ExportKind =
  'history' | 'favorites' | 'subscriptions' | 'vocabulary' | 'sentences' | 'settings';

export default function ExportSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [busyKind, setBusyKind] = useState<ExportKind | null>(null);
  const [importing, setImporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<Settings | null>(null);
  const [applying, setApplying] = useState(false);
  const importTriggerRef = useRef<unknown>(null);

  const share = async (filename: string, content: string, mimeType: string, title: string) => {
    const shared = await shareTextFile(filename, content, mimeType, title);
    if (shared === 'unavailable') toast.info(t('common.shareUnavailable'));
  };

  const exportHistory = async () => {
    setBusyKind('history');
    try {
      const listed = await learning.history.list();
      if (!listed.ok) {
        toast.error(
          t('subscriptions.exportFailed', { message: presentError(listed.error, t).message }),
        );
        return;
      }
      if (listed.value.length === 0) {
        toast.info(t('settings.exportEmptyHistory'));
        return;
      }
      await share(
        'kissly-history.csv',
        historyToCsv(listed.value),
        'text/csv',
        t('settings.exportHistory'),
      );
      toast.success(t('common.exportSuccess'));
    } catch (error) {
      toast.error(t('subscriptions.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setBusyKind(null);
    }
  };

  const exportFavorites = async () => {
    setBusyKind('favorites');
    try {
      const listed = await learning.favorites.list();
      if (!listed.ok) {
        toast.error(
          t('subscriptions.exportFailed', { message: presentError(listed.error, t).message }),
        );
        return;
      }
      if (listed.value.length === 0) {
        toast.info(t('settings.exportEmptyFavorites'));
        return;
      }
      await share(
        'kissly-favorites.csv',
        favoritesToCsv(listed.value),
        'text/csv',
        t('settings.exportFavorites'),
      );
      toast.success(t('common.exportSuccess'));
    } catch (error) {
      toast.error(t('subscriptions.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setBusyKind(null);
    }
  };

  const exportSubscriptions = async () => {
    setBusyKind('subscriptions');
    try {
      const result = await subscriptions.exportCsv();
      if (!result.ok) {
        toast.error(
          t('subscriptions.exportFailed', { message: presentError(result.error, t).message }),
        );
        return;
      }
      const listed = await subscriptions.list();
      if (listed.ok && listed.value.length === 0) {
        toast.info(t('settings.exportEmptySubscriptions'));
        return;
      }
      await share(
        'kissly-subscriptions.csv',
        result.value,
        'text/csv',
        t('settings.exportSubscriptions'),
      );
      toast.success(t('common.exportSuccess'));
    } catch (error) {
      toast.error(t('subscriptions.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setBusyKind(null);
    }
  };

  const exportVocabulary = async (kind: 'csv' | 'anki') => {
    setBusyKind('vocabulary');
    try {
      const result =
        kind === 'csv'
          ? await learning.vocabulary.exportCsv()
          : await learning.vocabulary.exportAnkiTsv();
      if (!result.ok) {
        toast.error(
          t('vocabulary.exportFailed', { message: presentError(result.error, t).message }),
        );
        return;
      }
      const listed = await learning.vocabulary.list();
      if (listed.ok && listed.value.length === 0) {
        toast.info(t('settings.exportEmptyVocabulary'));
        return;
      }
      await share(
        kind === 'csv' ? 'kissly-vocabulary.csv' : 'kissly-vocabulary-anki.txt',
        result.value,
        kind === 'csv' ? 'text/csv' : 'text/tab-separated-values',
        t('settings.exportVocabularyTitle'),
      );
      toast.success(t('common.exportSuccess'));
    } catch (error) {
      toast.error(t('vocabulary.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setBusyKind(null);
    }
  };

  const exportSentences = async () => {
    setBusyKind('sentences');
    try {
      const listed = await learning.sentences.list();
      if (!listed.ok) {
        toast.error(
          t('subscriptions.exportFailed', { message: presentError(listed.error, t).message }),
        );
        return;
      }
      if (listed.value.length === 0) {
        toast.info(t('settings.exportEmptySentences'));
        return;
      }
      await share(
        'kissly-sentences.csv',
        sentencesToCsv(listed.value),
        'text/csv',
        t('settings.exportSentences'),
      );
      toast.success(t('common.exportSuccess'));
    } catch (error) {
      toast.error(t('subscriptions.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setBusyKind(null);
    }
  };

  const exportSettings = async () => {
    setBusyKind('settings');
    try {
      const payload = {
        app: 'Kissly',
        version: 1,
        exportedAt: Date.now(),
        settings: redactSettingsForExport(settings),
      };
      await share(
        'kissly-settings.json',
        JSON.stringify(payload, null, 2),
        'application/json',
        t('settings.exportSettingsTitle'),
      );
      toast.success(t('settings.exportSettingsDone'));
    } catch (error) {
      toast.error(t('subscriptions.exportFailed', { message: presentError(error, t).message }));
    } finally {
      setBusyKind(null);
    }
  };

  const pickImport = async () => {
    setImporting(true);
    try {
      const file = await pickTextFile(['application/json', 'text/plain', '*/*']);
      if (!file) return;
      const parsed = parseSettingsImport(file.content);
      if (!parsed.ok) {
        const key =
          parsed.error === 'invalid-json'
            ? 'settings.exportImportInvalidJson'
            : parsed.error === 'invalid-settings'
              ? 'settings.exportImportInvalidSettings'
              : 'settings.exportImportInvalidFormat';
        toast.error(t(key));
        return;
      }
      setPendingImport(parsed.settings);
    } catch (error) {
      toast.error(t('settings.exportReadFailed', { message: presentError(error, t).message }));
    } finally {
      setImporting(false);
    }
  };

  const applyImport = async () => {
    if (!pendingImport) return;
    setApplying(true);
    const merged: Settings = {
      ...pendingImport,
      webdav: { ...pendingImport.webdav, password: settings.webdav.password },
    };
    const result = await settingsStore.replace(merged);
    setApplying(false);
    setPendingImport(null);
    if (result.ok) toast.success(t('settings.exportImportSuccess'));
    else
      toast.error(
        t('settings.exportImportFailed', { message: presentError(result.error, t).message }),
      );
  };

  return (
    <SettingsScaffold title={t('settings.exportTitle')} subtitle={t('settings.exportSubtitle')}>
      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.exportHistory')}
          description={t('settings.exportHistorySubtitle')}
          busy={busyKind === 'history'}
          onPress={() => void exportHistory()}
        />
        <SettingActionRow
          label={t('settings.exportFavorites')}
          description={t('settings.exportFavoritesSubtitle')}
          busy={busyKind === 'favorites'}
          onPress={() => void exportFavorites()}
        />
        <SettingActionRow
          label={t('settings.exportSubscriptions')}
          description={t('settings.exportSubscriptionsSubtitle')}
          busy={busyKind === 'subscriptions'}
          onPress={() => void exportSubscriptions()}
        />
        <SettingCustomRow
          label={t('settings.exportVocabulary')}
          description={t('settings.exportVocabularySubtitle')}
        >
          <View style={styles.inlineButtons}>
            <AppButton
              label={t('settings.exportCsv')}
              tone="secondary"
              compact
              busy={busyKind === 'vocabulary'}
              onPress={() => void exportVocabulary('csv')}
              accessibilityLabel={t('a11y.exportFormat', { format: t('settings.exportCsv') })}
            />
            <AppButton
              label={t('settings.exportAnki')}
              tone="secondary"
              compact
              busy={busyKind === 'vocabulary'}
              onPress={() => void exportVocabulary('anki')}
              accessibilityLabel={t('a11y.exportFormat', { format: t('settings.exportAnki') })}
            />
          </View>
        </SettingCustomRow>
        <SettingActionRow
          label={t('settings.exportSentences')}
          description={t('settings.exportSentencesSubtitle')}
          busy={busyKind === 'sentences'}
          onPress={() => void exportSentences()}
        />
        <SettingActionRow
          label={t('settings.exportSettings')}
          description={t('settings.exportSettingsSubtitle')}
          busy={busyKind === 'settings'}
          onPress={() => void exportSettings()}
          last
        />
      </Card>

      <Card style={styles.card}>
        <SettingActionRow
          label={t('settings.exportImportSettings')}
          description={t('settings.exportImportSettingsSubtitle')}
          busy={importing}
          onPress={() => void pickImport()}
          last
          triggerRef={importTriggerRef}
        />
      </Card>

      <View style={styles.hintWrap}>
        <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>
          {t('settings.exportCsvHint')}
        </Text>
      </View>

      <ConfirmDialog
        visible={pendingImport !== null}
        title={t('settings.exportImportTitle')}
        message={t('settings.exportImportBody')}
        confirmLabel={t('settings.exportImportAction')}
        cancelLabel={t('settings.exportCancel')}
        busy={applying}
        onConfirm={() => void applyImport()}
        onCancel={() => setPendingImport(null)}
        returnFocusRef={importTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 2, marginBottom: 10 },
  inlineButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  hintWrap: { paddingHorizontal: 6, paddingTop: 4 },
  hint: { ...TYPE_SCALE.fieldHelper, lineHeight: 19 },
});
