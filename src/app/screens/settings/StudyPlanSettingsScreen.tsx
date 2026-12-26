import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { err, ok, type Result } from '@/src/core/foundation';
import {
  computeTodayProgress,
  formatReminderTime,
  isValidReminderTime,
  nextReminderAt,
  parseReminderTime,
  type HistoryItem,
  type SentenceFavorite,
  type WordEntry,
} from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning, settingsStore, useSettings } from '@/src/app/runtime/services';
import {
  getDailyReminderScheduled,
  syncDailyReminder,
} from '@/src/app/notifications/dailyReminder';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { presentError } from '@/src/app/errors/presentError';
import { formatDateTime } from '@/src/app/format';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  SettingCustomRow,
  SettingSwitchRow,
  Stepper,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

type PlanData = {
  vocabulary: WordEntry[];
  sentences: SentenceFavorite[];
  history: HistoryItem[];
};

export default function StudyPlanSettingsScreen() {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [timeInput, setTimeInput] = useState(settings.dailyReminderTime);
  const [timeError, setTimeError] = useState('');
  const [scheduled, setScheduled] = useState(false);
  const [busy, setBusy] = useState(false);

  const resource = useAsyncResource(async (): Promise<Result<PlanData>> => {
    const [vocabulary, sentences, history] = await Promise.all([
      learning.vocabulary.list(),
      learning.sentences.list(),
      learning.history.list(),
    ]);
    if (!vocabulary.ok) return err(vocabulary.error);
    if (!sentences.ok) return err(sentences.error);
    if (!history.ok) return err(history.error);
    return ok({ vocabulary: vocabulary.value, sentences: sentences.value, history: history.value });
  }, []);
  const reload = resource.reload;

  useFocusEffect(
    useCallback(() => {
      reload();
      void getDailyReminderScheduled().then(setScheduled);
    }, [reload]),
  );

  const data = resource.state.status === 'data' ? resource.state.value : null;
  const progress = useMemo(
    () =>
      computeTodayProgress({
        vocabulary: data?.vocabulary ?? [],
        sentenceFavorites: data?.sentences ?? [],
        dailyWordGoal: settings.dailyWordGoal,
        dailySentenceGoal: settings.dailySentenceGoal,
      }),
    [data, settings.dailyWordGoal, settings.dailySentenceGoal],
  );

  const patch = async (
    value: Partial<{
      dailyWordGoal: number;
      dailySentenceGoal: number;
      dailyReminderEnabled: boolean;
      dailyReminderTime: string;
    }>,
  ) => {
    const result = await settingsStore.patch(value);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
      return false;
    }
    return true;
  };

  const applyReminder = async (enabled: boolean, time: string) => {
    const result = await syncDailyReminder(enabled, time, lang);
    if (result.status === 'scheduled') {
      setScheduled(true);
      toast.success(t('settings.studyPlanScheduledToast', { time: formatReminderTime(result) }));
    } else if (result.status === 'disabled') {
      setScheduled(false);
      toast.info(t('settings.studyPlanDisabledToast'));
    } else if (result.status === 'denied') {
      setScheduled(false);
      toast.info(t('settings.studyPlanDeniedToast'));
    } else {
      setScheduled(false);
      toast.error(t('settings.studyPlanFailedToast', { message: result.message }));
    }
  };

  const toggleReminder = async (value: boolean) => {
    setBusy(true);
    const saved = await patch({ dailyReminderEnabled: value });
    if (saved) await applyReminder(value, settings.dailyReminderTime);
    setBusy(false);
  };

  const saveTime = async () => {
    const trimmed = timeInput.trim();
    if (!isValidReminderTime(trimmed)) {
      setTimeError(t('settings.studyPlanBadTime'));
      return;
    }
    setTimeError('');
    setBusy(true);
    const normalized = formatReminderTime(parseReminderTime(trimmed));
    const saved = await patch({ dailyReminderTime: normalized });
    if (saved) {
      setTimeInput(normalized);
      toast.success(t('settings.studyPlanTimeSaved'));
      if (settings.dailyReminderEnabled) await applyReminder(true, normalized);
    }
    setBusy(false);
  };

  const nextAt = settings.dailyReminderEnabled ? nextReminderAt(settings.dailyReminderTime) : 0;

  return (
    <SettingsScaffold
      title={t('settings.studyPlanTitle')}
      subtitle={t('settings.studyPlanSubtitle')}
    >
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.studyPlanToday')}
      </Text>
      <Card style={styles.card}>
        <Text style={[styles.goalCopy, { color: theme.colors.text }]}>
          {t('learning.goalProgress', {
            words: progress.wordDone,
            wordGoal: progress.wordGoal,
            sentences: progress.sentenceDone,
            sentenceGoal: progress.sentenceGoal,
          })}
        </Text>
        <Text style={[styles.goalHint, { color: theme.colors.textSecondary }]}>
          {progress.completed
            ? t('settings.studyPlanCompleted')
            : t('settings.studyPlanInProgress')}
        </Text>
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.studyPlanDailyGoals')}
      </Text>
      <Card style={styles.card}>
        <SettingCustomRow label={t('settings.studyPlanDailyWords')}>
          <Stepper
            label={t('settings.studyPlanDailyWords')}
            value={settings.dailyWordGoal}
            min={1}
            max={100}
            step={1}
            onChange={(value) => void patch({ dailyWordGoal: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow label={t('settings.studyPlanDailySentences')}>
          <Stepper
            label={t('settings.studyPlanDailySentences')}
            value={settings.dailySentenceGoal}
            min={1}
            max={100}
            step={1}
            onChange={(value) => void patch({ dailySentenceGoal: value })}
          />
        </SettingCustomRow>
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.studyPlanReminderSection')}
      </Text>
      <Card style={styles.card}>
        <SettingSwitchRow
          label={t('settings.studyPlanReminderTitle')}
          description={t('settings.studyPlanReminderHint')}
          value={settings.dailyReminderEnabled}
          onValueChange={(value) => void toggleReminder(value)}
        />
        <View style={styles.timeBlock}>
          <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
            {t('settings.studyPlanReminderTime')}
          </Text>
          <View style={styles.timeRow}>
            <TextInput
              value={timeInput}
              onChangeText={(value) => {
                setTimeInput(value);
                setTimeError('');
              }}
              placeholder="20:00"
              placeholderTextColor={theme.colors.textTertiary}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              accessibilityLabel={t('a11y.timeField')}
              style={[
                styles.timeInput,
                {
                  color: theme.colors.text,
                  borderColor: timeError ? theme.colors.danger : theme.colors.border,
                  backgroundColor: theme.colors.surface,
                },
              ]}
            />
            <AppButton
              label={t('settings.studyPlanSaveTime')}
              tone="secondary"
              compact
              busy={busy}
              onPress={() => void saveTime()}
              accessibilityLabel={t('a11y.saveTime')}
            />
          </View>
          {timeError ? (
            <Text style={[styles.errorText, { color: theme.colors.danger }]}>{timeError}</Text>
          ) : null}
          <Text style={[styles.statusText, { color: theme.colors.textSecondary }]}>
            {settings.dailyReminderEnabled
              ? scheduled && nextAt > 0
                ? t('settings.studyPlanScheduled', { time: formatDateTime(nextAt, lang) })
                : t('settings.studyPlanWaitingPermission')
              : t('settings.studyPlanDisabledToast')}
          </Text>
        </View>
      </Card>
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  groupTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  card: { paddingVertical: 2, marginBottom: 4 },
  goalCopy: { fontSize: 14, fontWeight: '700', paddingTop: 10, lineHeight: 20 },
  goalHint: { fontSize: 12.5, lineHeight: 18, paddingBottom: 10, paddingTop: 4 },
  timeBlock: { paddingVertical: 10, gap: 8 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeInput: {
    width: 96,
    minHeight: 48,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  errorText: { fontSize: 12.5, lineHeight: 18 },
  statusText: { fontSize: 12.5, lineHeight: 18 },
});
