import { useCallback, useMemo, useRef, useState } from 'react';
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
import { err, ok } from '@/src/core/foundation';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { computeLearningStats, vocabularySummary, type HistoryItem } from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { learning } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useScrollToTopEvent } from '@/src/app/nav/tabScrollToTop';
import { asHref, favoritesHref, playerHref, settingsHref } from '@/src/app/nav/routes';
import { formatPercent, relativeTime } from '@/src/app/format';
import { useTheme, withAlpha } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  IconTile,
  SectionTitle,
  Skeleton,
  pressFeedback,
  type IconTileTone,
} from '@/src/ui/components/index';
import { VideoActionSheet } from '@/src/app/screens/shared/VideoActionSheet';
import { useTriggerRefs } from '@/src/app/a11y/triggerRefs';
import { useVideoActions } from '@/src/app/screens/shared/useVideoActions';
import type { VideoPanelEntity } from '@/src/app/screens/shared/videoActions';

export default function LearningHomeScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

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
  const { getRef, setRef } = useTriggerRefs();
  useScrollToTopEvent('learning', () => scrollRef.current?.scrollTo({ y: 0, animated: true }));

  const data = resource.state.status === 'data' ? resource.state.value : null;
  const vocabulary = data?.vocabulary;

  const [panelEntity, setPanelEntity] = useState<VideoPanelEntity | null>(null);
  const fallbackHistory: HistoryItem = {
    videoId: '',
    title: '',
    author: '',
    savedAt: 0,
    lastWatchedAt: 0,
    progress: 0,
  };
  const { actions, dispatch } = useVideoActions({
    entity: panelEntity ?? { kind: 'history', video: fallbackHistory },
    onHistoryChanged: () => {
      const removedId = panelEntity?.video.videoId;
      if (!removedId || !data) return;
      resource.setData({
        ...data,
        history: data.history.filter((video) => video.videoId !== removedId),
      });
    },
  });
  const openPanel = (item: HistoryItem) => setPanelEntity({ kind: 'history', video: item });
  const summary = useMemo(() => vocabularySummary(vocabulary ?? []), [vocabulary]);
  const stats = useMemo(
    () =>
      computeLearningStats({
        history: data?.history ?? [],
        vocabulary: vocabulary ?? [],
        sentenceFavorites: data?.sentences ?? [],
      }),
    [data, vocabulary],
  );
  const due = summary.due;
  const lastWatched = data?.history[0];
  const headline =
    due > 0 ? t('learning.queueReviewHeadline', { count: due }) : t('learning.queueAllDone');
  const doneCopy = summary.total === 0 ? t('vocabulary.emptyTitle') : t('vocabulary.noDue');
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
      return (
        <>
          <LearningHeader />
          <LearningHomeSkeleton bottomInset={insets.bottom} />
        </>
      );
    }
    if (resource.state.status === 'error') {
      return (
        <>
          <LearningHeader />
          <ErrorState error={resource.state.error} onRetry={resource.reload} />
        </>
      );
    }
    return (
      <ScrollView
        ref={scrollRef}
        testID="learning-home-scroll"
        stickyHeaderIndices={[0]}
        contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <LearningHeader />
        <Card style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.flex}>
              <Text style={[styles.eyebrow, { color: theme.colors.textSecondary }]}>
                {t('learning.queueTitle')}
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.heroHeadline, { color: theme.colors.text }]}
              >
                {headline}
              </Text>
            </View>
            <IconButton
              icon="options-outline"
              label={t('a11y.openStudyPlan')}
              onPress={openStudyPlan}
              style={[styles.heroSettings, { backgroundColor: withAlpha(theme.colors.text, 0.06) }]}
            />
          </View>

          <View style={styles.summaryRow}>
            <SummaryStat
              label={t('vocabulary.summaryDue')}
              value={summary.due}
              color={theme.colors.primary}
              accessibilityLabel={`${t('vocabulary.summaryDue')} ${summary.due}`}
            />
            <SummaryStat
              label={t('vocabulary.summaryLearning')}
              value={summary.learning}
              color={theme.colors.accentLearning}
              accessibilityLabel={`${t('vocabulary.summaryLearning')} ${summary.learning}`}
            />
            <SummaryStat
              label={t('vocabulary.summaryKnown')}
              value={summary.known}
              color={theme.colors.success}
              accessibilityLabel={`${t('vocabulary.summaryKnown')} ${summary.known}`}
            />
          </View>

          {due > 0 ? (
            <AppButton
              label={t('vocabulary.startReview')}
              onPress={() => router.push(asHref('/vocabulary'))}
            />
          ) : (
            <View
              style={[styles.doneBox, { backgroundColor: withAlpha(theme.colors.success, 0.12) }]}
            >
              <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
              <Text style={[styles.doneText, { color: theme.colors.text }]}>{doneCopy}</Text>
            </View>
          )}

          <View style={styles.weekHeader}>
            <Text style={[styles.weekTitle, { color: theme.colors.textSecondary }]}>
              {t('learning.statsSubtitle')}
            </Text>
            <Text style={[styles.weekStreak, { color: theme.colors.text }]}>
              {t('learning.streakDays', { count: stats.streakDays })}
            </Text>
          </View>
          <View style={styles.weekStrip}>
            {stats.daily.map((day) => {
              const active = day.count > 0;
              return (
                <View
                  key={day.dayKey}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: active
                        ? theme.colors.primarySoft
                        : withAlpha(theme.colors.text, 0.04),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayLabel,
                      { color: active ? theme.colors.primary : theme.colors.textTertiary },
                    ]}
                  >
                    {day.label}
                  </Text>
                  <View
                    style={[
                      styles.dayDot,
                      active
                        ? {
                            backgroundColor: theme.colors.primary,
                            borderColor: theme.colors.primary,
                          }
                        : { borderColor: theme.colors.border },
                    ]}
                  />
                </View>
              );
            })}
          </View>
        </Card>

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
            ref={setRef(lastWatched.videoId)}
            onPress={() =>
              openVideo(
                lastWatched.videoId,
                lastWatched.title,
                lastWatched.author,
                lastWatched.resumeAt,
              )
            }
            onLongPress={() => openPanel(lastWatched)}
            accessibilityRole="button"
            accessibilityLabel={[
              t('a11y.continueWatchingCard', {
                title: lastWatched.title,
                percent: formatPercent(lastWatched.progress),
              }),
              lastWatched.author,
              relativeTime(lastWatched.lastWatchedAt, t),
            ]
              .filter(Boolean)
              .join('，')}
            accessibilityActions={[{ name: 'longPress', label: t('a11y.videoActions') }]}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'longPress') openPanel(lastWatched);
            }}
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
              <Text
                numberOfLines={2}
                style={[styles.lastMeta, { color: theme.colors.textTertiary }]}
              >
                {lastWatched.author} · {relativeTime(lastWatched.lastWatchedAt, t)} ·{' '}
                {t('feed.watchedPercent', { percent: formatPercent(lastWatched.progress) })}
              </Text>
            </View>
            <Text style={[styles.chevron, { color: theme.colors.textTertiary }]}>›</Text>
          </Pressable>
        ) : (
          <EmptyState icon="eye-outline" title={t('learning.noLastWatched')} />
        )}

        <SectionTitle title={t('learning.recentHistory')} />
        {(data?.history ?? []).slice(0, 4).map((item) => (
          <Pressable
            key={item.videoId}
            ref={setRef(item.videoId)}
            onPress={() => openVideo(item.videoId, item.title, item.author, item.resumeAt)}
            onLongPress={() => openPanel(item)}
            accessibilityRole="button"
            accessibilityLabel={[
              t('a11y.historyRow', {
                title: item.title,
                percent: formatPercent(item.progress),
              }),
              item.author,
              relativeTime(item.lastWatchedAt, t),
            ]
              .filter(Boolean)
              .join('，')}
            accessibilityActions={[{ name: 'longPress', label: t('a11y.videoActions') }]}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'longPress') openPanel(item);
            }}
            style={({ pressed }) => [
              styles.historyRow,
              { borderBottomColor: theme.colors.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={styles.flex}>
              <Text numberOfLines={1} style={[styles.historyTitle, { color: theme.colors.text }]}>
                {item.title}
              </Text>
              <Text
                numberOfLines={2}
                style={[styles.lastMeta, { color: theme.colors.textTertiary }]}
              >
                {item.author} · {relativeTime(item.lastWatchedAt, t)} ·{' '}
                {t('feed.watchedPercent', { percent: formatPercent(item.progress) })}
              </Text>
            </View>
          </Pressable>
        ))}
        {(data?.history.length ?? 0) === 0 ? (
          <EmptyState icon="time-outline" title={t('learning.historyEmpty')} />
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
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <View style={styles.flex}>{body()}</View>
      <VideoActionSheet
        visible={panelEntity !== null}
        title={panelEntity?.video.title}
        actions={actions}
        onSelect={(id) => {
          if (panelEntity) dispatch(id, panelEntity);
          setPanelEntity(null);
        }}
        onClose={() => setPanelEntity(null)}
        returnFocusRef={panelEntity ? getRef(panelEntity.video.videoId) : undefined}
      />
    </View>
  );
}

