import { useCallback, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';

/**
 * Registers an Android hardware back handler only while the screen is focused.
 * Returning true consumes the event; returning false falls through to the navigator.
 * iOS never registers, keeping its native back gesture / modal behaviour untouched.
 */
export function useAndroidBackHandler(handler: () => boolean, enabled = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useFocusEffect(
    useCallback(() => {
      if (!enabled || Platform.OS !== 'android') return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () =>
        handlerRef.current(),
      );
      return () => subscription.remove();
    }, [enabled]),
  );
}
