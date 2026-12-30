import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { err, ok, type Result } from '@/src/core/foundation';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import {
  computeLearningStats,
  computeTodayProgress,
  type HistoryItem,
  type SentenceFavorite,
  type WordEntry,
} from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning, useSetting } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { asHref, settingsHref } from '@/src/app/nav/routes';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ErrorState,
  NavHeader,
  SectionTitle,
  Skeleton,
  SkeletonGrid,
} from '@/src/ui/components/index';

type StatsData = {
  history: HistoryItem[];
  vocabulary: WordEntry[];
  sentences: SentenceFavorite[];
};

export default function LearningStatsScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const dailyWordGoal = useSetting('dailyWordGoal');
  const dailySentenceGoal = useSetting('dailySentenceGoal');

  const resource = useAsyncResource(async (): Promise<Result<StatsData>> => {
    const [history, vocabulary, sentences] = await Promise.all([
      learning.history.list(),
      learning.vocabulary.list(),
      learning.sentences.list(),
    ]);
    if (!history.ok) return err(history.error);
    if (!vocabulary.ok) return err(vocabulary.error);
    if (!sentences.ok) return err(sentences.error);
    return ok({ history: history.value, vocabulary: vocabulary.value, sentences: sentences.value });
  }, []);

  const data = resource.state.status === 'data' ? resource.state.value : null;
  const stats = useMemo(
    () =>
      computeLearningStats({
        history: data?.history ?? [],
        vocabulary: data?.vocabulary ?? [],
        sentenceFavorites: data?.sentences ?? [],
      }),
    [data],
  );
  const goal = useMemo(
    () =>
      computeTodayProgress({
        vocabulary: data?.vocabulary ?? [],
        sentenceFavorites: data?.sentences ?? [],
        dailyWordGoal,
        dailySentenceGoal,
      }),
    [data, dailyWordGoal, dailySentenceGoal],
  );
  const maxDaily = Math.max(1, ...stats.daily.map((item) => item.count));
  const minutes = Math.round(stats.weeklyWatchSeconds / 60);

  const body = () => {
    if (resource.state.status === 'loading') return <StatsSkeleton bottomInset={insets.bottom} />;
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    return (
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <Card style={styles.streakCard}>
          <View
            style={[
              styles.streakRing,
              { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary },
            ]}
          >
            <Text style={[styles.streakValue, { color: theme.colors.primary }]}>
              {stats.streakDays}
            </Text>
            <Text style={[styles.streakLabel, { color: theme.colors.primary }]}>
              {t('stats.streakUnit')}
            </Text>
          </View>
          <Text style={[styles.streakHint, { color: theme.colors.textSecondary }]}>
            {t('stats.streakHint')}
          </Text>
        </Card>

        <View style={styles.grid}>
          <StatCard
            label={t('stats.todayWords')}
            value={String(stats.todayWords)}
            icon="book-outline"
          />
          <StatCard
            label={t('stats.todaySentences')}
            value={String(stats.todaySentences)}
            icon="chatbubble-ellipses-outline"
          />
          <StatCard
            label={t('stats.weeklyWatch')}
            value={t('stats.minutes', { minutes })}
            icon="time-outline"
          />
          <StatCard
            label={t('stats.weeklyWords')}
            value={String(stats.weeklyWords)}
            icon="sparkles-outline"
          />
        </View>

        <SectionTitle title={t('stats.goalTitle')} />
        <Card style={styles.goalCard}>
          <Text style={[styles.goalCopy, { color: theme.colors.text }]}>
            {t('learning.goalProgress', {
              words: goal.wordDone,
              wordGoal: goal.wordGoal,
              sentences: goal.sentenceDone,
              sentenceGoal: goal.sentenceGoal,
            })}
          </Text>
          <GoalBar
            label={t('stats.goalWords')}
            done={goal.wordDone}
            goal={goal.wordGoal}
            percent={goal.wordPercent}
            color={theme.colors.primary}
          />
          <GoalBar
            label={t('stats.goalSentences')}
            done={goal.sentenceDone}
            goal={goal.sentenceGoal}
            percent={goal.sentencePercent}
            color={theme.colors.success}
          />
          <AppButton
            label={t('stats.studyPlanLink')}
            tone="secondary"
            compact
            onPress={() => router.push(asHref(settingsHref('studyPlan')))}
            accessibilityLabel={t('a11y.openStudyPlan')}
            style={styles.goalButton}
          />
        </Card>

        <SectionTitle title={t('stats.activityTitle')} />
        <Card style={styles.chartCard}>
          <View style={styles.chartRow}>
            {stats.daily.map((item) => {
              const height = Math.max(6, Math.round((item.count / maxDaily) * 96));
              return (
                <View key={item.dayKey} style={styles.chartCol}>
                  <Text style={[styles.chartCount, { color: theme.colors.textTertiary }]}>
                    {item.count}
                  </Text>
                  <View
                    accessibilityRole="progressbar"
                    accessibilityLabel={t('stats.dayActivity', {
                      day: item.dayKey,
                      count: item.count,
                    })}
                    accessibilityValue={{ min: 0, max: maxDaily, now: item.count }}
                    style={[
                      styles.chartBar,
                      {
                        height,
                        backgroundColor:
                          item.count > 0 ? theme.colors.primary : theme.colors.skeleton,
                      },
                    ]}
                  />
                  <Text style={[styles.chartLabel, { color: theme.colors.textSecondary }]}>
                    {t(`stats.weekday${item.weekday}` as 'stats.weekday0')}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>

        <SectionTitle title={t('stats.totalTitle')} />
        <Card style={styles.totalCard}>
          <RowLine
            label={t('stats.totalWords')}
            value={t('stats.countItems', { count: stats.totalWords })}
          />
          <RowLine
            label={t('stats.totalSentences')}
            value={t('stats.countItems', { count: stats.totalSentences })}
          />
          <RowLine
            label={t('stats.totalWeeklySentences')}
            value={t('stats.countItems', { count: stats.weeklySentences })}
            last
          />
        </Card>
      </ScrollView>
    );
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      <NavHeader
        title={t('stats.title')}
        subtitle={t('stats.subtitle')}
        onBack={() => router.back()}
      />
      <View style={styles.flex}>{body()}</View>
    </View>
  );
}

/** 首屏加载骨架：圆环卡 + 2×2 统计卡组 + 目标卡 + 周统计图卡 + 汇总行卡占位。 */
function StatsSkeleton({ bottomInset }: { bottomInset: number }) {
  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: 40 + bottomInset }]}
      showsVerticalScrollIndicator={false}
    >
      <Card style={styles.streakCard}>
        <Skeleton width={116} height={116} shape="circle" />
        <Skeleton width="60%" height={12} radius={6} />
      </Card>

      <SkeletonGrid columns={2} count={4} variant="statCard" showIcon style={styles.grid} />

      <Skeleton width="32%" height={14} radius={7} style={styles.sectionBar} />
      <Card style={styles.goalCard}>
        <Skeleton width="82%" height={14} radius={7} />
        <Skeleton height={8} radius={999} />
        <Skeleton height={8} radius={999} />
        <Skeleton width={96} height={36} radius={999} />
      </Card>

      <Skeleton width="32%" height={14} radius={7} style={styles.sectionBar} />
      <Card style={styles.chartCard}>
        <View style={styles.chartRow}>
          {Array.from({ length: 7 }).map((_, index) => (
            <View key={index} style={styles.chartCol}>
              <Skeleton width={18} height={48} radius={6} />
            </View>
          ))}
        </View>
      </Card>

      <Card style={styles.totalCard}>
        <View style={styles.rowLine}>
          <Skeleton width="40%" height={13} radius={6} />
        </View>
        <View style={styles.rowLine}>
          <Skeleton width="40%" height={13} radius={6} />
        </View>
        <View style={styles.rowLine}>
          <Skeleton width="40%" height={13} radius={6} />
        </View>
      </Card>
    </ScrollView>
  );
}

