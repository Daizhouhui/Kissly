import { useCallback, useMemo, useRef } from 'react';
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
import { err, ok } from '@/src/core/foundation';
import { computeTodayProgress, dueWordCount, type DailyProgress } from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning, useSetting } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useScrollToTopEvent } from '@/src/app/nav/tabScrollToTop';
import { asHref, favoritesHref, playerHref, settingsHref } from '@/src/app/nav/routes';
import { formatPercent, relativeTime } from '@/src/app/format';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ErrorState,
  LoadingState,
  SectionTitle,
  pressFeedback,
} from '@/src/ui/components/index';

export default function LearningHomeScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const dailyWordGoal = useSetting('dailyWordGoal');
  const dailySentenceGoal = useSetting('dailySentenceGoal');
  const reminderEnabled = useSetting('dailyReminderEnabled');

  const resource = useAsyncResource(async () => {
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

  const reload = resource.reload;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTopEvent('learning', () => scrollRef.current?.scrollTo({ y: 0, animated: true }));

  const data = resource.state.status === 'data' ? resource.state.value : null;
  const progress: DailyProgress = useMemo(
    () =>
      computeTodayProgress({
        vocabulary: data?.vocabulary ?? [],
        sentenceFavorites: data?.sentences ?? [],
        dailyWordGoal,
        dailySentenceGoal,
      }),
    [data, dailyWordGoal, dailySentenceGoal],
  );
  const due = useMemo(() => dueWordCount(data?.vocabulary ?? []), [data]);
  const lastWatched = data?.history[0];
  const goalText = t('learning.goalProgress', {
    words: progress.wordDone,
    wordGoal: progress.wordGoal,
    sentences: progress.sentenceDone,
    sentenceGoal: progress.sentenceGoal,
  });
  const remainingItems = [
    progress.wordDone < progress.wordGoal
      ? t('learning.needWords', { count: progress.wordGoal - progress.wordDone })
      : null,
    progress.sentenceDone < progress.sentenceGoal
      ? t('learning.needSentences', { count: progress.sentenceGoal - progress.sentenceDone })
      : null,
  ]
    .filter((item): item is string => Boolean(item))
    .join(t('learning.copySeparator'));

  const openVideo = (videoId: string, title: string, author: string, resumeAt?: number) => {
    router.push(
      asHref(
        playerHref({
          videoId,
          title,
          author,
          startAt: resumeAt && resumeAt > 0 ? String(Math.floor(resumeAt)) : undefined,
        }),
      ),
    );
  };

  const body = () => {
    if (resource.state.status === 'loading') return <LoadingState />;
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    return (
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <Card style={styles.goalCard}>
          <Text accessibilityRole="header" style={[styles.goalTitle, { color: theme.colors.text }]}>
            {t('learning.goalCard')}
          </Text>
          <Text style={[styles.goalCopy, { color: theme.colors.textSecondary }]}>{goalText}</Text>
          <ProgressLine
            label={t('learning.vocabulary')}
            value={`${formatPercent(progress.wordPercent / 100)}%`}
            percent={progress.wordPercent}
            color={theme.colors.primary}
            track={theme.colors.skeleton}
            textColor={theme.colors.text}
            subColor={theme.colors.textTertiary}
          />
          <ProgressLine
            label={t('learning.sentenceFavorites')}
            value={`${formatPercent(progress.sentencePercent / 100)}%`}
            percent={progress.sentencePercent}
            color={theme.colors.success}
            track={theme.colors.skeleton}
            textColor={theme.colors.text}
            subColor={theme.colors.textTertiary}
          />
          <View style={styles.goalActions}>
            <AppButton
              label={t('learning.studyPlanLink')}
              tone="secondary"
              compact
              onPress={() => router.push(asHref(settingsHref('studyPlan')))}
            />
            <Text style={[styles.reminderHint, { color: theme.colors.textTertiary }]}>
              {reminderEnabled
                ? t('learning.reminderDone')
                : progress.completed
                  ? t('learning.reminderDone')
                  : t('learning.reminderRemaining', { items: remainingItems })}
            </Text>
          </View>
        </Card>

        <SectionTitle title={t('learning.todayTitle')} />
        <View style={styles.statRow}>
          <StatCard
            label={t('learning.dueWords', { count: due })}
            value={String(due)}
            onPress={() => router.push(asHref('/vocabulary'))}
            accessibilityLabel={t('a11y.openVocabulary')}
          />
          <StatCard
            label={t('learning.sentenceCount', { count: data?.sentences.length ?? 0 })}
            value={String(data?.sentences.length ?? 0)}
            onPress={() => router.push(asHref(favoritesHref('sentence')))}
            accessibilityLabel={t('a11y.openSentences')}
          />
        </View>

        {due > 0 ? (
          <AppButton
            label={t('learning.goReview')}
            onPress={() => router.push(asHref('/vocabulary'))}
            style={styles.primaryAction}
          />
        ) : (
          <Text style={[styles.noTasks, { color: theme.colors.textSecondary }]}>
            {t('learning.noTasks')}
          </Text>
        )}

        <SectionTitle
          title={
            lastWatched
              ? t('learning.lastWatched', { title: lastWatched.title })
              : t('learning.recentHistory')
          }
        />
        {lastWatched ? (
          <Pressable
            onPress={() =>
              openVideo(
                lastWatched.videoId,
                lastWatched.title,
                lastWatched.author,
                lastWatched.resumeAt,
              )
            }
            accessibilityRole="button"
            accessibilityLabel={t('a11y.continueWatchingCard', {
              title: lastWatched.title,
              percent: formatPercent(lastWatched.progress),
            })}
            style={({ pressed }) => [
              styles.lastCard,
              { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
              pressFeedback(pressed, 0.98),
            ]}
          >
            <View style={styles.flex}>
              <Text numberOfLines={2} style={[styles.lastTitle, { color: theme.colors.text }]}>
                {lastWatched.title}
              </Text>
              <Text style={[styles.lastMeta, { color: theme.colors.textTertiary }]}>
                {lastWatched.author} · {relativeTime(lastWatched.lastWatchedAt, t)} ·{' '}
                {t('feed.watchedPercent', { percent: formatPercent(lastWatched.progress) })}
              </Text>
            </View>
            <Text style={[styles.chevron, { color: theme.colors.textTertiary }]}>›</Text>
          </Pressable>
        ) : (
          <Text style={[styles.noTasks, { color: theme.colors.textSecondary }]}>
            {t('learning.noLastWatched')}
          </Text>
        )}

        <SectionTitle title={t('learning.title')} />
        <View style={styles.linkGrid}>
          <LinkCard
            title={t('learning.vocabulary')}
            subtitle={t('learning.viewAll')}
            onPress={() => router.push(asHref('/vocabulary'))}
          />
          <LinkCard
            title={t('learning.sentenceFavorites')}
            subtitle={t('learning.viewSentences')}
            onPress={() => router.push(asHref(favoritesHref('sentence')))}
          />
          <LinkCard
            title={t('learning.myFavorites')}
            subtitle={t('learning.viewAllFavorites')}
            onPress={() => router.push(asHref(favoritesHref('video')))}
          />
          <LinkCard
            title={t('learning.stats')}
            subtitle={t('learning.statsSubtitle')}
            onPress={() => router.push(asHref('/learning-stats'))}
          />
        </View>

        <SectionTitle title={t('learning.recentHistory')} />
        {(data?.history ?? []).slice(0, 4).map((item) => (
          <Pressable
            key={item.videoId}
            onPress={() => openVideo(item.videoId, item.title, item.author, item.resumeAt)}
            accessibilityRole="button"
            accessibilityLabel={t('a11y.historyRow', {
              title: item.title,
              percent: formatPercent(item.progress),
            })}
            style={({ pressed }) => [
              styles.historyRow,
              { borderBottomColor: theme.colors.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={styles.flex}>
              <Text numberOfLines={1} style={[styles.historyTitle, { color: theme.colors.text }]}>
                {item.title}
              </Text>
              <Text style={[styles.lastMeta, { color: theme.colors.textTertiary }]}>
                {item.author} · {relativeTime(item.lastWatchedAt, t)} ·{' '}
                {t('feed.watchedPercent', { percent: formatPercent(item.progress) })}
              </Text>
            </View>
          </Pressable>
        ))}
        {(data?.history.length ?? 0) === 0 ? (
          <Text style={[styles.noTasks, { color: theme.colors.textSecondary }]}>
            {t('learning.historyEmpty')}
          </Text>
        ) : null}
        {(data?.history.length ?? 0) > 4 ? (
          <AppButton
            label={t('common.viewAll')}
            tone="ghost"
            compact
            onPress={() => router.push(asHref('/history'))}
          />
        ) : null}
      </ScrollView>
    );
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: theme.colors.background, paddingTop: insets.top + 8 },
      ]}
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
          {t('learning.title')}
        </Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          {t('learning.subtitle')}
        </Text>
      </View>
      <View style={styles.flex}>{body()}</View>
    </View>
  );
}

function ProgressLine(props: {
  label: string;
  value: string;
  percent: number;
  color: string;
  track: string;
  textColor: string;
  subColor: string;
}) {
  const width = `${Math.max(0, Math.min(100, props.percent))}%` as const;
  return (
    <View style={styles.progressBlock}>
      <View style={styles.progressHeader}>
        <Text style={[styles.progressLabel, { color: props.textColor }]}>{props.label}</Text>
        <Text style={[styles.progressValue, { color: props.subColor }]}>{props.value}</Text>
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: props.percent }}
        style={[styles.progressTrack, { backgroundColor: props.track }]}
      >
        <View style={[styles.progressFill, { width, backgroundColor: props.color }]} />
      </View>
    </View>
  );
}

