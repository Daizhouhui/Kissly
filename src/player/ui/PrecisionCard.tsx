import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { A11Y_ROLES } from '../../app/a11y/roles';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { selectPrecisionRevealed } from '../state/selectors';
import { subtitleTextMetrics } from '../../core/subtitleTypography';
import { usePlayerSelector, usePlayerT } from './hooks';
import { IconButton, TextButton } from './primitives';
import {
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  TYPE,
  subtitleColorInTranscript,
  subtitleFamily,
  type PlayerTheme,
} from './theme';
import { usePlayerStyles } from './themeContext';

export function PrecisionCard(props: { controller: PlayerController }) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const precision = usePlayerSelector(controller, (state) => state.precision);
  const settings = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const windowVersion = usePlayerSelector(controller, (state) => state.captionWindowVersion);
  const revealed = usePlayerSelector(controller, selectPrecisionRevealed);
  if (!precision) return null;
  const window = controller.readWindow();
  const cue = window ? (window.cues[precision.cueIndex - window.startIndex] ?? null) : null;
  const originalColor = subtitleColorInTranscript(settings.originalColor, theme.colors);
  const translationColor = subtitleColorInTranscript(settings.translationColor, theme.colors);
  const showOriginal = revealed;
  const showTranslation = precision.translationVisible && Boolean(cue?.translation);
  const passLabel = playerT('precision.pass', {
    pass: precision.pass,
    total: precision.totalPasses,
  });
  const titleLabel = `${playerT('precision.title')} · ${passLabel}`;
  // 精听行高与译文缩放走锁定的 subtitleTextMetrics（listening 与竖屏同公式）。
  const originalMetrics = subtitleTextMetrics({
    surface: 'listening',
    line: 'original',
    mode: 'bilingual',
    baseSize: settings.listeningFontSize,
    weight: settings.originalWeight,
  });
  const translationMetrics = subtitleTextMetrics({
    surface: 'listening',
    line: 'translation',
    mode: 'bilingual',
    baseSize: settings.listeningFontSize,
    weight: settings.translationWeight,
  });

  return (
    <View style={styles.card} testID="precision-card" key={windowVersion}>
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <View accessibilityElementsHidden style={styles.iconWrap}>
            <Ionicons name="headset" size={14} color={theme.colors.primary} />
          </View>
          <Text
            accessibilityRole={A11Y_ROLES.header}
            accessibilityLabel={titleLabel}
            style={styles.title}
          >
            {playerT('precision.title')}
          </Text>
        </View>
        <View style={styles.passPill}>
          <Text style={styles.pass}>{passLabel}</Text>
        </View>
        <IconButton
          icon="close"
          label={playerT('actions.exitPrecision')}
          onPress={() => controller.act({ kind: 'precisionExit' })}
          size={36}
          style={styles.closeButton}
          testID="precision-exit"
        />
      </View>
      <View style={styles.body}>
        {showOriginal && cue ? (
          <Text
            style={[
              styles.original,
              {
                fontSize: originalMetrics.fontSize,
                lineHeight: originalMetrics.lineHeight,
                color: originalColor,
                fontFamily: subtitleFamily(settings.originalFont),
                fontWeight: originalMetrics.fontWeight,
              },
            ]}
            testID="precision-original"
          >
            {cue.text}
          </Text>
        ) : (
          <TextButton
            label={playerT(
              settings.listeningOriginalMode === 'tap'
                ? 'precision.tapOriginal'
                : 'precision.tapBoth',
            )}
            onPress={() => controller.act({ kind: 'precisionReveal' })}
            active
            testID="precision-reveal"
          />
        )}
        {showTranslation && cue?.translation ? (
          <Text
            style={[
              styles.translation,
              {
                fontSize: translationMetrics.fontSize,
                lineHeight: translationMetrics.lineHeight,
                color: translationColor,
                fontFamily: subtitleFamily(settings.translationFont),
                fontWeight: translationMetrics.fontWeight,
              },
            ]}
            testID="precision-translation"
          >
            {cue.translation}
          </Text>
        ) : null}
      </View>
      <View style={styles.footer}>
        <Text style={styles.meta}>
          {playerT('precision.repeatCountValue', { count: settings.repeatCount })}
          {' · '}
          {playerT('precision.repeatIntervalValue', { count: settings.repeatInterval })}
        </Text>
        <View style={styles.footerActions}>
          <TextButton
            label={playerT('precision.translation')}
            onPress={() => controller.act({ kind: 'precisionToggleTranslation' })}
            active={precision.translationVisible}
            testID="precision-toggle-translation"
          />
          <TextButton
            label={playerT('precision.listeningSettings')}
            onPress={() => controller.act({ kind: 'openMorePanel', panel: 'listening' })}
            testID="precision-settings"
          />
        </View>
      </View>
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    card: {
      marginHorizontal: PLAYER_SPACING.md,
      marginTop: PLAYER_SPACING.sm,
      padding: PLAYER_SPACING.md,
      borderRadius: PLAYER_RADIUS.card,
      backgroundColor: theme.colors.glassStrong,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.card,
      gap: PLAYER_SPACING.sm,
      zIndex: 8,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    titleWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
    },
    iconWrap: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    title: {
      ...TYPE.label,
      color: theme.colors.text,
    },
    passPill: {
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: theme.colors.accentSoft,
    },
    pass: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    closeButton: {
      backgroundColor: theme.colors.elevated,
    },
    body: {
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
      minHeight: 72,
      justifyContent: 'center',
      paddingVertical: PLAYER_SPACING.xs,
    },
    original: {
      textAlign: 'center',
    },
    translation: {
      textAlign: 'center',
    },
    footer: {
      gap: PLAYER_SPACING.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.hairline,
      paddingTop: PLAYER_SPACING.xs,
    },
    meta: {
      ...TYPE.caption,
      color: theme.colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    footerActions: {
      flexDirection: 'row',
      gap: PLAYER_SPACING.xs,
    },
  });
