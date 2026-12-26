import type { ViewStyle } from 'react-native';

export function pressFeedback(pressed: boolean, scale = 0.97): ViewStyle {
  return {
    opacity: pressed ? 0.9 : 1,
    transform: [{ scale: pressed ? scale : 1 }],
  };
}
