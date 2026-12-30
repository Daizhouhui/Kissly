import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';

export type SkeletonShape = 'rect' | 'circle';

export type SkeletonVariant = 'videoRow' | 'squareRow' | 'avatarRow' | 'textCard' | 'statCard';

const PULSE_MIN = 0.6;
const PULSE_MAX = 1;
const PULSE_HALF_MS = 600;

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  shape?: SkeletonShape;
  /** 脉冲动画开关；系统减弱动态效果时自动退化为静态。默认开启。 */
  animated?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const HIDDEN_FROM_ACCESSIBILITY = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
};

/**
 * 基础骨架条：填充色取主题 skeleton token，不写死色值。
 * 脉冲动画只作用于填充透明度（0.6 ↔ 1，1.2s 线性循环），不改变布局尺寸；
 * 关闭动画或系统减弱动态效果时渲染静态条。
 */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = 8,
  shape = 'rect',
  animated = true,
  style,
  testID,
}: SkeletonProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const motion = animated && !reducedMotion;
  const opacity = useRef(new Animated.Value(PULSE_MAX)).current;

  useEffect(() => {
    if (!motion) return;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: PULSE_MIN,
          duration: PULSE_HALF_MS,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: PULSE_MAX,
          duration: PULSE_HALF_MS,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [motion, opacity]);

  const baseStyle: ViewStyle = {
    width,
    height,
    borderRadius: shape === 'circle' ? 999 : radius,
    borderCurve: 'continuous',
    backgroundColor: theme.colors.skeleton,
  };

  if (!motion) {
    return <View testID={testID} style={[baseStyle, style]} {...HIDDEN_FROM_ACCESSIBILITY} />;
  }

  return (
    <Animated.View
      testID={testID}
      style={[baseStyle, style, { opacity }]}
      {...HIDDEN_FROM_ACCESSIBILITY}
    />
  );
}

interface VariantProps {
  animated?: boolean;
  /** statCard 等卡组变体是否展示右侧图标占位。 */
  showIcon?: boolean;
}

function CardSkeleton({
  showIcon,
  animated,
  children,
}: VariantProps & { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={styles.cardRow}>
        <View style={styles.cardLines}>{children}</View>
        {showIcon ? <Skeleton width={24} height={24} radius={8} animated={animated} /> : null}
      </View>
    </View>
  );
}

function VideoRowSkeleton({ animated }: VariantProps) {
  return (
    <View style={styles.row}>
      <Skeleton width={168} height={94} radius={14} animated={animated} />
      <View style={styles.rowLines}>
        <Skeleton width="92%" height={15} animated={animated} />
        <Skeleton width="64%" height={13} animated={animated} />
        <Skeleton width="40%" height={12} animated={animated} />
      </View>
    </View>
  );
}

function SquareRowSkeleton({ animated }: VariantProps) {
  return (
    <View style={styles.row}>
      <Skeleton width={108} height={108} radius={14} animated={animated} />
      <View style={styles.rowLines}>
        <Skeleton width="80%" height={14} animated={animated} />
        <Skeleton width="50%" height={12} animated={animated} />
      </View>
    </View>
  );
}

function AvatarRowSkeleton({ animated }: VariantProps) {
  return (
    <View style={styles.row}>
      <Skeleton width={48} height={48} shape="circle" animated={animated} />
      <View style={styles.rowLines}>
        <Skeleton width="70%" height={14} animated={animated} />
        <Skeleton width="45%" height={12} animated={animated} />
      </View>
      <Skeleton width={32} height={32} radius={10} animated={animated} style={styles.rightButton} />
    </View>
  );
}

function TextCardSkeleton({ animated, showIcon }: VariantProps) {
  return (
    <CardSkeleton animated={animated} showIcon={showIcon}>
      <Skeleton width="56%" height={14} animated={animated} />
      <Skeleton width="92%" height={13} animated={animated} />
      <Skeleton width="78%" height={13} animated={animated} />
      <Skeleton width="86%" height={12} animated={animated} />
      <Skeleton width="70%" height={12} animated={animated} />
      <Skeleton width="40%" height={11.5} animated={animated} />
    </CardSkeleton>
  );
}

function StatCardSkeleton({ animated, showIcon }: VariantProps) {
  return (
    <CardSkeleton animated={animated} showIcon={showIcon}>
      <Skeleton width="58%" height={24} radius={8} animated={animated} />
      <Skeleton width="82%" height={12} radius={6} animated={animated} />
    </CardSkeleton>
  );
}

function SkeletonVariant({
  variant,
  animated,
  showIcon,
}: VariantProps & { variant: SkeletonVariant }) {
  switch (variant) {
    case 'squareRow':
      return <SquareRowSkeleton animated={animated} />;
    case 'avatarRow':
      return <AvatarRowSkeleton animated={animated} />;
    case 'textCard':
      return <TextCardSkeleton animated={animated} showIcon={showIcon} />;
    case 'statCard':
      return <StatCardSkeleton animated={animated} showIcon={showIcon} />;
    default:
      return <VideoRowSkeleton animated={animated} />;
  }
}

export interface SkeletonListProps {
  /** 行/卡变体；默认 `videoRow`（向后兼容旧版 `<SkeletonList count={n} />`）。 */
  variant?: SkeletonVariant;
  count?: number;
  gap?: number;
  animated?: boolean;
  showIcon?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** 列表骨架：内置 progressbar 包装（role/label/busy），内部骨架条对读屏隐藏。 */
export function SkeletonList({
  variant = 'videoRow',
  count = 4,
  gap = 12,
  animated,
  showIcon = false,
  style,
  testID,
}: SkeletonListProps) {
  const { t } = useI18n();
  return (
    <View
      accessible
      accessibilityRole={A11Y_ROLES.progressbar}
      accessibilityLabel={t('common.loading')}
      accessibilityState={{ busy: true }}
      style={[styles.container, { gap }, style]}
      testID={testID}
    >
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonVariant key={index} variant={variant} animated={animated} showIcon={showIcon} />
      ))}
    </View>
  );
}

export interface SkeletonGridProps {
  columns?: number;
  count?: number;
  gap?: number;
  variant?: SkeletonVariant;
  animated?: boolean;
  showIcon?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** 网格骨架：列数/数量/间距可配，同样内置 progressbar 包装。 */
export function SkeletonGrid({
  columns = 2,
  count = 6,
  gap = 10,
  variant = 'videoRow',
  animated,
  showIcon = false,
  style,
  testID,
}: SkeletonGridProps) {
  const { t } = useI18n();
  const rows: number[][] = [];
  for (let i = 0; i < count; i += columns) {
    rows.push(Array.from({ length: Math.min(columns, count - i) }, (_, j) => i + j));
  }
  return (
    <View
      accessible
      accessibilityRole={A11Y_ROLES.progressbar}
      accessibilityLabel={t('common.loading')}
      accessibilityState={{ busy: true }}
      style={[styles.container, { gap }, style]}
      testID={testID}
    >
      {rows.map((rowKeys, rowIndex) => (
        <View key={rowIndex} style={[styles.gridRow, { gap }]}>
          {rowKeys.map((key) => (
            <View key={key} style={styles.gridCell}>
              <SkeletonVariant variant={variant} animated={animated} showIcon={showIcon} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  rowLines: { flex: 1, gap: 9 },
  card: {
    borderRadius: 14,
    borderCurve: 'continuous',
    padding: 12,
    gap: 8,
  },
  cardRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  cardLines: { flex: 1, gap: 8 },
  rightButton: { alignSelf: 'center' },
  gridRow: { flexDirection: 'row', gap: 10 },
  gridCell: { flex: 1 },
});
