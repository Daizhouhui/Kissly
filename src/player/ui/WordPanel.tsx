import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { A11Y_ROLES } from '../../app/a11y/roles';
import { playerT } from '../i18n';
import { IconButton, Sheet, TextButton } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';
import type { PronunciationAccent, PlayerWordCardView } from './useWordLookup';

export type WordPanelProps = {
  card: PlayerWordCardView | null;
  onClose: () => void;
  onToggleSave: () => void;
  onRetry: () => void;
  onSpeak: (accent: PronunciationAccent) => void;
};

export type SentencePart = { text: string; hit: boolean };

/** 把查词句拆成「命中词 + 其余」段，命中段用次强调紫高亮（纯展示，不动数据）。 */
export function splitSentenceHit(sentence: string, word: string): SentencePart[] {
  const text = String(sentence ?? '');
  const target = String(word ?? '').trim();
  if (!text || !target) return [{ text, hit: false }];
  const parts: SentencePart[] = [];
  const pattern = new RegExp(`(${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i');
  let rest = text;
  while (rest.length > 0) {
    const match = pattern.exec(rest);
    if (!match || match.index === undefined) {
      parts.push({ text: rest, hit: false });
      break;
    }
    if (match.index > 0) parts.push({ text: rest.slice(0, match.index), hit: false });
    parts.push({ text: match[0], hit: true });
    rest = rest.slice(match.index + match[0].length);
  }
  return parts.filter((part) => part.text.length > 0);
}

/** 标签去空白、去重、去空串；旧缓存缺字段时返回空数组，不抛错。 */
export function uniqueTags(tags?: string[]): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    result.push(tag);
  }
  return result;
}

/** 义项同义词去空串；数据缺字段时返回空数组。 */
export function senseSynonyms(sense: { synonyms?: string[] }): string[] {
  if (!Array.isArray(sense.synonyms)) return [];
  return sense.synonyms
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function WordPanel(props: WordPanelProps) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { card } = props;
  const saveLabel = card?.saving
    ? playerT('word.saving')
    : card?.saved
      ? playerT('word.remove')
      : playerT('word.save');
  const parts = card?.sentence ? splitSentenceHit(card.sentence, card.word) : [];
  const tags = uniqueTags(card?.tags);
  const senses = card?.senses ?? [];
  const speakDisabled = !!card?.loading || !!card?.error;

  const usVisible = !!card && (!!card.phoneticUs || !!card.phoneticAudioUs);
  const ukVisible = !!card && (!!card.phoneticUk || !!card.phoneticAudioUk);

  return (
    <Sheet
      visible={card != null}
      title={playerT('word.title')}
      onClose={props.onClose}
      closeAlign="left"
      actions={
        <>
          <IconButton
            size={36}
            icon={card?.saved ? 'heart' : 'heart-outline'}
            label={saveLabel}
            onPress={props.onToggleSave}
            active={card?.saved}
            color={card?.saved ? theme.colors.danger : undefined}
            disabled={speakDisabled || card?.saving}
            testID="word-panel-save"
          />
          <IconButton
            size={36}
            icon="checkmark"
            label={playerT('common.close')}
            onPress={props.onClose}
            testID="word-panel-confirm"
          />
        </>
      }
      testID="word-panel"
    >
      {card ? (
        <View style={styles.body}>
          <View style={styles.headRow}>
            <Text
              accessibilityRole={A11Y_ROLES.header}
              style={styles.word}
              maxFontSizeMultiplier={1.4}
              testID="word-panel-word"
            >
              {card.word}
            </Text>
            {usVisible || ukVisible ? (
              <View style={styles.phonRow}>
                {usVisible ? (
                  <View style={styles.phonItem}>
                    <IconButton
                      icon="volume-medium"
                      size={28}
                      label={playerT('word.speakUs', { word: card.word })}
                      onPress={() => props.onSpeak('us')}
                      disabled={speakDisabled}
                      active={card.speakingAccent === 'us'}
                      testID="word-panel-speak-us"
                    />
                    {card.phoneticUs ? (
                      <Text style={styles.phonetic} maxFontSizeMultiplier={1.4}>
                        US /{card.phoneticUs}/
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {ukVisible ? (
                  <View style={styles.phonItem}>
                    <IconButton
                      icon="volume-medium"
                      size={28}
                      label={playerT('word.speakUk', { word: card.word })}
                      onPress={() => props.onSpeak('uk')}
                      disabled={speakDisabled}
                      active={card.speakingAccent === 'uk'}
                      testID="word-panel-speak-uk"
                    />
                    {card.phoneticUk ? (
                      <Text style={styles.phonetic} maxFontSizeMultiplier={1.4}>
                        UK /{card.phoneticUk}/
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {tags.length > 0 ? (
            <View style={styles.tagRow} testID="word-panel-tags">
              {tags.map((tag) => (
                <View key={tag} style={styles.tagChip}>
                  <Text style={styles.tagText} maxFontSizeMultiplier={1.4}>
                    {tag}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {card.loading ? (
            <View style={styles.statusRow} testID="word-panel-loading">
              <ActivityIndicator
                accessibilityRole={A11Y_ROLES.progressbar}
                accessibilityLabel={playerT('word.loading')}
                size="small"
                color={theme.colors.primary}
              />
              <Text style={styles.statusText} maxFontSizeMultiplier={1.4}>
                {playerT('word.loading')}
              </Text>
            </View>
          ) : card.error ? (
            <View style={styles.errorRow}>
              <Text style={styles.error} maxFontSizeMultiplier={1.6} testID="word-panel-error">
                {card.error}
              </Text>
              <TextButton
                label={playerT('common.retry')}
                onPress={props.onRetry}
                testID="word-panel-retry"
              />
            </View>
          ) : (
            <>
              {card.meaning ? (
                <Text
                  style={styles.meaning}
                  maxFontSizeMultiplier={1.6}
                  testID="word-panel-meaning"
                >
                  {card.meaning}
                </Text>
              ) : null}
              {senses.length > 0 ? (
                <View style={styles.sensesBox} testID="word-panel-senses">
                  {senses.map((sense, index) => {
                    const synonyms = senseSynonyms(sense);
                    return (
                      <View
                        key={`${index}-${sense.definition}`}
                        style={[index > 0 ? styles.senseRowDivider : styles.senseRow]}
                      >
                        <View style={styles.senseHead}>
                          {sense.pos ? (
                            <Text style={styles.sensePos} maxFontSizeMultiplier={1.4}>
                              {sense.pos}
                            </Text>
                          ) : null}
                          <Text style={styles.senseDef} maxFontSizeMultiplier={1.6}>
                            {sense.definition}
                          </Text>
                        </View>
                        {sense.example ? (
                          <Text style={styles.senseExample} maxFontSizeMultiplier={1.6}>
                            “{sense.example}”
                          </Text>
                        ) : null}
                        {synonyms.length > 0 ? (
                          <Text style={styles.senseSynonyms} maxFontSizeMultiplier={1.4}>
                            {synonyms.join(', ')}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </>
          )}

          {parts.length > 0 ? (
            <View style={styles.sentenceBox}>
              <Text style={styles.sentenceText} maxFontSizeMultiplier={1.6}>
                {parts.map((part, index) =>
                  part.hit ? (
                    <Text key={index} style={styles.sentenceHit} testID="word-panel-sentence-hit">
                      {part.text}
                    </Text>
                  ) : (
                    <Text key={index}>{part.text}</Text>
                  ),
                )}
              </Text>
            </View>
          ) : null}
          {card.saving ? (
            <Text style={styles.savingHint} maxFontSizeMultiplier={1.4}>
              {playerT('word.saving')}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    body: {
      paddingTop: PLAYER_SPACING.xs,
      gap: PLAYER_SPACING.md,
    },
    headRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.sm,
    },
    word: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.hero,
      fontWeight: '800',
      letterSpacing: -0.5,
    },
    phonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.xs,
    },
    phonItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
    },
    phonetic: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.body,
    },
    tagRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.xs,
    },
    tagChip: {
      backgroundColor: theme.colors.chipBg,
      borderRadius: PLAYER_RADIUS.control,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xs,
    },
    tagText: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '600',
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
      minHeight: 44,
    },
    statusText: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
    },
    meaning: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.headline,
      lineHeight: 28,
      fontWeight: '600',
    },
    sensesBox: {
      backgroundColor: theme.colors.groupBg,
      borderRadius: PLAYER_RADIUS.control + 1,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
      gap: PLAYER_SPACING.sm,
    },
    senseRow: {
      gap: PLAYER_SPACING.xxs,
    },
    senseRowDivider: {
      gap: PLAYER_SPACING.xxs,
      paddingTop: PLAYER_SPACING.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.hairline,
    },
    senseHead: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.sm,
    },
    sensePos: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '700',
      textTransform: 'lowercase',
    },
    senseDef: {
      flex: 1,
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 22,
    },
    senseExample: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      lineHeight: 20,
      fontStyle: 'italic',
    },
    senseSynonyms: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.small,
      lineHeight: 20,
    },
    errorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: PLAYER_SPACING.sm,
    },
    error: {
      flex: 1,
      color: theme.colors.warning,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
    },
    sentenceBox: {
      backgroundColor: theme.colors.surfaceAlt,
      borderRadius: PLAYER_RADIUS.control + 1,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.md,
    },
    sentenceText: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 22,
    },
    sentenceHit: {
      color: theme.colors.ai,
      fontWeight: '700',
    },
    savingHint: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
    },
  });
