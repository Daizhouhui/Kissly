import { StyleSheet } from 'react-native';

import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, TYPE, type PlayerTheme } from './theme';

export function createTranscriptListStyles(theme: PlayerTheme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingHorizontal: PLAYER_SPACING.lg,
      paddingTop: PLAYER_SPACING.sm,
      paddingBottom: PLAYER_SPACING.xs,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
    },
    followingChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: theme.colors.accentSoft,
    },
    followingDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.primary,
    },
    following: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '700',
    },
    content: {
      paddingHorizontal: PLAYER_SPACING.md,
      paddingBottom: PLAYER_SPACING.xxl,
    },
    row: {
      alignItems: 'stretch',
      paddingVertical: 6,
      borderRadius: PLAYER_RADIUS.control,
    },
    rowPressed: {
      opacity: 0.82,
    },
    metaTime: {
      ...TYPE.caption,
      fontSize: PLAYER_FONT_SIZE.body,
      color: theme.colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    rowText: {
      gap: 4,
    },
    original: {
      color: theme.colors.textSecondary,
    },
    translation: {
      color: theme.colors.textMuted,
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: PLAYER_SPACING.sm,
      padding: PLAYER_SPACING.xl,
    },
    emptyIcon: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.amberSoft,
    },
    emptyText: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
      textAlign: 'center',
    },
  });
}