function StatCard(props: {
  label: string;
  value: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      style={({ pressed }) => [
        styles.statCard,
        { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
        pressFeedback(pressed, 0.98),
      ]}
    >
      <Text style={[styles.statValue, { color: theme.colors.text }]}>{props.value}</Text>
      <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>{props.label}</Text>
    </Pressable>
  );
}

function LinkCard(props: { title: string; subtitle: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.title}
      style={({ pressed }) => [
        styles.linkCard,
        { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
        pressFeedback(pressed, 0.98),
      ]}
    >
      <Text style={[styles.linkTitle, { color: theme.colors.text }]}>{props.title}</Text>
      <Text numberOfLines={1} style={[styles.linkSubtitle, { color: theme.colors.textTertiary }]}>
        {props.subtitle}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 4 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  goalCard: { gap: 10 },
  goalTitle: { fontSize: 16, fontWeight: '800' },
  goalCopy: { fontSize: 13.5, lineHeight: 20 },
  goalActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  reminderHint: { fontSize: 11.5, flex: 1 },
  progressBlock: { gap: 6 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { fontSize: 13, fontWeight: '700' },
  progressValue: { fontSize: 12, fontVariant: ['tabular-nums'] },
  progressTrack: { height: 8, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 999 },
  statRow: { flexDirection: 'row', gap: 12 },
  statCard: {
    flex: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 4,
    minHeight: 80,
    justifyContent: 'center',
  },
  statValue: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12.5 },
  primaryAction: { marginTop: 12 },
  noTasks: { fontSize: 12.5, paddingVertical: 8 },
  lastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    minHeight: 64,
  },
  lastTitle: { fontSize: 13.5, fontWeight: '700', lineHeight: 18 },
  lastMeta: { fontSize: 11.5, marginTop: 3 },
  chevron: { fontSize: 20 },
  linkGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  linkCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    minHeight: 68,
    gap: 3,
    justifyContent: 'center',
  },
  linkTitle: { fontSize: 13.5, fontWeight: '700' },
  linkSubtitle: { fontSize: 11.5 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  historyTitle: { fontSize: 13.5, fontWeight: '600' },
});
