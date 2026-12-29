import type { ReactNode } from 'react';
import { useCallback, useMemo, useRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { err, ok } from '@/src/core/foundation';
import { computeTodayProgress, dueWordCount, type DailyProgress } from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning, useSetting } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useScrollToTopEvent } from '@/src/app/nav/tabScrollToTop';
import { asHref, favoritesHref, playerHref, settingsHref } from '@/src/app/nav/routes';
import { formatPercent, relativeTime } from '@/src/app/format';
import { useTheme, withAlpha } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ErrorState,
  IconButton,
  IconTile,
  SectionTitle,
  Skeleton,
  pressFeedback,
  type IconTileTone,
} from '@/src/ui/components/index';

const RING_SIZE = 64;
const RING_STROKE = 6;

export default function LearningHomeScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const dailyWordGoal = useSetting('dailyWordGoal');
  const dailySentenceGoal = useSetting('dailySentenceGoal');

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
  const doneTotal =
    Math.min(progress.wordDone, progress.wordGoal) +
    Math.min(progress.sentenceDone, progress.sentenceGoal);
  const goalTotal = progress.wordGoal + progress.sentenceGoal;
  const overallPercent = goalTotal > 0 ? Math.round((doneTotal / goalTotal) * 100) : 0;
  const reminderText = progress.completed
    ? t('learning.reminderDone')
    : t('learning.reminderRemaining', { items: remainingItems });
  const openStudyPlan = () => router.push(asHref(settingsHref('studyPlan')));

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
    if (resource.state.status === 'loading') {
      return <LearningHomeSkeleton bottomInset={insets.bottom} />;
    }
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
          <View style={styles.heroTop}>
            <ProgressRing
              percent={overallPercent}
              color={theme.colors.primary}
              trackColor={theme.colors.skeleton}
              accessibilityLabel={t('learning.goalCard')}
            >
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                minimumFontScale={0.5}
                style={[styles.ringValue, { color: theme.colors.text }]}
              >
                {`${overallPercent}%`}
              </Text>
            </ProgressRing>
            <View style={styles.heroTexts}>
              <Text style={[styles.heroHeadline, { color: theme.colors.text }]}>
                {reminderText}
              </Text>
              <Text style={[styles.heroCopy, { color: theme.colors.textSecondary }]}>
                {goalText}
              </Text>
            </View>
            <IconButton
              icon="options-outline"
              label={t('a11y.openStudyPlan')}
              onPress={openStudyPlan}
              style={[styles.heroSettings, { backgroundColor: withAlpha(theme.colors.text, 0.06) }]}
            />
          </View>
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
        </Card>

        <SectionTitle title={t('learning.todayTitle')} />
        <View style={styles.statRow}>
          <StatCard
            icon="layers-outline"
            tone="learning"
            label={t('learning.dueWords', { count: due })}
            value={String(due)}
            onPress={() => router.push(asHref('/vocabulary'))}
            accessibilityLabel={t('a11y.openVocabulary')}
          />
          <StatCard
            icon="chatbubble-ellipses-outline"
            tone="primary"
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

        <View style={styles.linkList}>
          <LinkCard
            icon="book-outline"
            tone="learning"
            title={t('learning.vocabulary')}
            subtitle={t('learning.viewAll')}
            onPress={() => router.push(asHref('/vocabulary'))}
          />
          <LinkCard
            icon="chatbubble-ellipses-outline"
            tone="primary"
            title={t('learning.sentenceFavorites')}
            subtitle={t('learning.viewSentences')}
            onPress={() => router.push(asHref(favoritesHref('sentence')))}
          />
          <LinkCard
            icon="heart-outline"
            tone="danger"
            title={t('learning.myFavorites')}
            subtitle={t('learning.viewAllFavorites')}
            onPress={() => router.push(asHref(favoritesHref('video')))}
          />
          <LinkCard
            icon="stats-chart-outline"
            tone="success"
            title={t('learning.stats')}
            subtitle={t('learning.statsSubtitle')}
            onPress={() => router.push(asHref('/learning-stats'))}
          />
        </View>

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

