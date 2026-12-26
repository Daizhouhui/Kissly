import { StyleSheet, View } from 'react-native';

import { playerT } from '../i18n';
import { RATE_DOTS, RATE_MAX, RATE_MIN, RATE_PRESETS } from '../bridge/constants';
import type { PlayerController } from '../state/controller';
import { formatRate } from './format';
import { usePlayerSelector, usePlayerT } from './hooks';
import { Chip, Sheet } from './primitives';
import { PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function RateSheet(props: { controller: PlayerController }) {
  const { styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const visible = usePlayerSelector(controller, (state) => state.sheets.rate);
  const rate = usePlayerSelector(controller, (state) => state.rate);
  const close = () => controller.act({ kind: 'closeSheet', sheet: 'rate' });
  const apply = (value: number) => controller.act({ kind: 'rate', rate: value });
  const presets = Array.from(new Set<number>([...RATE_PRESETS, 1.25, 1.75, RATE_MAX])).sort(
    (a, b) => a - b,
  );

  return (
    <Sheet visible={visible} title={playerT('rate.sheetTitle')} onClose={close} testID="rate-sheet">
      <View style={styles.current}>
        <Chip label={playerT('rate.value', { rate: formatRate(rate) })} active />
      </View>
      <View style={styles.grid}>
        {presets.map((value) => (
          <Chip
            key={value}
            label={formatRate(value)}
            active={Math.abs(rate - value) < 0.001}
            onPress={() => apply(value)}
            testID={`rate-option-${value}`}
          />
        ))}
      </View>
      <View style={styles.grid}>
        {RATE_DOTS.filter((value) => value >= RATE_MIN && value <= RATE_MAX).map((value) => (
          <Chip
            key={`dot-${value}`}
            label={formatRate(value)}
            active={Math.abs(rate - value) < 0.001}
            onPress={() => apply(value)}
            testID={`rate-dot-${value}`}
          />
        ))}
      </View>
    </Sheet>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    current: {
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
    },
  });
