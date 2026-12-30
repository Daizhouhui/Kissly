import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { CueSearchMatch } from '../../core/captions';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { formatTime } from './format';
import { usePlayerT } from './hooks';
import {
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  PLAYER_TOUCH_TARGET,
  type PlayerTheme,
} from './theme';
import { usePlayerStyles } from './themeContext';

export function CaptionSearch(props: { controller: PlayerController; onJump?: () => void }) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<CueSearchMatch[]>([]);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setMatches([]);
      setFailed(false);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      controller
        .searchCaptions(trimmed)
        .then((result) => {
          if (cancelled) return;
          setMatches(result);
          setFailed(false);
        })
        .catch(() => {
          if (cancelled) return;
          setMatches([]);
          setFailed(true);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [controller, query]);

  return (
    <View style={styles.container} testID="caption-search">
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={playerT('more.searchPlaceholder')}
        placeholderTextColor={theme.colors.textMuted}
        accessibilityLabel={playerT('transcript.search')}
        style={[styles.input, focused && styles.inputFocused]}
        autoCorrect={false}
        autoCapitalize="none"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        maxFontSizeMultiplier={1.3}
        testID="caption-search-input"
      />
      {!query.trim() ? (
        <Text style={styles.hint}>{playerT('more.searchHint')}</Text>
      ) : searching ? (
        <Text style={styles.hint}>{playerT('common.loading')}</Text>
      ) : failed ? (
        <Text style={styles.hint}>{playerT('transcript.searchFailed')}</Text>
      ) : matches.length === 0 ? (
        <Text style={styles.hint}>{playerT('more.noMatches', { query: query.trim() })}</Text>
      ) : (
        <>
          <Text style={styles.hint}>{playerT('more.foundCount', { count: matches.length })}</Text>
          <FlatList
            data={matches}
            keyExtractor={(match) => `${match.index}-${match.field}`}
            renderItem={({ item: match }) => {
              const fieldLabel = playerT(
                match.field === 'original'
                  ? 'transcript.searchOriginal'
                  : match.field === 'translation'
                    ? 'transcript.searchTranslation'
                    : 'transcript.searchBoth',
              );
              const matchLabel = `${formatTime(match.cue.start)} ${match.snippet} · ${fieldLabel}`;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={matchLabel}
                  onPress={() => {
                    controller.act({
                      kind: 'tapCue',
                      index: match.index,
                      startSec: match.cue.start,
                    });
                    props.onJump?.();
                  }}
                  style={({ pressed }) => [styles.match, pressed && styles.matchPressed]}
                  testID={`search-match-${match.index}`}
                >
                  <Text style={styles.matchTime}>{formatTime(match.cue.start)}</Text>
                  <View style={styles.matchText}>
                    <Text style={styles.matchSnippet}>{match.snippet}</Text>
                    <Text style={styles.matchField}>{fieldLabel}</Text>
                  </View>
                </Pressable>
              );
            }}
            nestedScrollEnabled
            style={styles.resultsList}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            showsVerticalScrollIndicator={false}
          />
        </>
      )}
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    container: {
      gap: PLAYER_SPACING.xs,
    },
    resultsList: {
      maxHeight: 360,
    },
    input: {
      color: theme.colors.text,
      backgroundColor: theme.colors.elevated,
      borderRadius: PLAYER_RADIUS.control,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xs,
      minHeight: 44,
      fontSize: PLAYER_FONT_SIZE.body,
      borderWidth: 1,
      borderColor: theme.colors.hairline,
    },
    inputFocused: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.surface,
    },
    hint: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
    },
    match: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.sm,
      minHeight: PLAYER_TOUCH_TARGET.minimum,
      paddingVertical: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.xs,
      borderRadius: PLAYER_RADIUS.control,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.hairline,
    },
    matchPressed: {
      backgroundColor: theme.colors.elevated,
    },
    matchTime: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.caption,
      width: 44,
      marginTop: 2,
    },
    matchText: {
      flex: 1,
      gap: 2,
    },
    matchSnippet: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.body,
    },
    matchField: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.caption,
    },
  });
