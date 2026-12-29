import type { QualityPref } from './types';

export const WATCH_URL_BASE = 'https://m.youtube.com/watch';

export const WATCH_UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

export const WATCH_UA_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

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
] as const;

export const WATCH_CSS = `
html, body, ytd-app, ytd-page-manager, ytd-watch-flexy, ytm-app, ytm-app-root, #page-container, #content{background:#000!important;margin:0!important;padding:0!important;overflow:hidden!important;height:100%!important;width:100%!important;}
ytm-header,ytm-header-bar,ytm-app-header,ytm-mobile-topbar-renderer,ytm-nav-bar,ytm-menu,#header,#masthead-container,ytd-masthead,#masthead,#guide,#guide-button,ytd-guide-renderer,ytd-mini-guide-renderer,
#watch7-content,.watch-main-col,ytd-watch-metadata,#above-the-fold,#below,
ytm-single-column-watch-next-results-renderer,ytm-watch-metadata,ytm-comments,ytm-comments-entry-point-header-renderer,
ytm-item-section-renderer,ytd-comments,ytd-item-section-renderer,ytd-playlist-panel-renderer,#comments,#secondary,#related,#chat,#chat-container,#meta,#info,#owner,#actions,#description,
ytm-clarification-renderer,ytd-clarification-renderer,ytm-merch-shelf-renderer,ytd-merch-shelf-renderer,ytm-donation-shelf-renderer,ytd-donation-shelf-renderer,#ticker,ytm-miniplayer,
#player-control-container,#player-endscreen-container,#player-shorts-container,#player-thumbnail-overlay,#player-cinematics-container,
.app-promo,ytm-app-promo,#app-promo,.ytp-chrome-top,.ytp-gradient-top,.ytp-chrome-bottom,.ytp-gradient-bottom,.ytp-caption-window-container,
.ytp-pause-overlay,.ytp-ce-element,.ytp-ce-covering-overlay,.ytp-endscreen-content,.ytp-suggested-action,.ytp-cards-teaser,.ytp-spinner,
.ytp-ad-overlay-container,.ytp-paid-content-overlay,.ytp-share-button,
.ytp-watch-later-button,.ytp-title,.ytp-watermark,.ytp-large-play-button,.ytm-player-controls,.player-controls,
ytm-pivot-bar-renderer,ytm-pivot-bar,ytm-topbar,ytm-watch-next-item,ytm-compact-video-renderer,ytm-video-with-context-renderer,ytm-rich-section-renderer,ytm-reel-shelf-renderer,ytm-shelf-renderer,ytm-engagement-panel-section-list-renderer,ytm-bottom-sheet-container,#global-loader,[class*="pivot-bar"],[class*="topbar"],[id*="watch-next"],[class*="watch-next"]{display:none!important;}
#columns,#primary,#primary-inner,#player-base,#player-container,#player-container-id,#player-container-outer,#player-container-inner,#player,#player,ytd-player,
ytm-player,.html5-video-player{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;
max-width:none!important;max-height:none!important;min-height:0!important;padding:0!important;margin:0!important;z-index:2!important;}
.html5-video-container,video{width:100%!important;height:100%!important;left:0!important;top:0!important;}
video{object-fit:contain!important;background:#000!important;}
`;

export const LOAD_TIMEOUT_MS = 6000;
export const CAPTION_LOAD_TIMEOUT_MS = 5000;
export const SEEK_SETTLE_MS = 900;
export const SEEK_RECOVERY_WINDOW_MS = 15000;
export const SEEK_RECOVERY_MAX_ATTEMPTS = 2;
export const ENTER_FULLSCREEN_FALLBACK_MS = 900;
export const EXIT_FULLSCREEN_FALLBACK_MS = 700;
export const CONTROLS_HIDE_MS = 3000;
export const AUDIO_TRACKS_DELAY_MS = 320;
export const AUDIO_TRACKS_RETRY_MS = 800;
export const AUDIO_TRACKS_MAX_ATTEMPTS = 3;
export const SLEEP_TICK_MS = 500;
export const PRECISION_TICK_MS = 1000;
export const QUALITY_CHIP_HOLD_MS = 1200;
export const PROGRESS_PERSIST_INTERVAL_MS = 5000;
export const PROGRESS_PERSIST_MIN_DELTA_SEC = 0.5;
export const DURATION_CHANGE_TOLERANCE = 0.2;
export const RESUME_TAIL_GUARD_SEC = 3;
export const READY_RESEEK_DELAY_MS = 1500;

export const SEEK_WATCH_MS = 8000;
export const PAUSE_AT_INTERVAL_MS = 16;
export const REPORT_THROTTLE_MS = 850;
export const HEARTBEAT_MS = 900;
export const QUALITY_WATCH_MS = 2200;
export const QUALITY_WATCH_TICKS = 18;
export const QUALITY_WATCH_INTERVAL_MS = 120;
export const QUALITY_RETRY_MAX = 20;
export const QUALITY_RETRY_DELAY_MS = 150;
export const AUTO_QUALITY_THROTTLE_MS = 900;
export const CAPTION_TIMEOUT_MS = 25000;
export const CAPTION_MAX_TEXT_LENGTH = 6000000;
export const ERROR_THROTTLE_MS = 10000;
export const PROBLEM_FIRST_CHECK_MS = 6500;
export const PROBLEM_CONFIRM_DELAY_MS = 1800;
export const PROBLEM_CONFIRM_LIMIT = 2;
export const GESTURE_LONG_PRESS_MS = 520;
export const GESTURE_DOUBLE_WINDOW_MS = 300;
export const GESTURE_SEEK_STEP_SEC = 10;
export const GESTURE_MOVE_CANCEL_PX = 14;
export const WEBVIEW_CRASH_WINDOW_MS = 60000;
export const WEBVIEW_CRASH_MAX_AUTO_RELOADS = 1;
export const BRIDGE_ERROR_ESCALATE_COUNT = 3;
export const BRIDGE_ERROR_WINDOW_MS = 10000;

export const QUALITY_HEIGHTS: Record<QualityPref, number> = {
  auto: 0,
  highres: 4320,
  hd2880: 2880,
  hd2160: 2160,
  hd1440: 1440,
  hd1080: 1080,
  hd720: 720,
  large: 480,
  medium: 360,
  small: 240,
  tiny: 144,
};

export const AUTO_QUALITY_ORDER: QualityPref[] = [
  'tiny',
  'small',
  'medium',
  'large',
  'hd720',
  'hd1080',
  'hd1440',
  'hd2160',
  'hd2880',
  'highres',
];

export const QUALITY_OPTION_ORDER: QualityPref[] = [
  'highres',
  'hd2880',
  'hd2160',
  'hd1440',
  'hd1080',
  'hd720',
  'large',
  'medium',
];

export const QUALITY_PREF_KEY = 'playerQualityPref';

export const RATE_PRESETS = [0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5] as const;
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;
export const RATE_DOTS = [
  0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2,
] as const;
