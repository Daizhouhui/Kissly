import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { playerT } from '../i18n';
import { IconButton, TextButton } from './primitives';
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

/** 查词面板（点词弹层）：Trancy 形态——头部圆钮行（关/收藏）、大词名、释义、例句卡。 */
export function WordPanel(props: WordPanelProps) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { card } = props;
  const phonetics = card
    ? [
        card.phoneticUs ? `US /${card.phoneticUs}/` : '',
        card.phoneticUk ? `UK /${card.phoneticUk}/` : '',
      ]
        .filter(Boolean)
        .join('   ')
    : '';
  const saveLabel = card?.saved ? playerT('word.remove') : playerT('word.save');
  const parts = card?.sentence ? splitSentenceHit(card.sentence, card.word) : [];
  return (
    <Modal visible={card != null} transparent animationType="slide" onRequestClose={props.onClose}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playerT('common.close')}
          style={styles.scrim}
          onPress={props.onClose}
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(PLAYER_SPACING.xl, insets.bottom + 12) }]}
          testID="word-panel"
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <IconButton
              icon="close"
              label={playerT('common.close')}
              onPress={props.onClose}
              size={44}
              style={styles.circleButton}
            />
            <View style={styles.headerSpacer} />
            <IconButton
              icon={card?.saved ? 'heart' : 'heart-outline'}
              label={saveLabel}
              onPress={props.onToggleSave}
              active={card?.saved === true}
              disabled={card?.loading || !!card?.error || card?.saving}
              size={44}
              style={styles.circleButton}
              testID="word-panel-save"
            />
          </View>
          {card ? (
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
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
                <Text
                  style={styles.meaning}
                  maxFontSizeMultiplier={1.6}
                  testID="word-panel-meaning"
                >
                  {card.meaning}
                </Text>
              )}
              {parts.length > 0 ? (
                <View style={styles.sentenceCard}>
                  <Text style={styles.sentence} maxFontSizeMultiplier={1.6}>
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
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.scrim,
    },
    scrim: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    sheet: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      maxHeight: '86%',
      backgroundColor: theme.colors.surface,
      borderTopLeftRadius: PLAYER_RADIUS.modal,
      borderTopRightRadius: PLAYER_RADIUS.modal,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.sheet,
    },
    handle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.border,
      marginTop: PLAYER_SPACING.xs,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingTop: PLAYER_SPACING.xs,
      paddingBottom: PLAYER_SPACING.xs,
      gap: PLAYER_SPACING.xs,
    },
    headerSpacer: {
      flex: 1,
    },
    circleButton: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.hairline,
    },
    content: {
      paddingHorizontal: PLAYER_SPACING.md,
      paddingBottom: PLAYER_SPACING.lg,
      gap: PLAYER_SPACING.xs,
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
      fontWeight: '500',
    },
    errorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: PLAYER_SPACING.sm,
    },
    error: {
      flex: 1,
      color: theme.colors.danger,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
    },
    sentenceCard: {
      backgroundColor: theme.colors.surfaceAlt,
      borderRadius: PLAYER_RADIUS.control,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.md,
      marginTop: PLAYER_SPACING.xs,
    },
    sentence: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.title,
      fontWeight: '600',
      lineHeight: 24,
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
