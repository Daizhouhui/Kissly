import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, withAlpha } from '@/src/ui/theme/useTheme';

export type IconTileTone = 'neutral' | 'primary' | 'learning' | 'success' | 'warning' | 'danger';

/**
 * soft：淡色圆角方块（36dp 设置/我的行图标默认）；
 * gradient：彩色渐变方块（56dp 学习首页 tile 默认）。
 */
export type IconTileVariant = 'soft' | 'gradient';

export type IconTileProps = {
  icon: keyof typeof Ionicons.glyphMap;
  /** 36（行图标）或 56（tile 图标）；默认 36 */
  size?: 36 | 56;
  /** 不传时按尺寸推导：36 → soft，56 → gradient */
  variant?: IconTileVariant;
  /** 语义色系；默认 neutral */
  tone?: IconTileTone;
  /** 覆写图标尺寸（默认 36dp→18、56dp→24） */
  iconSize?: number;
  /** 提供无障碍标签时作为 image 播报；不传则视为装饰元素隐藏 */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

const ICON_SIZE_BY_TILE: Record<36 | 56, number> = { 36: 18, 56: 24 };

function resolveTone(theme: ReturnType<typeof useTheme>, tone: IconTileTone) {
  const { colors } = theme;
  switch (tone) {
    case 'primary':
      return {
        base: colors.primary,
        soft: colors.primarySoft,
        onBase: colors.onPrimary,
        onSoft: colors.primary,
      };
    case 'learning':
      return {
        base: colors.accentLearning,
        soft: colors.accentLearningSoft,
        onBase: colors.onAccentLearning,
        onSoft: colors.accentLearning,
      };
    case 'success':
      return {
        base: colors.success,
        soft: colors.successSoft,
        onBase: colors.onPrimary,
        onSoft: colors.success,
      };
    case 'warning':
      return {
        base: colors.warning,
        soft: colors.warningSoft,
        onBase: colors.onPrimary,
        onSoft: colors.warning,
      };
    case 'danger':
      return {
        base: colors.danger,
        soft: colors.dangerSoft,
        onBase: colors.onDanger,
        onSoft: colors.danger,
      };
    default:
      return {
        base: colors.textSecondary,
        soft: withAlpha(colors.textSecondary, 0.12),
        onBase: colors.surface,
        onSoft: colors.textSecondary,
      };
  }
}

/**
 * 图标方块（Trancy）：r14 圆角方块，36dp 淡色底（行图标）/ 56dp 彩色渐变（学习 tile）。
 * 纯装饰/语义色块，尺寸不使用固定文本高度，fontScale 不影响图标方块。
 */
export function IconTile({
  icon,
  size = 36,
  variant,
  tone = 'neutral',
  iconSize,
  accessibilityLabel,
  style,
}: IconTileProps) {
  const theme = useTheme();
  const palette = resolveTone(theme, tone);
  const resolvedVariant = variant ?? (size === 56 ? 'gradient' : 'soft');
  const resolvedIconSize = iconSize ?? ICON_SIZE_BY_TILE[size];
  const boxStyle = [styles.tile, { width: size, height: size }, style];
  const a11yProps = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : {
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };

  if (resolvedVariant === 'gradient') {
    return (
      <LinearGradient
        colors={[palette.base, withAlpha(palette.base, 0.78)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={boxStyle}
        {...a11yProps}
      >
        <Ionicons name={icon} size={resolvedIconSize} color={palette.onBase} />
      </LinearGradient>
    );
  }

  return (
    <View style={[boxStyle, { backgroundColor: palette.soft }]} {...a11yProps}>
      <Ionicons name={icon} size={resolvedIconSize} color={palette.onSoft} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
