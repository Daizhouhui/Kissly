import { StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import { IconButton, Sheet } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';
import type { PlayerWordCardView } from './useWordLookup';

export type WordPanelProps = {
  card: PlayerWordCardView | null;
  onClose: () => void;
  onToggleSave: () => void;
  onRetry: () => void;
};

/** 例句里把命中词染成次强调紫（大小写不敏感、只染首个命中）。 */
function HighlightedSentence(props: {
  sentence: string;
  word: string;
  color: string;
  baseStyle: { color: string; fontSize: number; lineHeight: number };
}) {
  const { sentence, word, color, baseStyle } = props;
  const index = word ? sentence.toLowerCase().indexOf(word.toLowerCase()) : -1;
  if (index < 0) return <Text style={baseStyle}>{sentence}</Text>;
  return (
    <Text style={baseStyle}>
      {sentence.slice(0, index)}
      <Text style={{ color, fontWeight: '700' }}>{sentence.slice(index, index + word.length)}</Text>
      {sentence.slice(index + word.length)}
    </Text>
  );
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
              <Text style={styles.statusText} maxFontSizeMultiplier={1.4}>
                {playerT('word.loading')}
              </Text>
            </View>
          ) : card.error ? (
            <View style={styles.errorRow}>
              <Text style={styles.error} maxFontSizeMultiplier={1.6} testID="word-panel-error">
                {card.error}
              </Text>
              <IconButton
                size={36}
                icon="refresh"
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
          {card.sentence ? (
            <View style={styles.sentenceBox}>
              <HighlightedSentence
                sentence={card.sentence}
                word={card.word}
                color={theme.colors.ai}
                baseStyle={styles.sentenceText}
              />
            </View>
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
  });