function LearningHomeSkeleton({ bottomInset }: { bottomInset: number }) {
  return (
    <ScrollView
      testID="learning-home-skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      contentContainerStyle={[styles.content, { paddingBottom: 110 + bottomInset }]}
      showsVerticalScrollIndicator={false}
    >
      <Card style={styles.goalCard}>
        <View style={styles.heroTop}>
          <Skeleton width={RING_SIZE} height={RING_SIZE} radius={RING_SIZE / 2} />
          <View style={styles.heroTexts}>
            <Skeleton width="78%" height={24} radius={8} />
            <Skeleton width="56%" height={14} radius={7} />
          </View>
        </View>
        <Skeleton height={8} radius={999} />
        <Skeleton height={8} radius={999} />
      </Card>
      <View style={styles.skeletonTitle}>
        <Skeleton width={96} height={18} radius={8} />
      </View>
      <View style={styles.statRow}>
        <View style={styles.flex}>
          <Skeleton height={136} radius={18} />
        </View>
        <View style={styles.flex}>
          <Skeleton height={136} radius={18} />
        </View>
      </View>
      <View style={styles.linkList}>
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} height={84} radius={18} />
        ))}
      </View>
    </ScrollView>
  );
}

function ProgressRing({
  percent,
  color,
  trackColor,
  accessibilityLabel,
  children,
}: {
  percent: number;
  color: string;
  trackColor: string;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const center = RING_SIZE / 2;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: clamped }}
      style={styles.ring}
    >
      <Svg width={RING_SIZE} height={RING_SIZE} style={StyleSheet.absoluteFill}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={trackColor}
          strokeWidth={RING_STROKE}
          fill="none"
        />
        {clamped > 0 ? (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={color}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={dashOffset}
            fill="none"
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
      </Svg>
      <View style={styles.ringCenter}>{children}</View>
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
        accessible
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
  icon: keyof typeof Ionicons.glyphMap;
  tone: IconTileTone;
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
      <IconTile icon={props.icon} size={56} tone={props.tone} />
      <Text style={[styles.statValue, { color: theme.colors.text }]}>{props.value}</Text>
      <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>{props.label}</Text>
    </Pressable>
  );
}

function LinkCard(props: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: IconTileTone;
  onPress: () => void;
}) {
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
      <IconTile icon={props.icon} size={56} tone={props.tone} />
      <View style={styles.linkTexts}>
        <Text style={[styles.linkTitle, { color: theme.colors.text }]}>{props.title}</Text>
        <Text
          numberOfLines={2}
          style={[styles.linkSubtitle, { color: theme.colors.textSecondary }]}
        >
          {props.subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={theme.colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 4 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  goalCard: { gap: 12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTexts: { flex: 1, gap: 4 },
  heroHeadline: { fontSize: 24, fontWeight: '700', lineHeight: 30, letterSpacing: -0.3 },
  heroCopy: { fontSize: 13, lineHeight: 18 },
  heroSettings: { width: 44, height: 44, borderRadius: 22 },
  ring: { width: RING_SIZE, height: RING_SIZE, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  ringValue: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  progressBlock: { gap: 6 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { fontSize: 13, fontWeight: '700' },
  progressValue: { fontSize: 12, fontVariant: ['tabular-nums'] },
  progressTrack: { height: 8, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 999 },
  statRow: { flexDirection: 'row', gap: 12 },
  statCard: {
    flex: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 4,
    minHeight: 132,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { fontSize: 13, lineHeight: 18 },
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
  linkList: { gap: 10, marginTop: 16 },
  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    minHeight: 84,
  },
  linkTexts: { flex: 1, gap: 2 },
  linkTitle: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  linkSubtitle: { fontSize: 13, lineHeight: 18 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  historyTitle: { fontSize: 13.5, fontWeight: '600' },
  skeletonTitle: { marginTop: 22, marginBottom: 10, paddingHorizontal: 4 },
});
