import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import { IconButton, Sheet, TextButton } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';
import type { PlayerWordCardView } from './useWordLookup';

export type WordPanelProps = {
  card: PlayerWordCardView | null;
  onClose: () => void;
  onToggleSave: () => void;
  onRetry: () => void;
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

export function WordPanel(props: WordPanelProps) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { card } = props;
  const phonetics = card
    ? [
        card.phoneticUs ? `US /${card.phoneticUs}/` : '',
        card.phoneticUk ? `UK /${card.phoneticUk}/` : '',
      ]
        .filter(Boolean)
        .join('   ')
    : '';
  const saveLabel = card?.saving
    ? playerT('word.saving')
    : card?.saved
      ? playerT('word.remove')
      : playerT('word.save');
  const parts = card?.sentence ? splitSentenceHit(card.sentence, card.word) : [];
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
            disabled={card?.loading || !!card?.error || card?.saving}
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
            <Text style={styles.word} maxFontSizeMultiplier={1.4} testID="word-panel-word">
              {card.word}
            </Text>
            {phonetics ? (
              <Text
                style={styles.phonetic}
                maxFontSizeMultiplier={1.4}
                testID="word-panel-phonetic"
              >
                {phonetics}
              </Text>
            ) : null}
          </View>
          {card.loading ? (
            <View style={styles.statusRow} testID="word-panel-loading">
              <ActivityIndicator size="small" color={theme.colors.primary} />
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
            <Text style={styles.meaning} maxFontSizeMultiplier={1.6} testID="word-panel-meaning">
              {card.meaning}
            </Text>
          )}
          {parts.length > 0 ? (
            <View style={styles.sentenceBox}>
              <Text style={styles.sentenceText} maxFontSizeMultiplier={1.6}>
                {parts.map((part, index) =>
                  part.hit ? (
                    <Text
                      key={index}
                      style={styles.sentenceHit}
                      testID="word-panel-sentence-hit"
                    >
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
      paddingHorizontal: PLAYER_SPACING.md,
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
    phonetic: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.body,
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
