import { useCallback, useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Result } from '@/src/core/foundation';
import {
  resolveSpeechOptions,
  reviewQueue,
  vocabularySummary,
  type ReviewGrade,
  type VocabularyMastery,
  type WordBook,
  type WordEntry,
} from '@/src/core/learning';
import { useI18n } from '@/src/app/i18n/useI18n';
import { focusView } from '@/src/app/a11y/focus';
import { useTriggerRefs } from '@/src/app/a11y/triggerRefs';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { learning, settingsStore, speech } from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';
import { relativeFutureTime } from '@/src/app/format';
import { shareTextFile } from '@/src/app/files/fileTransfer';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  Chip,
  ChoiceSheet,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  IconButton,
  NavHeader,
  SearchField,
  Skeleton,
  SkeletonList,
  UnderlineTabs,
} from '@/src/ui/components/index';

type FilterId = 'all' | 'due' | 'learning' | 'reviewing' | 'familiar' | 'known';

export default function VocabularyScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [reviewing, setReviewing] = useState(false);
  const [queue, setQueue] = useState<WordEntry[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<WordEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [grading, setGrading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const gradingRef = useRef(false);
  const [books, setBooks] = useState<WordBook[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | undefined>(undefined);
  const [moveTarget, setMoveTarget] = useState<WordEntry | null>(null);
  const [masteryTarget, setMasteryTarget] = useState<WordEntry | null>(null);
  const [creatingBook, setCreatingBook] = useState(false);
  const [newBookName, setNewBookName] = useState('');
  const [newBookError, setNewBookError] = useState('');
  const [savingBook, setSavingBook] = useState(false);
  const newBookModalRef = useRef<ElementRef<typeof View> | null>(null);
  const { getRef, setRef } = useTriggerRefs();

  useEffect(() => {
    if (creatingBook) focusView(newBookModalRef);
  }, [creatingBook]);

  const resource = useAsyncResource(
    (): Promise<Result<WordEntry[]>> => learning.vocabulary.list(),
    [],
  );
  const reload = resource.reload;

  const loadBooks = useCallback(async () => {
    const result = await learning.vocabulary.listBooks();
    if (result.ok) setBooks(result.value);
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      void loadBooks();
    }, [reload, loadBooks]),
  );
  useAndroidBackHandler(
    () => {
      if (pendingDelete) {
        setPendingDelete(null);
        return true;
      }
      if (reviewing) {
        setReviewing(false);
        return true;
      }
      return false;
    },
    reviewing || pendingDelete !== null,
  );

  const vocabulary = useMemo(
    () => (resource.state.status === 'data' ? resource.state.value : []),
    [resource.state],
  );
  const summary = useMemo(() => vocabularySummary(vocabulary), [vocabulary]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const now = Date.now();
    return vocabulary.filter((entry) => {
      if (selectedBookId !== undefined && entry.bookId !== selectedBookId) return false;
      if (filter === 'due' && entry.dueAt > now) return false;
      if (filter === 'learning' && entry.mastery !== 'learning') return false;
      if (filter === 'reviewing' && entry.mastery !== 'reviewing') return false;
      if (filter === 'familiar' && entry.mastery !== 'familiar') return false;
      if (filter === 'known' && entry.mastery !== 'known') return false;
      if (!needle) return true;
      return (
        entry.word.toLowerCase().includes(needle) ||
        entry.meaning.toLowerCase().includes(needle) ||
        entry.sentence.toLowerCase().includes(needle)
      );
    });
  }, [vocabulary, query, filter, selectedBookId]);

  const speak = async (word: string) => {
    const result = await speech.speak(
      word,
      resolveSpeechOptions(settingsStore.getSnapshot().settings),
    );
    if (!result.ok) toast.info(t('vocabulary.speakUnsupported'));
  };

  const startReview = () => {
    const nextQueue = reviewQueue(vocabulary);
    if (nextQueue.length === 0) {
      toast.info(t('vocabulary.noDue'));
      return;
    }
    setQueue(nextQueue);
    setQueueIndex(0);
    setReveal(false);
    setReviewing(true);
  };

  const grade = async (value: ReviewGrade) => {
    if (gradingRef.current) return;
    const current = queue[queueIndex];
    if (!current) return;
    gradingRef.current = true;
    setGrading(true);
    try {
      const result = await learning.vocabulary.review(current.id, value);
      if (!result.ok) {
        toast.error(t('common.failed', { message: result.error.message }));
        return;
      }
      if (queueIndex + 1 >= queue.length) {
        setReviewing(false);
        setQueue([]);
        setQueueIndex(0);
        toast.success(t('vocabulary.reviewDone'));
        reload();
        return;
      }
      setQueueIndex((index) => index + 1);
      setReveal(false);
    } finally {
      gradingRef.current = false;
      setGrading(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    const result = await learning.vocabulary.remove(pendingDelete.id);
    setBusy(false);
    setPendingDelete(null);
    if (result.ok) {
      resource.setData(result.value);
      toast.success(t('vocabulary.deleted'));
    } else {
      toast.error(t('common.failed', { message: result.error.message }));
    }
  };

  const onMoveSelect = async (value: string) => {
    if (!moveTarget) return;
    const bookId = value === '' ? undefined : value;
    const result = await learning.vocabulary.update(moveTarget.id, { bookId });
    setMoveTarget(null);
    if (!result.ok) {
      toast.error(t('common.failed', { message: result.error.message }));
      return;
    }
    resource.setData(result.value);
    await loadBooks();
    toast.success(t('vocabulary.bookMoved'));
  };

  const onChangeMastery = async (value: string) => {
    if (!masteryTarget) return;
    const mastery = value as VocabularyMastery;
    const result = await learning.vocabulary.update(masteryTarget.id, { mastery });
    setMasteryTarget(null);
    if (!result.ok) {
      toast.error(t('common.failed', { message: result.error.message }));
      return;
    }
    resource.setData(result.value);
    toast.success(t('vocabulary.masteryChanged'));
  };

  const masteryLabel = (mastery: VocabularyMastery) => {
    switch (mastery) {
      case 'known':
        return t('vocabulary.masteryKnown');
      case 'familiar':
        return t('vocabulary.masteryFamiliar');
      case 'reviewing':
        return t('vocabulary.masteryReviewing');
      case 'learning':
        return t('vocabulary.masteryLearning');
      default:
        return t('vocabulary.masteryNew');
    }
  };

  const saveNewBook = async () => {
    const name = newBookName.trim();
    if (!name) {
      setNewBookError(t('vocabulary.bookNameError'));
      return;
    }
    setSavingBook(true);
    const result = await learning.vocabulary.addBook({ name });
    setSavingBook(false);
    if (!result.ok) {
      toast.error(t('common.failed', { message: result.error.message }));
      return;
    }
    setCreatingBook(false);
    setNewBookName('');
    setNewBookError('');
    await loadBooks();
    toast.success(t('vocabulary.bookCreated'));
  };

  const exportVocabulary = async (kind: 'csv' | 'anki') => {
    if (vocabulary.length === 0) {
      toast.info(t('vocabulary.exportEmpty'));
      return;
    }
    setExporting(true);
    try {
      const result =
        kind === 'csv'
          ? await learning.vocabulary.exportCsv()
          : await learning.vocabulary.exportAnkiTsv();
      if (!result.ok) {
        toast.error(t('vocabulary.exportFailed', { message: result.error.message }));
        return;
      }
      const shared = await shareTextFile(
        kind === 'csv' ? 'kissly-vocabulary.csv' : 'kissly-vocabulary-anki.txt',
        result.value,
        kind === 'csv' ? 'text/csv' : 'text/tab-separated-values',
        t('vocabulary.exportTitle'),
      );
      if (shared === 'unavailable') toast.info(t('common.shareUnavailable'));
      else toast.success(t('vocabulary.exported', { count: vocabulary.length }));
    } catch (error) {
      toast.error(
        t('vocabulary.exportFailed', {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setExporting(false);
    }
  };

  const currentWord = queue[queueIndex];

  const renderReview = () => {
    if (!currentWord) return null;
    return (
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 40 + insets.bottom }]}>
        <Card style={styles.reviewCard}>
          <View style={styles.reviewTop}>
            <Text style={[styles.reviewProgress, { color: theme.colors.textSecondary }]}>
              {t('vocabulary.reviewProgress', { current: queueIndex + 1, total: queue.length })}
            </Text>
            <AppButton
              label={t('vocabulary.exitReview')}
              tone="ghost"
              compact
              onPress={() => setReviewing(false)}
              accessibilityLabel={t('a11y.exitReviewButton')}
            />
          </View>
          <Text
            accessibilityRole="header"
            style={[styles.reviewWord, { color: theme.colors.text }]}
          >
            {currentWord.word}
          </Text>
          <View style={styles.reviewMetaRow}>
            {currentWord.lemma && currentWord.lemma !== currentWord.word ? (
              <Text style={[styles.reviewMeta, { color: theme.colors.textTertiary }]}>
                {t('vocabulary.lemma', { lemma: currentWord.lemma })}
              </Text>
            ) : null}
            {currentWord.phoneticUs || currentWord.phoneticUk ? (
              <Text style={[styles.reviewMeta, { color: theme.colors.textSecondary }]}>
                {currentWord.phoneticUs || currentWord.phoneticUk}
              </Text>
            ) : null}
            <IconButton
              icon="volume-medium"
              label={t('a11y.speakWordButton', { word: currentWord.word })}
              size={18}
              color={theme.colors.primary}
              onPress={() => void speak(currentWord.word)}
            />
          </View>
          {currentWord.sentence ? (
            <Text
              numberOfLines={2}
              style={[styles.reviewSentence, { color: theme.colors.textSecondary }]}
            >
              {currentWord.sentence}
            </Text>
          ) : null}
          {reveal ? (
            <View style={styles.revealBlock}>
              <Text numberOfLines={2} style={[styles.reviewMeaning, { color: theme.colors.text }]}>
                {currentWord.meaning || t('vocabulary.noMeaning')}
              </Text>
              {currentWord.sentenceTranslation ? (
                <Text
                  numberOfLines={2}
                  style={[styles.reviewTranslation, { color: theme.colors.textSecondary }]}
                >
                  {currentWord.sentenceTranslation}
                </Text>
              ) : null}
            </View>
          ) : (
            <AppButton
              label={t('vocabulary.reveal')}
              tone="secondary"
              onPress={() => setReveal(true)}
              style={styles.revealButton}
            />
          )}
          <View style={styles.gradeRow}>
            <AppButton
              label={t('vocabulary.gradeUnknown')}
              tone="danger"
              compact
              disabled={grading || busy}
              busy={grading}
              onPress={() => void grade('unknown')}
              style={styles.gradeButton}
            />
            <AppButton
              label={t('vocabulary.gradeFuzzy')}
              tone="secondary"
              compact
              disabled={grading || busy}
              busy={grading}
              onPress={() => void grade('fuzzy')}
              style={styles.gradeButton}
            />
            <AppButton
              label={t('vocabulary.gradeKnown')}
              tone="primary"
              compact
              disabled={grading || busy}
              busy={grading}
              onPress={() => void grade('known')}
              style={styles.gradeButton}
            />
          </View>
        </Card>
      </ScrollView>
    );
  };

  const header = (
    <View style={styles.headerBlock}>
      <Card style={styles.summaryCard}>
        <View style={styles.summaryRow}>
          <SummaryCell
            label={t('vocabulary.summaryTotal')}
            value={summary.total}
            color={theme.colors.text}
          />
          <SummaryCell
            label={t('vocabulary.summaryDue')}
            value={summary.due}
            color={theme.colors.primary}
          />
          <SummaryCell
            label={t('vocabulary.summaryLearning')}
            value={summary.learning}
            color={theme.colors.warning}
          />
          <SummaryCell
            label={t('vocabulary.summaryKnown')}
            value={summary.known}
            color={theme.colors.success}
          />
        </View>
        <View style={styles.summaryActions}>
          <AppButton
            label={
              summary.due > 0
                ? t('vocabulary.startReviewCount', { count: summary.due })
                : t('vocabulary.startReview')
            }
            onPress={startReview}
            accessibilityLabel={t('a11y.startReviewButton')}
            style={styles.flex}
          />
          <AppButton
            label={t('vocabulary.exportAnki')}
            tone="secondary"
            busy={exporting}
            onPress={() => void exportVocabulary('anki')}
            accessibilityLabel={t('a11y.exportVocabularyButton')}
          />
        </View>
        <View style={styles.summaryActions}>
          <AppButton
            label={t('vocabulary.exportCsv')}
            tone="secondary"
            busy={exporting}
            onPress={() => void exportVocabulary('csv')}
            accessibilityLabel={t('a11y.exportVocabularyButton')}
            style={styles.flex}
          />
        </View>
      </Card>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('vocabulary.searchPlaceholder')}
        accessibilityLabel={t('vocabulary.searchLabel')}
      />
    </View>
  );

  const renderWord = (entry: WordEntry) => (
    <View
      ref={setRef(entry.id)}
      style={[
        styles.wordCard,
        { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
      ]}
    >
      <View style={styles.wordMain}>
        <View style={styles.wordHeader}>
          <Text style={[styles.wordText, { color: theme.colors.text }]}>{entry.word}</Text>
          {entry.phoneticUs || entry.phoneticUk ? (
            <Text style={[styles.wordPhonetic, { color: theme.colors.textTertiary }]}>
              {entry.phoneticUs || entry.phoneticUk}
            </Text>
          ) : null}
          <View
            style={[
              styles.masteryBadge,
              {
                backgroundColor:
                  entry.mastery === 'known' || entry.mastery === 'familiar'
                    ? theme.colors.successSoft
                    : entry.mastery === 'learning' || entry.mastery === 'reviewing'
                      ? theme.colors.warningSoft
                      : theme.colors.primarySoft,
              },
            ]}
          >
            <Text
              style={[
                styles.masteryText,
                {
                  color:
                    entry.mastery === 'known' || entry.mastery === 'familiar'
                      ? theme.colors.success
                      : entry.mastery === 'learning' || entry.mastery === 'reviewing'
                        ? theme.colors.warning
                        : theme.colors.primary,
                },
              ]}
            >
              {masteryLabel(entry.mastery)}
            </Text>
          </View>
        </View>
        <Text numberOfLines={2} style={[styles.wordMeaning, { color: theme.colors.textSecondary }]}>
          {entry.meaning || t('vocabulary.noMeaning')}
        </Text>
        {entry.sentence ? (
          <Text
            numberOfLines={2}
            style={[styles.wordSentence, { color: theme.colors.textTertiary }]}
          >
            {entry.sentence}
          </Text>
        ) : null}
        <Text numberOfLines={1} style={[styles.wordMeta, { color: theme.colors.textTertiary }]}>
          {t('vocabulary.reviewCount', { count: entry.reviewCount })} ·{' '}
          {t('vocabulary.dueAt', {
            time: relativeFutureTime(entry.dueAt, t) || t('common.justNow'),
          })}
        </Text>
      </View>
      <View style={styles.wordActions}>
        <IconButton
          icon="volume-medium"
          label={t('a11y.speakWordButton', { word: entry.word })}
          size={18}
          color={theme.colors.primary}
          onPress={() => void speak(entry.word)}
        />
        <IconButton
          icon="folder-outline"
          label={t('vocabulary.bookMoveLabel', { word: entry.word })}
          size={18}
          color={theme.colors.textSecondary}
          onPress={() => setMoveTarget(entry)}
        />
        <IconButton
          icon="flag-outline"
          label={t('vocabulary.masteryChangeLabel', { word: entry.word })}
          size={18}
          color={theme.colors.textSecondary}
          onPress={() => setMasteryTarget(entry)}
        />
        <IconButton
          icon="trash-outline"
          label={t('a11y.deleteWordButton', { word: entry.word })}
          size={18}
          color={theme.colors.danger}
          onPress={() => setPendingDelete(entry)}
        />
      </View>
    </View>
  );

  const body = () => {
    if (reviewing) return renderReview();
    if (resource.state.status === 'loading') {
      return (
        <View style={styles.skeletonWrap}>
          <View style={styles.headerBlock}>
            <Card style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                {[0, 1, 2, 3].map((index) => (
                  <View key={index} style={styles.summaryCell}>
                    <Skeleton width={28} height={16} radius={8} />
                    <Skeleton width={24} height={10} radius={5} style={styles.summaryLabel} />
                  </View>
                ))}
              </View>
              <View style={styles.summaryActions}>
                <Skeleton width="46%" height={14} radius={7} />
                <Skeleton width="36%" height={14} radius={7} />
              </View>
            </Card>
            <Skeleton width="100%" height={44} radius={12} />
          </View>
          <SkeletonList variant="textCard" count={6} showIcon />
        </View>
      );
    }
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    if (vocabulary.length === 0) {
      return (
        <EmptyState
          icon="book-outline"
          title={t('vocabulary.emptyTitle')}
          body={t('vocabulary.emptyBody')}
          actionLabel={t('common.goHome')}
          onAction={() => router.replace('/')}
        />
      );
    }
    if (filtered.length === 0) {
      return (
        <View style={styles.flex}>
          {header}
          <EmptyState
            icon="search-outline"
            title={t('vocabulary.noMatchTitle')}
            body={t('vocabulary.noMatchBody')}
            actionLabel={t('common.clear')}
            onAction={() => {
              setQuery('');
              setFilter('all');
            }}
          />
        </View>
      );
    }
    return (
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => renderWord(item)}
        contentContainerStyle={[styles.listContent, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
      />
    );
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      <NavHeader
        title={t('vocabulary.title')}
        subtitle={t('vocabulary.subtitle')}
        onBack={() => router.back()}
      />
      {!reviewing && resource.state.status === 'data' ? (
        <View style={styles.tabsBlock}>
          <UnderlineTabs<FilterId>
            accessibilityLabel={t('vocabulary.title')}
            tabs={[
              { value: 'all', label: t('vocabulary.filterAll') },
              { value: 'due', label: t('vocabulary.filterDue') },
              { value: 'learning', label: t('vocabulary.filterLearning') },
              { value: 'reviewing', label: t('vocabulary.filterReviewing') },
              { value: 'familiar', label: t('vocabulary.filterFamiliar') },
              { value: 'known', label: t('vocabulary.filterKnown') },
            ]}
            value={filter}
            onChange={setFilter}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.bookChips}
            contentContainerStyle={styles.bookChipsContent}
          >
            <Chip
              label={t('vocabulary.bookAll')}
              selected={selectedBookId === undefined}
              onPress={() => setSelectedBookId(undefined)}
              accessibilityLabel={t('vocabulary.bookAll')}
            />
            {books.map((book) => (
              <Chip
                key={book.id}
                label={book.name}
                selected={selectedBookId === book.id}
                onPress={() => setSelectedBookId(book.id)}
                accessibilityLabel={book.name}
              />
            ))}
            <Chip
              label={t('vocabulary.bookNew')}
              icon="add-outline"
              onPress={() => setCreatingBook(true)}
              accessibilityLabel={t('vocabulary.bookNew')}
            />
          </ScrollView>
          <View style={styles.toolRow}>
            <Text style={[styles.toolText, { color: theme.colors.textSecondary }]}>
              {t('vocabulary.listTitle', { count: filtered.length })}
            </Text>
          </View>
        </View>
      ) : !reviewing && resource.state.status === 'loading' ? (
        <View style={styles.tabsBlock}>
          <Skeleton width="62%" height={16} radius={8} />
          <View style={styles.bookChips}>
            <Skeleton width="28%" height={32} radius={10} />
          </View>
          <View style={styles.toolRow}>
            <Skeleton width="38%" height={12} radius={6} />
          </View>
        </View>
      ) : null}
      <View style={styles.flex}>{body()}</View>
      <ConfirmDialog
        visible={pendingDelete !== null}
        title={t('vocabulary.deleteTitle')}
        message={pendingDelete ? t('vocabulary.deleteBody', { word: pendingDelete.word }) : ''}
        confirmLabel={t('common.delete')}
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
        returnFocusRef={pendingDelete ? getRef(pendingDelete.id) : undefined}
      />
      <ChoiceSheet
        visible={moveTarget !== null}
        title={t('vocabulary.bookMoveTitle')}
        value={moveTarget?.bookId ?? ''}
        options={[
          { value: '', label: t('vocabulary.bookDefault') },
          ...books.map((book) => ({ value: book.id, label: book.name })),
        ]}
        onSelect={(value) => void onMoveSelect(value)}
        onClose={() => setMoveTarget(null)}
        returnFocusRef={moveTarget ? getRef(moveTarget.id) : undefined}
      />
      <ChoiceSheet
        visible={masteryTarget !== null}
        title={t('vocabulary.masteryChangeTitle')}
        value={masteryTarget?.mastery ?? 'new'}
        options={[
          { value: 'new', label: t('vocabulary.masteryNew') },
          { value: 'learning', label: t('vocabulary.masteryLearning') },
          { value: 'reviewing', label: t('vocabulary.masteryReviewing') },
          { value: 'familiar', label: t('vocabulary.masteryFamiliar') },
          { value: 'known', label: t('vocabulary.masteryKnown') },
        ]}
        onSelect={(value) => void onChangeMastery(value)}
        onClose={() => setMasteryTarget(null)}
        returnFocusRef={masteryTarget ? getRef(masteryTarget.id) : undefined}
      />
      <Modal
        transparent
        visible={creatingBook}
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setCreatingBook(false)}
      >
        <View style={[styles.bookModalBackdrop, { backgroundColor: theme.colors.overlay }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCreatingBook(false)}
            accessible={false}
          />
          <View
            ref={newBookModalRef}
            accessibilityViewIsModal
            style={[
              styles.bookModalSheet,
              { backgroundColor: theme.colors.cardElevated, borderColor: theme.colors.border },
            ]}
          >
            <Text
              accessibilityRole={A11Y_ROLES.header}
              style={[styles.bookModalTitle, { color: theme.colors.text }]}
            >
              {t('vocabulary.bookNewTitle')}
            </Text>
            <FormField
              label={t('vocabulary.bookNameLabel')}
              value={newBookName}
              onChangeText={(text) => {
                setNewBookName(text);
                setNewBookError('');
              }}
              error={newBookError}
              placeholder={t('vocabulary.bookNamePlaceholder')}
              accessibilityLabel={t('vocabulary.bookNameLabel')}
              maxLength={80}
              autoFocus
            />
            <View style={styles.bookModalActions}>
              <AppButton
                label={t('common.cancel')}
                tone="ghost"
                compact
                onPress={() => setCreatingBook(false)}
                style={styles.flex}
              />
              <AppButton
                label={t('vocabulary.bookCreate')}
                busy={savingBook}
                onPress={() => void saveNewBook()}
                style={styles.flex}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SummaryCell({ label, value, color }: { label: string; value: number; color: string }) {
  const theme = useTheme();
  return (
    <View style={styles.summaryCell}>
      <Text style={[styles.summaryValue, { color }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  tabsBlock: { paddingHorizontal: 20 },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 44,
  },
  toolText: { ...TYPE_SCALE.rowDescription, fontVariant: ['tabular-nums'] },
  bookChips: { flexGrow: 0, marginTop: 8 },
  bookChipsContent: { gap: 8, paddingVertical: 4 },
  bookModalBackdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
  bookModalSheet: {
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
    padding: 18,
  },
  bookModalTitle: { fontSize: 18, fontWeight: FONT_WEIGHT.heavy, letterSpacing: -0.2 },
  bookModalActions: { flexDirection: 'row', gap: 8 },
  skeletonWrap: { paddingHorizontal: 20, paddingTop: 12 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  listContent: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  headerBlock: { gap: 10, paddingTop: 8, paddingBottom: 8 },
  summaryCard: { gap: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryCell: { alignItems: 'center', flex: 1 },
  summaryValue: { ...TYPE_SCALE.statNumberSmall, fontVariant: ['tabular-nums'] },
  summaryLabel: { fontSize: FONT_SIZE.small, marginTop: 2 },
  summaryActions: { flexDirection: 'row', gap: 8 },
  reviewCard: { gap: 10, padding: 18 },
  reviewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewProgress: { ...TYPE_SCALE.fieldLabel, fontVariant: ['tabular-nums'] },
  reviewWord: { ...TYPE_SCALE.statNumber, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  reviewMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  reviewMeta: { ...TYPE_SCALE.rowDescription },
  reviewSentence: { fontSize: 14.5, lineHeight: 22, flexShrink: 1 },
  revealBlock: { gap: 6 },
  reviewMeaning: {
    fontSize: FONT_SIZE.title,
    fontWeight: FONT_WEIGHT.bold,
    lineHeight: 24,
    flexShrink: 1,
  },
  reviewTranslation: { fontSize: 13.5, lineHeight: 20, flexShrink: 1 },
  revealButton: { marginTop: 4 },
  gradeRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  gradeButton: { flex: 1 },
  wordCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
  },
  wordMain: { flex: 1, gap: 4 },
  wordHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  wordText: { ...TYPE_SCALE.rowTitle, fontWeight: FONT_WEIGHT.heavy, flexShrink: 1 },
  wordPhonetic: { fontSize: FONT_SIZE.small },
  masteryBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  masteryText: { fontSize: 10.5, fontWeight: FONT_WEIGHT.heavy },
  wordMeaning: { fontSize: 13.5, lineHeight: 20, flexShrink: 1 },
  wordSentence: { ...TYPE_SCALE.fieldHelper, flexShrink: 1 },
  wordMeta: { fontSize: 11.5, fontVariant: ['tabular-nums'], flexShrink: 1 },
  wordActions: { flexDirection: 'row', alignItems: 'center' },
});
