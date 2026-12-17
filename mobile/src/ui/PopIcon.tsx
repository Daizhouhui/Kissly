import { Ionicons } from '@expo/vector-icons';
import { ComponentProps, useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

/**
 * 收藏/书签等图标的状态切换弹跳反馈：
 * 点亮时先缩再回弹放大，取消时轻缩回弹。
 */
export function PopIcon({
  active,
  iconOn,
  iconOff,
  size,
  colorOn,
  colorOff,
}: {
  active: boolean;
  iconOn: IoniconName;
  iconOff: IoniconName;
  size: number;
  colorOn: string;
  colorOff: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const prevActiveRef = useRef(active);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    if (prevActiveRef.current === active) return;
    prevActiveRef.current = active;
    animRef.current?.stop();
    if (active) {
      scale.setValue(0.72);
      animRef.current = Animated.sequence([
        Animated.spring(scale, {
          toValue: 1.22,
          damping: 7,
          stiffness: 360,
          mass: 0.5,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          damping: 10,
          stiffness: 280,
          mass: 0.55,
          useNativeDriver: true,
        }),
      ]);
    } else {
      scale.setValue(1);
      animRef.current = Animated.sequence([
        Animated.timing(scale, {
          toValue: 0.85,
          duration: 70,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          damping: 12,
          stiffness: 300,
          mass: 0.55,
          useNativeDriver: true,
        }),
      ]);
    }
    animRef.current.start();
    return () => animRef.current?.stop();
  }, [active, scale]);
  return (
    <Animated.View pointerEvents="none" style={{ transform: [{ scale }] }}>
      <Ionicons
        name={active ? iconOn : iconOff}
        size={size}
        color={active ? colorOn : colorOff}
      />
    </Animated.View>
  );
}