import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { getAmbientGradient } from '@/src/core/foundation';
import { useTheme } from '@/src/ui/theme/useTheme';

/**
 * 页面顶部氛围光：Trancy 式玫瑰调，从屏幕顶部淡出到页面底色。
 * 绝对定位铺在页面背景之上、内容之下；学习/我的等页面不使用。
 * 色值来自 foundation 的 getAmbientGradient，动态封面取色落地后
 * 只需替换颜色来源，本组件结构不变。
 */
export function AmbientGlow({ strength = 'soft' }: { strength?: 'soft' | 'strong' }) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const gradient = getAmbientGradient(theme.mode, strength);
  const glowHeight = Math.max(360, height * gradient.heightRatio);
  return (
    <LinearGradient
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      colors={[gradient.top, gradient.mid, gradient.base]}
      locations={[0, 0.55, 1]}
      style={[StyleSheet.absoluteFill, styles.glow, { height: glowHeight }]}
    />
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
