import { StyleSheet } from 'react-native';

import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';

export function createPrimitivesStyles(theme: PlayerTheme) {
  return StyleSheet.create({
    iconButton: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconButtonActive: {
      backgroundColor: theme.colors.accentSoft,
    },
    pressed: {
      opacity: 0.86,
      transform: [{ scale: 0.96 }],
    },
    disabled: {
      opacity: 0.38,
    },
    textButton: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: theme.colors.controlBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
    },
    textButtonActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    textButtonLabel: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '600',
    },
    textButtonLabelActive: {
      color: theme.colors.onPrimary,
    },
    chip: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xxs,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    chipActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    chipLabel: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '600',
    },
    chipLabelActive: {
      color: theme.colors.onPrimary,
    },
    rowGroup: {
      backgroundColor: theme.colors.groupBg,
      borderRadius: PLAYER_RADIUS.card,
      overflow: 'hidden',
    },
    rowGroupDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.hairline,
    },
    sectionTitle: {
      paddingTop: PLAYER_SPACING.lg,
      paddingBottom: PLAYER_SPACING.xs,
      gap: 2,
    },
    sectionTitleText: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '600',
    },
    sectionSubtitle: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      lineHeight: 18,
    },
    optionRow: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
      gap: PLAYER_SPACING.sm,
    },
    optionRowPressed: {
      backgroundColor: theme.colors.elevated,
    },
    optionText: {
      flex: 1,
      gap: 2,
    },
    optionLabel: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.callout,
      fontWeight: '600',
    },
    optionDescription: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      lineHeight: 18,
    },
    checkDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkDotSelected: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    switchTrack: {
      width: 48,
      height: 28,
      borderRadius: 14,
      backgroundColor: theme.colors.chipBg,
      padding: 3,
      justifyContent: 'center',
    },
    switchTrackOn: {
      backgroundColor: theme.colors.primary,
    },
    switchKnob: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.knob,
    },
    switchKnobOn: {
      alignSelf: 'flex-end',
      borderColor: 'transparent',
    },
    stepperRow: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
      gap: PLAYER_SPACING.sm,
    },
    stepperControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    stepperButton: {
      backgroundColor: theme.colors.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
    },
    stepperValue: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      minWidth: 64,
      textAlign: 'center',
    },
    sheetBackdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.scrim,
    },
    sheetScrim: {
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
      backgroundColor: theme.colors.sheetBg,
      borderTopLeftRadius: PLAYER_RADIUS.modal,
      borderTopRightRadius: PLAYER_RADIUS.modal,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.sheet,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.border,
      marginTop: PLAYER_SPACING.xs,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingTop: PLAYER_SPACING.xs,
      paddingBottom: PLAYER_SPACING.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.hairline,
    },
    sheetHeaderSpacer: {
      width: 36,
    },
    sheetTitle: {
      flex: 1,
      textAlign: 'center',
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.hero,
      fontWeight: '700',
      letterSpacing: -0.3,
    },
    sheetActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    sheetClose: {
      backgroundColor: theme.colors.elevated,
    },
    sheetContent: {
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingBottom: PLAYER_SPACING.lg,
    },
  });
}
