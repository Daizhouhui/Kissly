import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { SLEEP_TIMER_PRESETS, formatSleepRemaining, sleepPresetLabelKey } from '../state/sleep';
import { usePlayerSelector, usePlayerT } from './hooks';
import { Chip, SectionTitle, TextButton } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function MorePanelSleep(props: { controller: PlayerController }) {
  const { styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const sleepTimer = usePlayerSelector(controller, (state) => state.sleepTimer);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (sleepTimer.deadlineAt == null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [sleepTimer.deadlineAt]);

  return (
    <View testID="more-panel-sleep">
      <SectionTitle title={playerT('more.sleepTimer')} subtitle={playerT('more.sleepHint')} />
      <View style={styles.row}>
        {SLEEP_TIMER_PRESETS.map((preset) => (
          <Chip
            key={String(preset)}
            label={playerT(sleepPresetLabelKey(preset))}
            active={sleepTimer.preset === preset}
            onPress={() => controller.act({ kind: 'startSleep', preset })}
            testID={`sleep-preset-${preset}`}
          />
        ))}
      </View>
      {sleepTimer.preset != null ? (
        <View style={styles.status}>
          <Text style={styles.remaining} testID="sleep-panel-remaining">
            {sleepTimer.deadlineAt != null
              ? playerT('more.sleepRemaining', {
                  time: formatSleepRemaining(sleepTimer.deadlineAt - now),
                })
              : playerT('more.sleepEndOfVideo')}
          </Text>
          <TextButton
            label={playerT('more.cancelSleep')}
            onPress={() => controller.act({ kind: 'cancelSleep' })}
            testID="sleep-cancel"
          />
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
    },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
    },
    remaining: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '600',
    },
  });
