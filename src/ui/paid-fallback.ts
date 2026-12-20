import { tr } from '@/src/core/i18n';
import { useAppStore } from '@/src/core/store';
import { appAlert } from '@/src/ui/app-alert';

let declinedForSession = false;

/**
 * 免费引擎失败、即将首次自动兜底到付费引擎时确认一次。
 * 确认后写入设置，后续不再打断；本次会话选择取消后不再重复弹窗。
 */
export function confirmPaidFallback(
  providerName: string
): Promise<boolean> {
  if (declinedForSession) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    appAlert.alert(
      tr('免费引擎失败，即将使用付费引擎'),
      tr('将尝试付费引擎「{provider}」，可能产生 API 费用。是否继续？', {
        provider: providerName,
      }),
      [
        {
          text: tr('取消'),
          style: 'cancel',
          onPress: () => {
            declinedForSession = true;
            finish(false);
          },
        },
        {
          text: tr('继续'),
          onPress: () => {
            useAppStore.getState().patchSettings({ paidFallbackConfirmed: true });
            finish(true);
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          declinedForSession = true;
          finish(false);
        },
      }
    );
  });
}