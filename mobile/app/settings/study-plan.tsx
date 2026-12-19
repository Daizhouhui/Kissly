import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  getDailyReminderScheduled,
  syncDailyReminder,
} from '../../src/core/notifications';
import {
  computeDailyProgress,
  formatReminderTime,
  nextReminderAt,
  parseReminderTime,
  reminderCopy,
} from '../../src/core/reminder';
import { useAppStore } from '../../src/core/store';
import { RADIUS } from '../../src/tokens';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SettingSwitch, SectionTitle } from '../../src/ui/components';
import { useAppTheme } from '../../src/ui/theme';
import { useI18n } from '../../src/ui/use-i18n';

const Pressable = AppPressable;

function Stepper({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={[styles.stepper, { backgroundColor: theme.colors.surfaceAlt }]}>
      <Pressable
        onPress={() => onChange(Math.max(min, value - 1))}
        style={styles.stepBtn}
        hitSlop={6}
      >
        <Ionicons name="remove" size={18} color={theme.colors.text} />
      </Pressable>
      <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '800', minWidth: 36, textAlign: 'center' }}>
        {value}
      </Text>
      <Pressable
        onPress={() => onChange(Math.min(max, value + 1))}
        style={styles.stepBtn}
        hitSlop={6}
      >
        <Ionicons name="add" size={18} color={theme.colors.text} />
      </Pressable>
    </View>
  );
}

export default function StudyPlanScreen() {
  const theme = useAppTheme();
  const { t, lang } = useI18n();
  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);
  const [timeText, setTimeText] = useState(settings.dailyReminderTime);
  const [scheduled, setScheduled] = useState(false);

  useEffect(() => {
    void getDailyReminderScheduled().then(setScheduled);
  }, []);

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);
  const progress = computeDailyProgress({
    wordDone: vocabulary.filter((item) => item.createdAt >= todayStart).length,
    sentenceDone: sentenceFavorites.filter((item) => item.savedAt >= todayStart).length,
    wordGoal: settings.dailyWordGoal,
    sentenceGoal: settings.dailySentenceGoal,
  });
  const clock = parseReminderTime(timeText);
  const nextAt = nextReminderAt(formatReminderTime(clock));

  const applyReminder = async (enabled: boolean, time = timeText) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      toast.error(t('studyPlan.badTime'));
      return;
    }
    const result = await syncDailyReminder(enabled, time);
    if (result.status === 'scheduled') {
      setScheduled(true);
      toast.success(t('studyPlan.scheduledToast').replace('{time}', time));
    } else if (result.status === 'disabled') {
      setScheduled(false);
      toast.info(t('studyPlan.disabledToast'));
    } else if (result.status === 'denied') {
      setScheduled(false);
      patchSettings({ dailyReminderEnabled: false });
      toast.error(t('studyPlan.deniedToast'));
    } else {
      setScheduled(false);
      toast.error(t('studyPlan.failedToast').replace('{message}', String(result.message)));
    }
  };

  const commitTime = () => {
    const normalized = formatReminderTime(parseReminderTime(timeText));
    setTimeText(normalized);
    patchSettings({ dailyReminderTime: normalized });
    if (settings.dailyReminderEnabled) {
      void applyReminder(true, normalized);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={t('studyPlan.title')} subtitle={t('studyPlan.subtitle')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 50, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
        <Card style={{ padding: 16 }}>
          <View style={{ flexDirection: 'column' }}>
            <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '800' }}>{t('studyPlan.today')}</Text>
            <Text style={{ color: progress.completed ? theme.colors.success : theme.colors.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 4, lineHeight: 18 }}>
              {progress.completed ? t('studyPlan.completed') : reminderCopy(progress, lang)}
            </Text>
          </View>
          <View style={{ marginTop: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{t('studyPlan.words')}</Text>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
                {progress.wordDone} / {progress.wordGoal}
              </Text>
            </View>
            <View style={{ height: 7, borderRadius: RADIUS.pill, backgroundColor: theme.colors.surfaceAlt }}>
              <View style={{ height: 7, width: `${progress.wordPercent}%` as any, borderRadius: RADIUS.pill, backgroundColor: theme.colors.primary }} />
            </View>
          </View>
          <View style={{ marginTop: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{t('studyPlan.sentences')}</Text>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
                {progress.sentenceDone} / {progress.sentenceGoal}
              </Text>
            </View>
            <View style={{ height: 7, borderRadius: RADIUS.pill, backgroundColor: theme.colors.surfaceAlt }}>
              <View style={{ height: 7, width: `${progress.sentencePercent}%` as any, borderRadius: RADIUS.pill, backgroundColor: theme.colors.success }} />
            </View>
          </View>
        </Card>

        <SectionTitle title={t('studyPlan.dailyGoals')} />
        <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
          <View style={styles.row}>
            <Text style={{ color: theme.colors.text, fontSize: 14.5 }}>{t('studyPlan.dailyWords')}</Text>
            <Stepper
              value={settings.dailyWordGoal}
              min={1}
              max={100}
              onChange={(next) => patchSettings({ dailyWordGoal: next })}
            />
          </View>
          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <Text style={{ color: theme.colors.text, fontSize: 14.5 }}>{t('studyPlan.dailySentences')}</Text>
            <Stepper
              value={settings.dailySentenceGoal}
              min={1}
              max={50}
              onChange={(next) => patchSettings({ dailySentenceGoal: next })}
            />
          </View>
        </Card>

        <SectionTitle title={t('studyPlan.reminderSection')} />
        <Card style={{ padding: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ color: theme.colors.text, fontSize: 14.5, fontWeight: '700' }}>{t('studyPlan.reminderTitle')}</Text>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, marginTop: 3, lineHeight: 17 }}>
                {settings.dailyReminderEnabled
                  ? scheduled
                    ? t('studyPlan.scheduled').replace('{time}', new Date(nextAt).toLocaleString(lang, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))
                    : t('studyPlan.waitingPermission')
                  : t('studyPlan.reminderHint')}
              </Text>
            </View>
            <SettingSwitch
              value={settings.dailyReminderEnabled}
              onValueChange={() => {
                const next = !settings.dailyReminderEnabled;
                patchSettings({ dailyReminderEnabled: next });
                void applyReminder(next);
              }}
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 }}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>{t('studyPlan.reminderTime')}</Text>
            <TextInput
              value={timeText}
              onChangeText={setTimeText}
              onBlur={commitTime}
              onSubmitEditing={commitTime}
              placeholder="20:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              style={[
                styles.timeInput,
                {
                  color: theme.colors.text,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceAlt,
                },
              ]}
            />
            <Pressable
              onPress={commitTime}
              style={[styles.saveBtn, { backgroundColor: theme.colors.primarySoft }]}
            >
              <Text style={{ color: theme.colors.primary, fontSize: 12.5, fontWeight: '800' }}>{t('studyPlan.saveTime')}</Text>
            </Pressable>
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#88888833',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.pill,
    paddingHorizontal: 6,
    height: 36,
    gap: 4,
  },
  stepBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeInput: {
    width: 82,
    height: 38,
    borderRadius: RADIUS.control,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  saveBtn: {
    height: 36,
    paddingHorizontal: 13,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
