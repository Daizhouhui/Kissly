import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { logger } from '@/src/app/runtime/services';
import {
  attachNotificationResponseListener,
  processInitialNotificationResponse,
} from './notificationResponse';
import type { NotificationResponseLike } from './notificationRouting';

let installed = false;
let responseListenerInstalled = false;

function installResponseHandling(): void {
  if (!responseListenerInstalled) {
    const attached = attachNotificationResponseListener({
      addNotificationResponseReceivedListener: (listener) =>
        Notifications.addNotificationResponseReceivedListener((response) =>
          listener(response as NotificationResponseLike),
        ),
    });
    if (!attached) {
      logger.warn('notification response listener install failed');
    } else {
      responseListenerInstalled = true;
    }
  }
  try {
    processInitialNotificationResponse(
      () => {
        if (typeof Notifications.getLastNotificationResponse !== 'function') return null;
        return Notifications.getLastNotificationResponse() as NotificationResponseLike | null;
      },
      () => {
        if (typeof Notifications.clearLastNotificationResponse === 'function') {
          Notifications.clearLastNotificationResponse();
        }
      },
    );
  } catch (error) {
    logger.warn('initial notification response handling failed', undefined, error);
  }
}

export function installNotificationHandler(): void {
  if (Platform.OS === 'web') return;
  if (!installed) {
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
  installResponseHandling();
}