function LearningHeader() {
  const theme = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="learning-home-header"
      style={[
        styles.stickyHeader,
        {
          backgroundColor: theme.colors.background,
          borderBottomColor: theme.colors.border,
          paddingTop: insets.top + 8,
        },
      ]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
        {t('learning.title')}
      </Text>
      <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
        {t('learning.subtitle')}
      </Text>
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
      <Card style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <View style={styles.flex}>
            <Skeleton width={64} height={14} radius={7} />
            <View style={styles.skeletonGap}>
              <Skeleton width="72%" height={26} radius={8} />
            </View>
          </View>
          <Skeleton width={44} height={44} radius={22} />
        </View>
        <View style={styles.summaryRow}>
          <View style={styles.flex}>
            <Skeleton height={58} radius={14} />
          </View>
          <View style={styles.flex}>
            <Skeleton height={58} radius={14} />
          </View>
          <View style={styles.flex}>
            <Skeleton height={58} radius={14} />
          </View>
        </View>
        <Skeleton height={44} radius={13} />
        <View style={styles.weekHeader}>
          <Skeleton width={56} height={12} radius={6} />
          <Skeleton width={78} height={12} radius={6} />
        </View>
        <View style={styles.weekStrip}>
          {[0, 1, 2, 3, 4, 5, 6].map((index) => (
            <View key={index} style={styles.flex}>
              <Skeleton height={56} radius={14} />
            </View>
          ))}
        </View>
      </Card>
      <View style={styles.linkList}>
        {[0, 1, 2, 3].map((index) => (
          <View key={index} style={styles.linkRowSkeleton}>
            <Skeleton width={56} height={56} radius={18} />
            <View style={styles.linkRowTexts}>
              <Skeleton width="62%" height={14} radius={7} />
              <Skeleton width="42%" height={12} radius={6} />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function SummaryStat({
  label,
  value,
  color,
  accessibilityLabel,
}: {
  label: string;
  value: number;
  color: string;
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      style={[styles.summaryCell, { backgroundColor: withAlpha(theme.colors.text, 0.04) }]}
    >
      <Text style={[styles.summaryValue, { color }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
    </View>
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
      accessibilityLabel={[props.title, props.subtitle].filter(Boolean).join('，')}
      style={({ pressed }) => [
        styles.linkCard,
        { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
        pressFeedback(pressed, 0.98),
      ]}
    >
      <IconTile icon={props.icon} size={56} tone={props.tone} />
      <View style={styles.linkTexts}>
        <Text numberOfLines={1} style={[styles.linkTitle, { color: theme.colors.text }]}>
          {props.title}
        </Text>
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
  stickyHeader: {
    paddingHorizontal: 16,
    paddingBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 34, fontWeight: FONT_WEIGHT.heavy, letterSpacing: -0.8 },
  subtitle: { ...TYPE_SCALE.rowDescription, marginTop: 2 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: { gap: 14 },
  heroHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroSettings: { width: 44, height: 44, borderRadius: 22 },
  eyebrow: { ...TYPE_SCALE.rowDescription, fontWeight: FONT_WEIGHT.bold },
  heroHeadline: {
    fontSize: FONT_SIZE.display,
    fontWeight: FONT_WEIGHT.bold,
    lineHeight: 30,
    letterSpacing: -0.3,
    marginTop: 2,
  },
  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryCell: {
    flex: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
    minHeight: 60,
  },
  summaryValue: {
    fontSize: FONT_SIZE.headline,
    fontWeight: FONT_WEIGHT.heavy,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: { ...TYPE_SCALE.fieldHelper, textAlign: 'center' },
  doneBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  doneText: { flex: 1, ...TYPE_SCALE.rowDescription, fontWeight: FONT_WEIGHT.semibold },
  weekHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekTitle: { ...TYPE_SCALE.fieldHelper, fontWeight: FONT_WEIGHT.semibold },
  weekStreak: { ...TYPE_SCALE.fieldLabel, fontVariant: ['tabular-nums'] },
  weekStrip: { flexDirection: 'row', gap: 6 },
  dayPill: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingVertical: 8,
    minHeight: 54,
  },
  dayLabel: { fontSize: FONT_SIZE.small, fontWeight: FONT_WEIGHT.semibold },
  dayDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  skeletonGap: { marginTop: 8 },
  linkList: { gap: 10, marginTop: 16 },
  linkRowSkeleton: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  linkRowTexts: { flex: 1, gap: 8 },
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
  linkTitle: { ...TYPE_SCALE.rowTitle, flexShrink: 1 },
  linkSubtitle: { ...TYPE_SCALE.rowDescription },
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
  lastTitle: { fontSize: 13.5, fontWeight: FONT_WEIGHT.bold, lineHeight: 18 },
  lastMeta: { fontSize: 11.5, marginTop: 3, flexShrink: 1 },
  chevron: { fontSize: FONT_SIZE.headline },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  historyTitle: { fontSize: 13.5, fontWeight: FONT_WEIGHT.semibold },
});
