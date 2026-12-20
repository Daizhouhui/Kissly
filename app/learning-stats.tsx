import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { computeLearningStats } from '../src/core/learningStats';
import { useAppStore } from '../src/core/store';
import {
  computeTodayProgress,
  dailyGoalProgressCopy,
  reminderCopy,
} from '../src/core/reminder';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { Card, NavHeader, SectionTitle } from '../src/ui/components';
import { useAppTheme } from '../src/ui/theme';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


export default function LearningStatsScreen() {
  const { t, lang } = useI18n();
  const theme = useAppTheme();
  const settings = useAppStore((state) => state.settings);
  const history = useAppStore((state) => state.history);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);

  const stats = useMemo(
    () =>
      computeLearningStats({
        history,
        vocabulary,
        sentenceFavorites: sentenceFavorites ?? [],
      }),
    [history, vocabulary, sentenceFavorites]
  );

  const goalProgress = useMemo(
    () =>
      computeTodayProgress({
        vocabulary,
        sentenceFavorites: sentenceFavorites ?? [],
        dailyWordGoal: settings.dailyWordGoal,
        dailySentenceGoal: settings.dailySentenceGoal,
      }),
    [vocabulary, sentenceFavorites, settings.dailyWordGoal, settings.dailySentenceGoal]
  );
  const maxDaily = Math.max(1, ...stats.daily.map((item) => item.count));
  const minutes = Math.round(stats.weeklyWatchSeconds / 60);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={tr("学习统计")} subtitle={tr("近 7 天学习记录与连续学习天数")} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
        <Card style={{ padding: 20, alignItems: 'center' }}>
          <View style={[styles.streakRing, { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary }]}>
            <Text style={{ color: theme.colors.primary, fontSize: 34, fontWeight: '900' }}>
              {stats.streakDays}
            </Text>
            <Text style={{ color: theme.colors.primary, fontSize: 11, fontWeight: '700' }}>{tr("连续天数")}</Text>
          </View>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, marginTop: 12, textAlign: 'center' }}>
            {tr("收藏生词、收藏句子或观看视频都会计入当天学习")}</Text>
        </Card>

        <View style={styles.grid}>
          <StatCard label={tr("今日新词")} value={`${stats.todayWords}`} icon="book-outline" />
          <StatCard label={tr("今日句收藏")} value={`${stats.todaySentences}`} icon="chatbubble-ellipses-outline" />
          <StatCard label={tr("本周观看")} value={tr("{minutes} 分钟", { minutes })} icon="time-outline" />
          <StatCard label={tr("本周新词")} value={`${stats.weeklyWords}`} icon="sparkles-outline" />
        </View>

        <SectionTitle title={t('studyPlan.goalCard')} />
        <Card style={{ padding: 16 }}>
          <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800' }}>
            {dailyGoalProgressCopy(goalProgress, lang)}
          </Text>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 4 }}>
            {reminderCopy(goalProgress, lang)}
          </Text>
          <GoalBar
            label={t('studyPlan.words')}
            done={goalProgress.wordDone}
            goal={goalProgress.wordGoal}
            percent={goalProgress.wordPercent}
            color={theme.colors.primary}
          />
          <GoalBar
            label={t('studyPlan.sentences')}
            done={goalProgress.sentenceDone}
            goal={goalProgress.sentenceGoal}
            percent={goalProgress.sentencePercent}
            color={theme.colors.success}
          />
        </Card>

        <SectionTitle title={tr("近 7 天学习活跃度")} />
        <Card style={{ padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 130 }}>
            {stats.daily.map((item) => {
              const height = Math.max(6, Math.round((item.count / maxDaily) * 96));
              return (
                <View key={item.dayKey} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: theme.colors.textTertiary, fontSize: 10 }}>{item.count}</Text>
                  <View
                    style={{
                      width: 18,
                      height,
                      borderRadius: 6,
                      backgroundColor: item.count > 0 ? theme.colors.primary : theme.colors.surfaceAlt,
                    }}
                  />
                  <Text style={{ color: theme.colors.textSecondary, fontSize: 11 }}>{tr("周")}{item.label}</Text>
                </View>
              );
            })}
          </View>
        </Card>

        <SectionTitle title={tr("累计")} />
        <Card style={{ padding: 4 }}>
          <RowLine label={tr("生词本总数")} value={tr("{count} 个", { count: stats.totalWords })} />
          <RowLine label={tr("句收藏总数")} value={tr("{count} 条", { count: stats.totalSentences })} last />
        </Card>
      </ScrollView>
    </View>
  );
}

function GoalBar({
  label,
  done,
  goal,
  percent,
  color,
}: {
  label: string;
  done: number;
  goal: number;
  percent: number;
  color: string;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ marginTop: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{label}</Text>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
          {done} / {goal}
        </Text>
      </View>
      <View style={{ height: 7, borderRadius: RADIUS.pill, backgroundColor: theme.colors.surfaceAlt }}>
        <View
          style={{
            height: 7,
            width: `${percent}%` as any,
            borderRadius: RADIUS.pill,
            backgroundColor: color,
          }}
        />
      </View>
    </View>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: any;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ width: '48%' }}>
      <Card style={{ padding: 14 }}>
        <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
          <Ionicons name={icon} size={19} color={theme.colors.primary} />
        </View>
        <Text style={{ color: theme.colors.text, fontSize: 21, fontWeight: '900', marginTop: 10 }}>{value}</Text>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, marginTop: 2 }}>{label}</Text>
      </Card>
    </View>
  );
}

function RowLine({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 14,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <Text style={{ color: theme.colors.text, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  streakRing: {
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});