function GoalBar(props: {
  label: string;
  done: number;
  goal: number;
  percent: number;
  color: string;
}) {
  const theme = useTheme();
  const width = `${Math.max(0, Math.min(100, props.percent))}%` as const;
  return (
    <View style={styles.goalBar}>
      <View style={styles.goalBarHeader}>
        <Text style={[styles.goalBarLabel, { color: theme.colors.textSecondary }]}>
          {props.label}
        </Text>
        <Text style={[styles.goalBarLabel, { color: theme.colors.textSecondary }]}>
          {props.done} / {props.goal}
        </Text>
      </View>
      <View style={[styles.goalTrack, { backgroundColor: theme.colors.skeleton }]}>
        <View style={[styles.goalFill, { width, backgroundColor: props.color }]} />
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
  icon: keyof typeof Ionicons.glyphMap;
}) {
  const theme = useTheme();
  return (
    <View style={styles.statCardWrap}>
      <Card style={styles.statCard}>
        <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
          <Ionicons name={icon} size={19} color={theme.colors.primary} />
        </View>
        <Text style={[styles.statValue, { color: theme.colors.text }]}>{value}</Text>
        <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
      </Card>
    </View>
  );
}

function RowLine({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.rowLine,
        !last && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.divider,
        },
      ]}
    >
      <Text style={[styles.rowLabel, { color: theme.colors.text }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: theme.colors.textSecondary }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  streakCard: { alignItems: 'center', padding: 22, gap: 12 },
  streakRing: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakValue: { ...TYPE_SCALE.statNumber, fontVariant: ['tabular-nums'] },
  streakLabel: { fontSize: FONT_SIZE.small, fontWeight: FONT_WEIGHT.bold },
  streakHint: { ...TYPE_SCALE.rowDescription, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  statCardWrap: { width: '48%', flexGrow: 1 },
  statCard: { padding: 14, gap: 4 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    ...TYPE_SCALE.statNumberSmall,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { fontSize: FONT_SIZE.small },
  goalCard: { gap: 10 },
  sectionBar: { marginTop: 22, marginBottom: 10, paddingHorizontal: 4 },
  goalCopy: { fontSize: FONT_SIZE.body, fontWeight: FONT_WEIGHT.bold, lineHeight: 20 },
  goalBar: { gap: 6 },
  goalBarHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  goalBarLabel: { ...TYPE_SCALE.fieldHelper, fontVariant: ['tabular-nums'] },
  goalTrack: { height: 8, borderRadius: 999, overflow: 'hidden' },
  goalFill: { height: 8, borderRadius: 999 },
  goalButton: { alignSelf: 'flex-start', marginTop: 2 },
  chartCard: { padding: 18 },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 140,
  },
  chartCol: { flex: 1, alignItems: 'center', gap: 6 },
  chartCount: { fontSize: FONT_SIZE.caption, fontVariant: ['tabular-nums'] },
  chartBar: { width: 18, borderRadius: 6 },
  chartLabel: { fontSize: 11.5 },
  totalCard: { paddingVertical: 2, paddingHorizontal: 14 },
  rowLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    minHeight: 48,
  },
  rowLabel: { fontSize: 14.5 },
  rowValue: { fontSize: 13.5, fontWeight: FONT_WEIGHT.bold, fontVariant: ['tabular-nums'] },
});
