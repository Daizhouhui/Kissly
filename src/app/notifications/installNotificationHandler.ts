import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { logger } from '@/src/app/runtime/services';

let installed = false;

export function installNotificationHandler(): void {
  if (installed || Platform.OS === 'web') return;
  installed = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch (error) {
    logger.warn('notification handler install failed', undefined, error);
  }
}
