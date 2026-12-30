import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { announce } from '../../app/a11y/liveRegion';
import { playerT, type PlayerMessageKey } from '../i18n';
import { PLAYER_FONT_SIZE, PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function NoticeToast(props: {
  tone: 'info' | 'success' | 'error';
  messageKey: PlayerMessageKey;
  vars?: Record<string, string | number>;
  onDismiss: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const tone =
    props.tone === 'error'
      ? { color: theme.colors.danger, bg: theme.colors.dangerSoft, icon: 'alert-circle' as const }
      : props.tone === 'success'
        ? {
            color: theme.colors.success,
            bg: theme.colors.successSoft,
            icon: 'checkmark-circle' as const,
          }
        : {
            color: theme.colors.primary,
            bg: theme.colors.accentSoft,
            icon: 'information-circle' as const,
          };
  const message = playerT(props.messageKey, props.vars);
  useEffect(() => {
    announce(message);
  }, [message]);
  return (
    <Pressable
      accessibilityRole="alert"
      accessibilityLabel={message}
      accessibilityHint={playerT('common.tapToDismiss')}
      onPress={props.onDismiss}
      style={[styles.notice, { borderColor: tone.color }, props.style]}
    >
      <View accessibilityElementsHidden style={[styles.noticeIcon, { backgroundColor: tone.bg }]}>
        <Ionicons name={tone.icon} size={18} color={tone.color} />
      </View>
      <Text style={styles.noticeText} maxFontSizeMultiplier={1.4}>
        {message}
      </Text>
    </Pressable>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    notice: {
      position: 'absolute',
      left: PLAYER_SPACING.lg,
      right: PLAYER_SPACING.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.sm,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xs,
      borderRadius: PLAYER_RADIUS.card,
      backgroundColor: theme.colors.glassStrong,
      borderWidth: StyleSheet.hairlineWidth,
      boxShadow: theme.shadow.toast,
      zIndex: 30,
    },
    noticeIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    noticeText: {
      flex: 1,
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '500',
    },
  });
