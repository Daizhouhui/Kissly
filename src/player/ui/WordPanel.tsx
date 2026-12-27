import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import { Sheet, TextButton } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';
import type { PlayerWordCardView } from './useWordLookup';

export type WordPanelProps = {
  card: PlayerWordCardView | null;
  onClose: () => void;
  onToggleSave: () => void;
  onRetry: () => void;
};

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
          {card.sentence ? (
            <View style={styles.sentenceBox}>
              <Text style={styles.sentence} maxFontSizeMultiplier={1.6}>
                {card.sentence}
              </Text>
            </View>
          ) : null}
          <View style={styles.actions}>
            <TextButton
              label={saveLabel}
              onPress={props.onToggleSave}
              active={card.saved}
              disabled={card.loading || !!card.error || card.saving}
              testID="word-panel-save"
            />
          </View>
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
      gap: PLAYER_SPACING.sm,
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
      fontWeight: '700',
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
      backgroundColor: theme.colors.elevated,
      borderRadius: PLAYER_RADIUS.control,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.sm,
    },
    sentence: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 21,
    },
    actions: {
      flexDirection: 'row',
      paddingTop: PLAYER_SPACING.xxs,
    },
  });
