import { forwardRef } from 'react';
import { Platform } from 'react-native';
import { WebView } from 'react-native-webview';

import { CONTINUOUS_CORNER } from '@/src/tokens';
import { AppPressable, AppPressableProps } from '@/src/ui/app-pressable';

export const PlayerPressable = forwardRef<any, AppPressableProps>((props, ref) => (
  <AppPressable {...props} pressableRef={ref} tone={props.tone ?? 'surface'} />
));
PlayerPressable.displayName = 'PlayerPressable';
export const Pressable = PlayerPressable;


export const radiusStyle = (radius: number) => ({
  borderRadius: radius,
  ...CONTINUOUS_CORNER,
});

// Portrait player gutter: keeps the back arrow, video, timestamps,
// transcript text and progress bar on one left edge.
export const PLAYER_GUTTER = 20;
// The player surface sits inside its own dark stage; 16 keeps the video
// visibly rounded without making the picture feel like a small card.
export const PLAYER_VIDEO_RADIUS = 14;
export const TRANSCRIPT_CONTENT_PADDING_TOP = 0;
export const CONTROLS_HIDE_DELAY_MS = 3000;
export const SEEK_GRAB_RADIUS = 22;
export const SEEK_CONFIRM_TIMEOUT_MS = 900;


export const AnyWebView: any = WebView;

// 使用手机版 YouTube 网页（m.youtube.com）与移动 UA：页面只有轻量播放器
// （无桌面观看页的大型推荐/评论 DOM），拖动进度条使用移动网页原生分段流，
// 与手机浏览器里的 YouTube 网页版一致。iOS 使用对应的移动 Safari UA。
export const WATCH_UA =
  Platform.OS === 'ios'
    ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    : 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

// 观看页 WebView 只允许停留在 YouTube 播放/登录相关域名，避免被广告或跳转带离。
export const WATCH_ALLOWED_HOSTS = [
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'consent.youtube.com',
  'accounts.youtube.com',
  'accounts.google.com',
  'www.google.com',
  'google.com',
  'consent.google.com',
];
export const WATCH_ALLOWED_HOST_SET: ReadonlySet<string> = new Set(WATCH_ALLOWED_HOSTS);
export const WATCH_ORIGIN_WHITELIST = WATCH_ALLOWED_HOSTS.map((host) => `https://${host}`);

// 取白名单内的 https 主机名（小写、去端口）；非 https、非法地址或不在白名单返回空串。
export function allowedWatchHost(url: string): string {
  const match = /^https:\/\/([^/?#]+)/i.exec(String(url || ''));
  if (!match) return '';
  const host = match[1].toLowerCase().replace(/:\d+$/, '');
  return WATCH_ALLOWED_HOST_SET.has(host) ? host : '';
}