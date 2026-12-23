/**
 * 网络异常文案的唯一出处（视频 / 字幕 / 列表）。
 *
 * 三态结论来自 `networkDiagnose.diagnoseLoadFailure`，这里只负责把结论翻成
 * 「发生了什么 + 可能原因 + 下一步」的可读文案。播放器、首页与播客必须共用
 * 这里的实现，避免同一场景出现两句不同说法。
 */

import { tr } from './i18n';
import type { LoadFailureKind } from './networkDiagnose';

export type LoadIssueCopy = {
  icon: 'wifi-off' | 'timer-outline';
  title: string;
  message: string;
};

/** 播放器视频加载失败 / 超时。 */
export function videoIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: tr('网络未连接'),
      message: tr('请检查 Wi-Fi 或移动数据后重试。'),
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: tr('视频加载超时'),
      message: tr('连不上 YouTube，请检查网络或 VPN 后重试。'),
    };
  }
  return {
    icon: 'timer-outline',
    title: tr('视频加载超时'),
    message: tr('网络较慢，视频还没加载出来，请稍后重试。'),
  };
}

/** 播放器字幕加载失败 / 超时（纯文字提示，不带图标）。 */
export function captionIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: tr('字幕加载失败'),
      message: tr('网络未连接'),
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: tr('字幕加载失败'),
      message: tr('连不上 YouTube，请检查网络或 VPN'),
    };
  }
  return {
    icon: 'timer-outline',
    title: tr('字幕加载失败'),
    message: tr('网络较慢，请稍后重试'),
  };
}

/** 列表首屏（首页 / 播客）没有任何可用内容时的错误态。 */
export function feedIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: tr('网络未连接'),
      message: tr('请检查 Wi-Fi 或移动数据后重试。'),
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: tr('内容加载失败'),
      message: tr('连不上 YouTube，请检查网络或 VPN 后重试。'),
    };
  }
  return {
    icon: 'timer-outline',
    title: tr('内容加载失败'),
    message: tr('网络较慢，请稍后重试。'),
  };
}

export type LoadIssueSubject = 'video' | 'caption' | 'feed';

export function loadIssueCopy(
  subject: LoadIssueSubject,
  kind: LoadFailureKind
): LoadIssueCopy {
  if (subject === 'video') return videoIssueCopy(kind);
  if (subject === 'caption') return captionIssueCopy(kind);
  return feedIssueCopy(kind);
}