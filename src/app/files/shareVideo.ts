import { Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';

/** 与播放器既有链路一致的 YouTube 短链规则。 */
export function videoShareUrl(videoId: string): string {
  return `https://youtu.be/${encodeURIComponent(videoId)}`;
}

/**
 * 调起系统分享面板分享视频标题与链接。
 * 不可用、用户取消或抛错时返回 false，不向调用方抛异常；不写隐私日志。
 */
export async function shareVideoLink(input: { videoId: string; title?: string }): Promise<boolean> {
  try {
    const url = videoShareUrl(input.videoId);
    const message = input.title ? `${input.title}\n${url}` : url;
    await Share.share({ message, url });
    return true;
  } catch {
    return false;
  }
}

/** 复制视频链接到剪贴板；失败返回 false，不抛异常。 */
export async function copyVideoLink(videoId: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(videoShareUrl(videoId));
    return true;
  } catch {
    return false;
  }
}
