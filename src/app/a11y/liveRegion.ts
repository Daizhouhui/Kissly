import { AccessibilityInfo } from 'react-native';

export function announce(message: string): void {
  if (!message) return;
  AccessibilityInfo.announceForAccessibility(message);
}
