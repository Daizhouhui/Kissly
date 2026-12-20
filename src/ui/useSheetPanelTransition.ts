import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

type SheetPanel = 'main' | string;

/**
 * Secondary panel transition inside the player bottom sheet: a light
 * horizontal shift + fade toward the navigation direction, and a state reset
 * whenever the sheet opens.
 */
export function useSheetPanelTransition(
  sheet: boolean,
  sheetPanel: SheetPanel,
  sheetMounted: boolean
) {
  const sheetPanelOffset = useRef(new Animated.Value(0)).current;
  const sheetPanelOpacity = useRef(new Animated.Value(1)).current;
  const sheetPanelAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const sheetPanelDirectionRef = useRef<1 | -1>(1);
  const sheetPanelPrevRef = useRef<SheetPanel>('main');

  useEffect(() => {
    if (!sheet) return;
    sheetPanelPrevRef.current = sheetPanel;
    sheetPanelAnimRef.current?.stop();
    sheetPanelOffset.setValue(0);
    sheetPanelOpacity.setValue(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  useEffect(() => {
    if (!sheetMounted || !sheet) return;
    if (sheetPanelPrevRef.current === sheetPanel) return;
    sheetPanelPrevRef.current = sheetPanel;
    sheetPanelAnimRef.current?.stop();
    const direction = sheetPanelDirectionRef.current;
    sheetPanelOffset.setValue(direction * 14);
    sheetPanelOpacity.setValue(0.72);
    const anim = Animated.parallel([
      Animated.timing(sheetPanelOffset, {
        toValue: 0,
        duration: 170,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetPanelOpacity, {
        toValue: 1,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    sheetPanelAnimRef.current = anim;
    anim.start();
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetPanel, sheet, sheetMounted]);

  return {
    sheetPanelOffset,
    sheetPanelOpacity,
    sheetPanelAnimRef,
    sheetPanelDirectionRef,
  };
}