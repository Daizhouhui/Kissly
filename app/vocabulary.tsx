import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as Speech from 'expo-speech';
import { useMemo, useState } from 'react';
import {
  ScrollView,
  useWindowDimensions,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAppStore } from '../src/core/store';
import { cleanupTempExportFile } from '../src/core/exportCleanup';
import { getResponsiveLayout } from '../src/core/responsive';
import { scheduleReview } from '../src/core/srs';
import { resolveSpeechOptions } from '../src/core/speechOptions';
import type { ReviewGrade } from '../src/core/srs';
import type { WordEntry } from '../src/core/types';
import {
  sanitizeFilename,
  vocabularyToAnkiTsv,
  vocabularyToCsv,
} from '../src/core/vocabulary';
import { reviewQueue, vocabularySummary } from '../src/core/srs';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { appAlert as Alert } from '../src/ui/app-alert';
import { toast } from '../src/ui/app-toast';
import { AppPressable } from '../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle } from '../src/ui/components';
import { useAppTheme } from '../src/ui/theme';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


const Pressable = AppPressable;

type FilterId = 'all' | 'due' | 'learning' | 'known';

export default function VocabularyScreen() {
  useI18n();
  const theme = useAppTheme();
  const windowSize = useWindowDimensions();
  const layout = useMemo(
    () => getResponsiveLayout(windowSize.width, windowSize.height),
    [windowSize.width, windowSize.height]
  );
  const router = useRouter();
  const vocabulary = useAppStore((state) => state.vocabulary);
  const speechAccent = useAppStore((state) => state.settings.speechAccent);
  const speechRate = useAppStore((state) => state.settings.speechRate);
  const speechPitch = useAppStore((state) => state.settings.speechPitch);
  const updateVocabulary = useAppStore((state) => state.updateVocabulary);
  const removeVocabulary = useAppStore((state) => state.removeVocabulary);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [reviewing, setReviewing] = useState(false);
  const [queue, setQueue] = useState<WordEntry[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [reveal, setReveal] = useState(false);

  const summary = useMemo(() => vocabularySummary(vocabulary), [vocabulary]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return vocabulary.filter((entry) => {
      if (filter === 'due' && entry.dueAt > Date.now()) return false;
      if (filter === 'learning' && entry.mastery !== 'learning') return false;
      if (filter === 'known' && entry.mastery !== 'known') return false;
      if (!needle) return true;
      return (
        entry.word.toLowerCase().includes(needle) ||
        entry.meaning.toLowerCase().includes(needle) ||
        entry.sentence.toLowerCase().includes(needle)
      );
    });
  }, [vocabulary, query, filter]);

  const speak = (word: string) => {
    try {
      Speech.stop();
      Speech.speak(
        word,
        resolveSpeechOptions({ speechAccent, speechRate, speechPitch })
      );
    } catch {
      toast.info(tr("当前设备不支持朗读"));
    }
  };

  const startReview = () => {
    const nextQueue = reviewQueue(vocabulary);
    if (!nextQueue.length) {
      toast.info(tr("今天没有到期生词，可以稍后再来复习"));
      return;
    }
    setQueue(nextQueue);
    setQueueIndex(0);
    setReveal(false);
    setReviewing(true);
  };

  const grade = (value: ReviewGrade) => {
    const current = queue[queueIndex];
    if (!current) return;
    const now = Date.now();
    updateVocabulary(current.id, {
      ...scheduleReview(current, value, now),
      updatedAt: now,
    });
    if (queueIndex + 1 >= queue.length) {
      setReviewing(false);
      setQueue([]);
      setQueueIndex(0);
      toast.success(tr("本轮复习完成"));
      return;
    }
    setQueueIndex((index) => index + 1);
    setReveal(false);
  };

  const exportVocabulary = async (kind: 'csv' | 'anki') => {
    if (!vocabulary.length) {
      toast.info(tr("生词本为空，先在播放页长按单词收藏吧"));
      return;
    }
    let path: string | null = null;
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        toast.info(tr("当前设备没有可用的系统分享面板"));
        return;
      }
      const content = kind === 'csv' ? vocabularyToCsv(vocabulary) : vocabularyToAnkiTsv(vocabulary);
      const filename =
        kind === 'csv' ? 'kissly-vocabulary.csv' : 'kissly-vocabulary-anki.txt';
      path = `${FileSystem.cacheDirectory}${sanitizeFilename(filename)}`;
      await FileSystem.writeAsStringAsync(path, content);
      await Sharing.shareAsync(path, {
        mimeType: kind === 'csv' ? 'text/csv' : 'text/tab-separated-values',
        dialogTitle: tr("导出生词本"),
        UTI: kind === 'csv' ? 'public.comma-separated-values-text' : 'public.plain-text',
      });
    } catch (error) {
      toast.error(
        tr("导出失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    } finally {
      await cleanupTempExportFile(path, FileSystem.deleteAsync);
    }
  };

  const confirmRemove = (entry: WordEntry) => {
    Alert.alert(tr("移出生词本？"), tr("将删除「{word}」及其释义缓存。", { word: entry.word }), [
      { text: tr("取消"), style: 'cancel' },
      {
        text: tr("删除"),
        style: 'destructive',
        onPress: () => removeVocabulary(entry.id),
      },
    ]);
  };

  const currentWord = queue[queueIndex];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader
        title={tr("生词本")}
        subtitle={tr("长按字幕单词收藏，按 1/3/7/15 天间隔复习")}
        right={
          <Pressable
            onPress={() => exportVocabulary('csv')}
            hitSlop={8}
            radius={RADIUS.pill}
            style={styles.headerBtn}
          >
            <Ionicons name="share-outline" size={21} color={theme.colors.primary} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 60,
          paddingTop: 8,
          width: '100%',
          maxWidth: layout.contentMaxWidth,
          alignSelf: 'center',
        }}
        keyboardShouldPersistTaps="handled"
      >
        {reviewing && currentWord ? (
          <Card style={{ padding: 18 }}>
            <View style={styles.reviewTop}>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                {tr("复习")}{queueIndex + 1} / {queue.length}
              </Text>
              <Pressable onPress={() => setReviewing(false)} hitSlop={8}>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{tr("退出")}</Text>
              </Pressable>
            </View>
            <Text style={{ color: theme.colors.text, fontSize: 30, fontWeight: '900', marginTop: 14 }}>
              {currentWord.word}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              {currentWord.lemma && currentWord.lemma !== currentWord.word ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}>
                  {tr("原形")}{currentWord.lemma}
                </Text>
              ) : null}
              {currentWord.phoneticUs || currentWord.phoneticUk ? (
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
                  {currentWord.phoneticUs || currentWord.phoneticUk}
                </Text>
              ) : null}
              <Pressable
                onPress={() => speak(currentWord.word)}
                hitSlop={8}
                radius={RADIUS.pill}
                style={{ padding: 5 }}
              >
                <Ionicons name="volume-medium" size={18} color={theme.colors.primary} />
              </Pressable>
            </View>
            {currentWord.sentence ? (
              <Text style={{ color: theme.colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 12 }}>
                {currentWord.sentence}
              </Text>
            ) : null}
            {reveal ? (
              <View style={{ marginTop: 14 }}>
                <Text style={{ color: theme.colors.text, fontSize: 16, fontWeight: '700', lineHeight: 23 }}>
                  {currentWord.meaning || tr("（暂无释义）")}
                </Text>
                {currentWord.sentenceTranslation ? (
                  <Text style={{ color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20, marginTop: 6 }}>
                    {currentWord.sentenceTranslation}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Pressable
                onPress={() => setReveal(true)}
                style={[styles.revealBtn, { backgroundColor: theme.colors.primarySoft }]}
              >
                <Text style={{ color: theme.colors.primary, fontSize: 14, fontWeight: '800' }}>
                  {tr("点击显示释义")}</Text>
              </Pressable>
            )}
            <View style={styles.gradeRow}>
              <Pressable
                onPress={() => grade('unknown')}
                style={[styles.gradeBtn, { backgroundColor: `${theme.colors.danger}18` }]}
              >
                <Text style={{ color: theme.colors.danger, fontSize: 13, fontWeight: '800' }}>{tr("不认识")}</Text>
              </Pressable>
              <Pressable
                onPress={() => grade('fuzzy')}
                style={[styles.gradeBtn, { backgroundColor: `${theme.colors.warning}1C` }]}
              >
                <Text style={{ color: theme.colors.warning, fontSize: 13, fontWeight: '800' }}>{tr("模糊")}</Text>
              </Pressable>
              <Pressable
                onPress={() => grade('known')}
                style={[styles.gradeBtn, { backgroundColor: `${theme.colors.success}1C` }]}
              >
                <Text style={{ color: theme.colors.success, fontSize: 13, fontWeight: '800' }}>{tr("认识")}</Text>
              </Pressable>
            </View>
          </Card>
        ) : (
          <>
            <Card style={{ padding: 16 }}>
              <View style={styles.summaryRow}>
                <SummaryCell label={tr("总词数")} value={summary.total} color={theme.colors.text} />
                <SummaryCell label={tr("待复习")} value={summary.due} color={theme.colors.primary} />
                <SummaryCell label={tr("学习中")} value={summary.learning} color={theme.colors.warning} />
                <SummaryCell label={tr("已掌握")} value={summary.known} color={theme.colors.success} />
              </View>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <Pressable
                  onPress={startReview}
                  style={[styles.primaryBtn, { backgroundColor: theme.colors.primary, flex: 1 }]}
                >
                  <Ionicons name="albums-outline" size={16} color={theme.colors.onPrimary} />
                  <Text style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '800' }}>
                    {tr("开始复习")}{summary.due > 0 ? `（${summary.due}）` : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => exportVocabulary('anki')}
                  style={[styles.secondaryBtn, { borderColor: theme.colors.border }]}
                >
                  <Ionicons name="download-outline" size={15} color={theme.colors.text} />
                  <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>
                    Anki
                  </Text>
                </Pressable>
              </View>
            </Card>

            <View style={[styles.searchBox, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
              <Ionicons name="search" size={17} color={theme.colors.textTertiary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={tr("搜索单词、释义或例句")}
                placeholderTextColor={theme.colors.textTertiary}
                style={{ flex: 1, color: theme.colors.text, fontSize: 14, paddingVertical: 0 }}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {query ? (
                <Pressable onPress={() => setQuery('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={17} color={theme.colors.textTertiary} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
              {(
                [
                  ['all', tr("全部")],
                  ['due', tr("待复习")],
                  ['learning', tr("学习中")],
                  ['known', tr("已掌握")],
                ] as Array<[FilterId, string]>
              ).map(([id, label]) => {
                const active = filter === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => setFilter(id)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? theme.colors.primary : theme.colors.card,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? theme.colors.onPrimary : theme.colors.textSecondary, fontSize: 12.5, fontWeight: '700' }}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        {!reviewing && filtered.length === 0 ? (
          <View style={{ alignItems: 'center', paddingVertical: 48 }}>
            <Ionicons name="book-outline" size={42} color={theme.colors.textTertiary} />
            <Text style={{ color: theme.colors.text, fontSize: 16, fontWeight: '800', marginTop: 12 }}>
              {vocabulary.length ? tr("没有匹配的生词") : tr("生词本还是空的")}
            </Text>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 13, marginTop: 6, textAlign: 'center', lineHeight: 20 }}>
              {vocabulary.length
                ? tr("换个关键词或筛选条件试试")
                : tr("在播放页长按字幕里的英文单词，选择收藏就会出现在这里")}
            </Text>
            {!vocabulary.length ? (
              <Pressable
                onPress={() => router.back()}
                style={[styles.primaryBtn, { backgroundColor: theme.colors.primary, marginTop: 16 }]}
              >
                <Text style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '800' }}>{tr("去播放页试试")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!reviewing && filtered.length > 0 ? (
          <>
            <SectionTitle title={tr("生词（{count}）", { count: filtered.length })} />
            <View style={{ flexDirection: layout.columns === 2 ? 'row' : 'column', flexWrap: 'wrap', gap: 10 }}>
              {filtered.map((entry) => (
              <View
                key={entry.id}
                style={layout.columns === 2 ? { width: '48.8%' } : { width: '100%' }}
              >
              <Card style={{ padding: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={{ color: theme.colors.text, fontSize: 19, fontWeight: '900' }}>
                        {entry.word}
                      </Text>
                      {entry.lemma && entry.lemma !== entry.word ? (
                        <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5 }}>
                          {entry.lemma}
                        </Text>
                      ) : null}
                      <View style={[styles.badge, { backgroundColor: masteryBg(theme, entry.mastery) }]}>
                        <Text style={{ color: masteryColor(theme, entry.mastery), fontSize: 10.5, fontWeight: '800' }}>
                          {entry.mastery === 'known' ? tr("已掌握") : entry.mastery === 'learning' ? tr("学习中") : tr("新词")}
                        </Text>
                      </View>
                    </View>
                    {entry.phoneticUs || entry.phoneticUk ? (
                      <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, marginTop: 2 }}>
                        {entry.phoneticUs || entry.phoneticUk}
                      </Text>
                    ) : null}
                    {entry.meaning ? (
                      <Text style={{ color: theme.colors.text, fontSize: 14, lineHeight: 20, marginTop: 6 }}>
                        {entry.meaning}
                      </Text>
                    ) : null}
                    {entry.sentence ? (
                      <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 6 }} numberOfLines={3}>
                        {entry.sentence}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'center', gap: 8 }}>
                    <Pressable onPress={() => speak(entry.word)} hitSlop={6} radius={RADIUS.pill} style={{ padding: 6 }}>
                      <Ionicons name="volume-medium" size={19} color={theme.colors.primary} />
                    </Pressable>
                    <Pressable onPress={() => confirmRemove(entry)} hitSlop={6} radius={RADIUS.pill} style={{ padding: 6 }}>
                      <Ionicons name="trash-outline" size={18} color={theme.colors.textTertiary} />
                    </Pressable>
                  </View>
                </View>
              </Card>
              </View>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SummaryCell({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ color, fontSize: 20, fontWeight: '900' }}>{value}</Text>
      <Text style={{ color: '#969AA3', fontSize: 10.5, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function masteryColor(theme: ReturnType<typeof useAppTheme>, mastery: WordEntry['mastery']) {
  if (mastery === 'known') return theme.colors.success;
  if (mastery === 'learning') return theme.colors.warning;
  return theme.colors.primary;
}
function masteryBg(theme: ReturnType<typeof useAppTheme>, mastery: WordEntry['mastery']) {
  const color = masteryColor(theme, mastery);
  return `${color}1A`;
}

const styles = StyleSheet.create({
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  summaryRow: { flexDirection: 'row' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: RADIUS.control,
    paddingHorizontal: 14,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 42,
    borderRadius: RADIUS.control,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: RADIUS.control,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    marginTop: 14,
  },
  filterChip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: RADIUS.pill },
  reviewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  revealBtn: {
    marginTop: 16,
    height: 44,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  gradeBtn: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});