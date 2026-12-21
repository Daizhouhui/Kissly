import { isQualityPref } from './playerQuality';

const WATCH_CSS = `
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
#columns,#primary,#primary-inner,#player-base,#player-container,#player-container-id,#player-container-outer,#player-container-inner,#player,ytd-player,
ytm-player,.html5-video-player{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;
max-width:none!important;max-height:none!important;min-height:0!important;padding:0!important;margin:0!important;z-index:2!important;}
.html5-video-container,video{width:100%!important;height:100%!important;left:0!important;top:0!important;}
video{object-fit:contain!important;background:#000!important;}
`;

export function playerBridgeScript(
  startAt = 0,
  initialQuality = 'auto',
  gesturesEnabled = true,
  startPaused = false,
  startPreset = false
) {
  return `
(function(){
  try {
    var requestedStart = ${JSON.stringify(Math.max(0, Number(startAt) || 0))};
    window.__kissGesturesEnabled = ${gesturesEnabled ? 'true' : 'false'};
    var initialQuality = ${JSON.stringify(
      isQualityPref(initialQuality) ? initialQuality : 'auto'
    )};
    var previous = window.__kissBridge;
    if (previous) {
      previous.alive = false;
      if (previous.timer) clearInterval(previous.timer);
      if (previous.cssTimer) clearInterval(previous.cssTimer);
      if (previous.startTimer) clearTimeout(previous.startTimer);
      if (previous.qualityRetryTimer) clearTimeout(previous.qualityRetryTimer);
      if (previous.qualityWatchTimer) clearInterval(previous.qualityWatchTimer);
      if (previous.seekWatchTimer) clearInterval(previous.seekWatchTimer);
    }
    // Re-injections into the same document (orientation changes / Fast Refresh)
    // must keep one shared bridge object. Event listeners from the previous
    // injection still call report() and would otherwise update a detached
    // object, producing contradictory buffering states.
    var bridge = previous || {};
    window.__kissBridge = bridge;
    bridge.mode = 'desktop-watch';
    bridge.alive = true;
    bridge.wantPlay = previous ? previous.wantPlay : ${startPaused ? 'false' : 'true'};
    bridge.userPaused = previous ? previous.userPaused : ${startPaused ? 'true' : 'false'};
    bridge.frameReady = previous ? !!previous.frameReady : false;
    bridge.buffering = previous ? !!previous.buffering : false;
    bridge.timer = null;
    bridge.cssTimer = null;
    bridge.startTimer = null;
    bridge.videoRef = previous ? previous.videoRef : null;
    bridge.captionCache = previous ? previous.captionCache : null;
    bridge.startAt = requestedStart;
    bridge.startApplied =
      !!${startPreset ? 'true' : 'false'} ||
      requestedStart <= 0 ||
      (previous &&
        previous.startAt === requestedStart &&
        !!previous.startApplied);
    bridge.pauseAtTimer = previous ? previous.pauseAtTimer : null;
    bridge.pauseAtTarget = previous ? previous.pauseAtTarget : -1;
    bridge.pauseAtSawBeforeEnd = previous
      ? !!previous.pauseAtSawBeforeEnd
      : false;
    bridge.problemCheckTimer = previous ? previous.problemCheckTimer || null : null;
    bridge.problemCheckCount = previous ? previous.problemCheckCount || 0 : 0;
    bridge.problemReported = previous ? !!previous.problemReported : false;
    bridge.problemCheckUrl = previous ? previous.problemCheckUrl || '' : '';
    var previousQualityPref =
      previous && previous.qualityPref ? previous.qualityPref : '';
    var keepQualityState =
      !!previous && previousQualityPref === initialQuality;
    // RN 每次重注入都会带上当前偏好，以最新配置为准；
    // 只有配置一致时才保留上一轮的执行标记，避免重复下发同一次原生选档。
    bridge.qualityPref = initialQuality;
    bridge.globalQualityPref = initialQuality;
    bridge.manualQualityPref = keepQualityState ? previous.manualQualityPref || '' : '';
    bridge.qualityVideoId = keepQualityState ? previous.qualityVideoId || '' : '';
    bridge.qualityTarget = keepQualityState ? previous.qualityTarget || '' : '';
    bridge.qualityAppliedKey = keepQualityState ? previous.qualityAppliedKey || '' : '';
    bridge.autoApplied = keepQualityState ? !!previous.autoApplied : false;
    bridge.autoQualityVideoId = keepQualityState ? previous.autoQualityVideoId || '' : '';
    bridge.autoQualityLevel = keepQualityState ? previous.autoQualityLevel || '' : '';
    bridge.autoQualityAt = keepQualityState ? previous.autoQualityAt || 0 : 0;
    bridge.autoQualityStarvingSince = keepQualityState ? previous.autoQualityStarvingSince || 0 : 0;
    bridge.autoQualityBlockedUntil = keepQualityState ? previous.autoQualityBlockedUntil || 0 : 0;
    bridge.autoRangeKey = keepQualityState ? previous.autoRangeKey || '' : '';
    bridge.lastAutoQualityAt = keepQualityState ? previous.lastAutoQualityAt || 0 : 0;
    bridge.availableQualities = previous && Array.isArray(previous.availableQualities) ? previous.availableQualities : [];
    bridge.qualityRetryTimer = null;
    bridge.qualityRetryCount = 0;
    bridge.qualityWatchTimer = null;
    bridge.qualityFastUntil = keepQualityState ? previous.qualityFastUntil || 0 : 0;
    bridge.seekWatchTimer = null;
    bridge.seekWatchTarget = -1;
    bridge.seekWatchAt = 0;
    bridge.lastReportAt = previous && previous.lastReportAt ? previous.lastReportAt : 0;
    function injectCss(){
      try {
        var old = document.getElementById('kiss-watch-css');
        if (!old) {
          var style = document.createElement('style');
          style.id = 'kiss-watch-css';
          style.textContent = ${JSON.stringify(WATCH_CSS)};
          (document.head || document.documentElement).appendChild(style);
        }
        // 手机版页面：播放器容器位于 ytm-app 之外时，整个 ytm-app（头部/推荐/评论）
        // 直接隐藏，避免横屏全屏或播完后透出页面其他元素。
        var app = document.querySelector('ytm-app');
        var currentPlayer = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
        if (app && (!currentPlayer || !app.contains(currentPlayer))) {
          if (app.style.getPropertyValue('display') !== 'none') {
            app.style.setProperty('display', 'none', 'important');
          }
        }
        disableAutonav();
      } catch(e) {}
    }
    injectCss();
    bridge.cssTimer = setInterval(injectCss, 3000);
    function send(payload){
      try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); } catch(e) {}
    }
    function getPlayer(){
      return document.getElementById('movie_player') || document.querySelector('.html5-video-player');
    }
    function getVideo(){
      // Scope to the real watch player and prefer YouTube's main video element.
      // The page can keep preview/ad/mini-player <video> elements around; using
      // the first document-level video makes pause/play target the wrong one.
      try {
        var p = getPlayer();
        if (p && p.querySelector) {
          var main = p.querySelector('video.html5-main-video');
          if (main) return main;
          var videos = p.querySelectorAll('video');
          var best = null;
          var bestArea = 0;
          for (var i = 0; i < videos.length; i++) {
            var candidate = videos[i];
            var rect = candidate.getBoundingClientRect
              ? candidate.getBoundingClientRect()
              : { width: 0, height: 0 };
            var area = Math.max(0, rect.width) * Math.max(0, rect.height);
            if (area > bestArea) {
              bestArea = area;
              best = candidate;
            }
          }
          if (best) return best;
        }
      } catch(e) {}
      return document.querySelector('#movie_player video') || document.querySelector('video');
    }
    function pageText(){
      try {
        return String((document.body && document.body.innerText) || '').toLowerCase();
      } catch(e) {
        return '';
      }
    }
    function hasUnavailableText(text){
      return text.indexOf('video unavailable') >= 0 ||
        text.indexOf('playback on other websites has been disabled') >= 0 ||
        text.indexOf('this video is unavailable') >= 0 ||
        text.indexOf('error 101') >= 0 ||
        text.indexOf('error 150') >= 0 ||
        text.indexOf('error 152') >= 0 ||
        text.indexOf('error 153') >= 0 ||
        text.indexOf('watch this video on youtube') >= 0 ||
        text.indexOf('此视频不能观看') >= 0 ||
        text.indexOf('在 youtube 上观看此视频') >= 0 ||
        text.indexOf('此视频不可用') >= 0 ||
        text.indexOf('视频不可用') >= 0 ||
        text.indexOf('无法播放此视频') >= 0 ||
        text.indexOf('该视频无法播放') >= 0 ||
        text.indexOf('视频无法播放') >= 0;
    }
    function reportVideoProblem(reason){
      if (bridge.problemReported || !bridge.alive) return;
      bridge.problemReported = true;
      if (bridge.problemCheckTimer) {
        clearTimeout(bridge.problemCheckTimer);
        bridge.problemCheckTimer = null;
      }
      var v = getVideo();
      var p = getPlayer();
      var state = -1;
      try { state = p && p.getPlayerState ? p.getPlayerState() : -1; } catch(e) {}
      var text = pageText();
      send({
        type: 'problem',
        reason: reason || 'unavailable',
        state: state,
        code: v && v.error ? v.error.code : 0,
        text: text.slice(0, 160)
      });
    }
    function confirmVideoProblem(){
      if (bridge.problemReported || !bridge.alive) return;
      if (hasUnavailableText(pageText())) {
        reportVideoProblem('unavailable-text');
        return;
      }
      var current = getVideo();
      // The page may swap the <video> element while loading (ads, previews or
      // a format retry). Only report once the same failure survives checks.
      if (current && !current.error) return;
      bridge.problemCheckCount += 1;
      if (bridge.problemCheckCount > 2) {
        reportVideoProblem(current ? 'video-error' : 'missing-video');
        return;
      }
      if (bridge.problemCheckTimer) clearTimeout(bridge.problemCheckTimer);
      bridge.problemCheckTimer = setTimeout(function(){
        bridge.problemCheckTimer = null;
        confirmVideoProblem();
      }, 1800);
    }
    function scheduleInitialProblemCheck(){
      var href = '';
      try { href = String(location.href); } catch(e) {}
      if (bridge.problemCheckUrl === href) return;
      bridge.problemCheckUrl = href;
      setTimeout(function(){
        if (bridge.problemReported || !bridge.alive) return;
        if (hasUnavailableText(pageText())) {
          reportVideoProblem('unavailable-text');
          return;
        }
        var current = getVideo();
        // A cued player (state 5) or a still-loading page is not an error.
        if (current && !current.error) return;
        bridge.problemCheckCount = 2;
        if (bridge.problemCheckTimer) clearTimeout(bridge.problemCheckTimer);
        bridge.problemCheckTimer = setTimeout(function(){
          bridge.problemCheckTimer = null;
          confirmVideoProblem();
        }, 1800);
      }, 6500);
    }
    function isAdShowing(){
      try {
        var p = getPlayer();
        if (p && p.classList && p.classList.contains('ad-showing')) return true;
        if (p && p.querySelector) {
          var skip = p.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button');
          if (skip) {
            var rect = skip.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) return true;
          }
        }
      } catch(e) {}
      return false;
    }
    var audioFixTimer = null;
    function unmuteOverlay(){
      try {
        var selectors = [
          '.ytp-unmute',
          '.ytp-unmute-button',
          'button[aria-label="取消静音"]',
          'button[aria-label="Unmute"]',
          'button[aria-label*="取消静音"]',
          'button[aria-label*="Unmute"]'
        ];
        for (var i = 0; i < selectors.length; i++) {
          var el = document.querySelector(selectors[i]);
          if (el && el.getClientRects().length) {
            el.click();
            return true;
          }
        }
      } catch(e) {}
      return false;
    }
    function ensureAudio(){
      var v = getVideo();
      var p = getPlayer();
      if (!v) return false;
      try { if (v.muted) v.muted = false; } catch(e) {}
      try { if (v.volume < 0.99) v.volume = 1; } catch(e) {}
      try { if (p && p.unMute) p.unMute(); } catch(e) {}
      try { if (p && p.setVolume) p.setVolume(100); } catch(e) {}
      return unmuteOverlay();
    }
    function availableAudioTracks(){
      var p = getPlayer();
      try {
        if (p && typeof p.getAvailableAudioTracks === 'function') {
          return p.getAvailableAudioTracks() || [];
        }
        if (p && typeof p.getAudioTracks === 'function') {
          return p.getAudioTracks() || [];
        }
        if (p && typeof p.getOptions === 'function') {
          return p.getOptions('audio', 'tracklist') || [];
        }
      } catch(e) {}
      return [];
    }
    function audioTrackInfo(track){
      var info = {};
      try {
        info = track && track.getLanguageInfo
          ? track.getLanguageInfo()
          : (track && track.Yb) || {};
      } catch(e) { info = {}; }
      var name = String((info && info.name) || (track && track.name) || '');
      var id = String(
        (info && info.id) ||
        (track && track.id) ||
        (track && track.Yb && track.Yb.id) ||
        ''
      );
      var isOriginal = false;
      try {
        if (track && track.K === true) isOriginal = true;
      } catch(e) {}
      if (/原始|原声|原聲|original/i.test(name)) isOriginal = true;
      var autoDubbed = false;
      try {
        autoDubbed = !!(track && track.isAutoDubbed && track.isAutoDubbed());
      } catch(e) {}
      return {
        id: id,
        name: name,
        isDefault: !!(info && info.isDefault),
        isOriginal: isOriginal,
        isAutoDubbed: autoDubbed
      };
    }
    function currentAudioTrackId(){
      var p = getPlayer();
      try {
        var current = p && p.getAudioTrack ? p.getAudioTrack() : null;
        return current ? audioTrackInfo(current).id : '';
      } catch(e) { return ''; }
    }
    function sendAudioTracks(){
      if (!bridge.alive) return false;
      var list = availableAudioTracks();
      var tracks = [];
      for (var i = 0; i < list.length; i += 1) {
        var info = audioTrackInfo(list[i]);
        if (info.id || info.name) tracks.push(info);
      }
      send({
        type: 'audio-tracks',
        available: tracks.length > 0,
        currentId: currentAudioTrackId(),
        tracks: tracks
      });
      return tracks.length > 0;
    }
    function setAudioTrackById(id){
      if (!bridge.alive) return false;
      var wanted = String(id || '');
      if (!wanted) return false;
      var list = availableAudioTracks();
      var target = null;
      for (var i = 0; i < list.length; i += 1) {
        var info = audioTrackInfo(list[i]);
        if (String(info.id) === wanted) {
          target = list[i];
          break;
        }
      }
      if (!target) {
        send({ type: 'audio-track-result', ok: false, id: wanted, reason: 'not-found' });
        return false;
      }
      if (currentAudioTrackId() === wanted) {
        send({ type: 'audio-track-result', ok: true, id: wanted, name: audioTrackInfo(target).name });
        return true;
      }
      var p = getPlayer();
      var changed = false;
      try {
        if (p && p.setAudioTrack) {
          p.setAudioTrack(target);
          changed = true;
        }
      } catch(e) {}
      if (!changed) {
        try {
          if (p && p.setOption) {
            p.setOption('audio', 'track', target);
            changed = true;
          }
        } catch(e) {}
      }
      if (!changed) {
        send({ type: 'audio-track-result', ok: false, id: wanted, reason: 'unsupported' });
        return false;
      }
      send({ type: 'audio-track-result', ok: true, id: wanted, name: audioTrackInfo(target).name });
      return true;
    }
    function scheduleAudio(delay){
      if (audioFixTimer) clearTimeout(audioFixTimer);
      audioFixTimer = setTimeout(function(){ ensureAudio(); }, delay || 250);
    }
    function isFrameReady(v){
      return !!(v && v.readyState >= 2 && v.videoWidth > 0);
    }
    function clearSeekWatch(){
      if (bridge.seekWatchTimer) {
        clearInterval(bridge.seekWatchTimer);
        bridge.seekWatchTimer = null;
      }
      bridge.seekWatchTarget = -1;
      bridge.seekWatchAt = 0;
    }
    function armSeekWatch(target){
      clearSeekWatch();
      bridge.seekWatchTarget = Math.max(0, Number(target) || 0);
      bridge.seekWatchAt = Date.now();
      bridge.seekWatchTimer = setInterval(function(){
        if (!bridge.alive) { clearSeekWatch(); return; }
        var wanted = bridge.seekWatchTarget;
        if (!isFinite(wanted) || wanted < 0) { clearSeekWatch(); return; }
        var v = getVideo();
        var p = getPlayer();
        if (!v || !p) return;
        if (typeof isAdShowing === 'function' && isAdShowing()) {
          clearSeekWatch();
          return;
        }
        var cur = Number(v.currentTime) || 0;
        var ready = !v.seeking && v.readyState >= 3;
        if (ready && Math.abs(cur - wanted) <= 12) {
          clearSeekWatch();
          report(true);
          return;
        }
        // 观看页原生 seekTo 通常 1 秒内出帧；给慢网/高码率分段留足 8 秒，
        // 只有确实卡死才交给 RN 用带 t 起点的观看页重建流会话。
        if (Date.now() - bridge.seekWatchAt < 8000) return;
        // 不在卡死的 SABR 会话里反复 loadVideoById（会让播放器直接卸载）。
        var paused = !!(bridge.userPaused || !bridge.wantPlay);
        clearSeekWatch();
        bridge.buffering = true;
        report(true);
        send({ type: 'seek-stalled', current: wanted, paused: paused });
      }, 350);
    }
    function seekPlayerTo(seconds){
      var target = Math.max(0, Number(seconds) || 0);
      var p = getPlayer();
      // 桌面版 YouTube 使用 SABR 分段：必须走原生 seekTo，直接改 video.currentTime
      // 只会改变元素时间，播放器不会请求新分段，画面会一直卡在缓冲转圈。
      if (p && typeof p.seekTo === 'function') {
        try {
          p.seekTo(target, true);
          armSeekWatch(target);
          return target;
        } catch(e) {}
      }
      var v = getVideo();
      try { if (v) v.currentTime = target; } catch(e) {}
      armSeekWatch(target);
      return target;
    }
    function applyStart(v){
      if (bridge.startApplied) return;
      if (!v || v.readyState < 1) return;
      var duration = Number(v.duration) || 0;
      var target = Math.max(0, Number(bridge.startAt) || 0);
      if (duration > 0) target = Math.min(target, Math.max(0, duration - 1));
      try {
        if (Math.abs((Number(v.currentTime) || 0) - target) > 0.5) {
          var startPlayer = getPlayer();
          if (startPlayer && typeof startPlayer.seekTo === 'function') {
            startPlayer.seekTo(target, true);
            armSeekWatch(target);
          } else {
            v.currentTime = target;
          }
        }
        bridge.startApplied = true;
        report(true);
      } catch(e) {}
    }
    function bufferedRange(v){
      var current = Number(v && v.currentTime) || 0;
      try {
        var ranges = v.buffered;
        if (!ranges || !ranges.length) return { start: current, end: current };
        var start = current;
        var end = current;
        for (var i = 0; i < ranges.length; i += 1) {
          var rangeStart = Number(ranges.start(i));
          var rangeEnd = Number(ranges.end(i));
          if (!isFinite(rangeStart) || !isFinite(rangeEnd)) continue;
          if (rangeStart <= current + 0.5 && rangeEnd >= current - 0.5) {
            if (rangeEnd > end) end = rangeEnd;
            if (rangeStart < start || start === current) start = rangeStart;
          }
        }
        return { start: start, end: end };
      } catch(e) {
        return { start: current, end: current };
      }
    }
    function clearPauseAt(){
      if (bridge.pauseAtTimer) {
        clearInterval(bridge.pauseAtTimer);
        bridge.pauseAtTimer = null;
      }
      bridge.pauseAtTarget = -1;
      bridge.pauseAtSawBeforeEnd = false;
    }
    function announceReady(v){
      if (!isFrameReady(v) || bridge.frameReady) return;
      bridge.frameReady = true;
      send({ type: 'ready' });
    }
    function maybeStart(v){
      // Never let YouTube autoplay before the first video frame is available.
      // Audio and subtitles must not run ahead of the visible picture.
      if (!bridge.alive || !v || bridge.userPaused || !bridge.wantPlay) return;
      announceReady(v);
      if (!isFrameReady(v)) {
        // If a slow network never reaches loadeddata, avoid a permanently
        // stuck play button. This is a fallback only; normal playback waits
        // for the first frame.
        if (!bridge.startTimer) {
          bridge.startTimer = setTimeout(function(){
            bridge.startTimer = null;
            var current = getVideo();
            if (
              current &&
              !bridge.userPaused &&
              bridge.wantPlay &&
              (current.paused || current.ended)
            ) {
              try {
                var fallback = current.play();
                if (fallback && fallback.catch) fallback.catch(function(){});
              } catch(e) {}
            }
          }, 4500);
        }
        return;
      }
      if (bridge.startTimer) {
        clearTimeout(bridge.startTimer);
        bridge.startTimer = null;
      }
      applyStart(v);
      if (v.paused || v.ended) {
        try {
          var result = v.play();
          if (result && result.catch) result.catch(function(){});
        } catch(e) {}
      }
      scheduleAudio(250);
    }
    function installPauseGuard(v){
      if (!v || v.__kissPauseGuarded) return;
      v.__kissPauseGuarded = true;
      var rawPause = v.pause.bind(v);
      v.pause = function(){
        var active = window.__kissBridge;
        var wantsPlay =
          active && active.alive && active.wantPlay && !active.userPaused;
        var visible = true;
        try { visible = document.visibilityState !== 'hidden'; } catch(e) {}
        if (wantsPlay && visible && !v.ended) {
          // YouTube pauses itself on some internal buffering/visibility
          // transitions (notably right after leaving fullscreen). This also
          // happens to ad playback. This app owns playback intent, so ignore
          // those pauses while the user still wants to play. A real pause sets
          // userPaused first.
          return;
        }
        return rawPause.apply(v, arguments);
      };
    }
    function report(force){
      var v = getVideo();
      var p = getPlayer();
      if (!v) return;
      var nowReport = Date.now();
      // O-1: timeupdate 约 4Hz，非强制调用最多约 1Hz 发送一次；
      // seeking/seeked/play/pause/ended 等关键事件传 force=true 立即上报。
      if (!force && bridge.lastReportAt && nowReport - bridge.lastReportAt < 850) return;
      bridge.lastReportAt = nowReport;
      installPauseGuard(v);
      var quality = '';
      try { quality = p && p.getPlaybackQuality ? p.getPlaybackQuality() : ''; } catch(e) {}
      var buffer = bufferedRange(v);
      send({
        type: 'time',
        current: Number(v.currentTime) || 0,
        duration: Number(v.duration) || 0,
        bufferedStart: buffer.start,
        bufferedEnd: buffer.end,
        playing: !v.paused && !v.ended,
        ended: !!v.ended,
        ready: isFrameReady(v),
        buffering: !!(!v.paused && !v.ended && (bridge.buffering || v.seeking || v.readyState < 3)),
        rate: v.playbackRate,
        quality: quality,
        qualityPref: bridge.qualityPref || 'auto',
        qualitySwitching: Date.now() < (bridge.qualityFastUntil || 0),
        ad: isAdShowing()
      });
      try {
        var effectivePref = bridge.manualQualityPref || bridge.globalQualityPref || 'auto';
        if (bridge.alive && effectivePref === 'auto') {
          var nowAuto = Date.now();
          if (!bridge.lastAutoQualityAt || nowAuto - bridge.lastAutoQualityAt >= 900) {
            bridge.lastAutoQualityAt = nowAuto;
            enforceAutoQuality();
          }
        }
      } catch (e) {}
    }
    var bindTries = 0;
    function installGestures(v){
      if (!v || window.__kissGesturesInstalled) return;
      window.__kissGesturesInstalled = true;
      var longTimer = null;
      var prevRate = null;
      var lastTapAt = 0;
      var lastTapSide = '';
      function clearLong(){
        if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      }
      function endLong(){
        clearLong();
        if (prevRate != null && bridge.alive) {
          var cur = getVideo();
          try { if (cur) cur.playbackRate = prevRate; } catch(e) {}
          prevRate = null;
        }
      }
      function ignoreTarget(target){
        try {
          return !!(target && target.closest && target.closest('button,a,input,[role="button"],[role="slider"],.ytp-chrome-bottom'));
        } catch(e) { return false; }
      }
      document.addEventListener('touchstart', function(e){
        if (window.__kissGesturesEnabled === false) return;
        if (!e.touches || e.touches.length !== 1 || ignoreTarget(e.target)) return;
        var t = e.touches[0];
        var startX = t.clientX, startY = t.clientY;
        clearLong();
        longTimer = setTimeout(function(){
          longTimer = null;
          var cur = getVideo();
          if (!cur || cur.paused || cur.ended || isAdShowing()) return;
          prevRate = cur.playbackRate || 1;
          try { cur.playbackRate = 2; } catch(err) {}
        }, 520);
        function onMove(move){
          if (!move.touches || !move.touches.length) return;
          var m = move.touches[0];
          if (Math.abs(m.clientX - startX) > 14 || Math.abs(m.clientY - startY) > 14) {
            clearLong();
          }
        }
        function onEnd(){
          document.removeEventListener('touchmove', onMove, true);
          document.removeEventListener('touchend', onEnd, true);
          document.removeEventListener('touchcancel', onEnd, true);
          var wasLong = prevRate != null;
          endLong();
          if (wasLong) return;
          var cur = getVideo();
          if (!cur || isAdShowing()) return;
          var now = Date.now();
          var side = startX < window.innerWidth / 3 ? 'left' : startX > window.innerWidth * 2 / 3 ? 'right' : 'center';
          if (side !== 'center' && now - lastTapAt < 300 && side === lastTapSide) {
            try {
              var next = cur.currentTime + (side === 'right' ? 10 : -10);
              var target = Math.max(0, Math.min(cur.duration || next, next));
              seekPlayerTo(target);
              if (typeof send === 'function') send({ type: 'gesture-seek', side: side, current: target });
            } catch(err2) {}
            lastTapAt = 0;
            lastTapSide = '';
          } else {
            lastTapAt = now;
            lastTapSide = side;
          }
        }
        document.addEventListener('touchmove', onMove, true);
        document.addEventListener('touchend', onEnd, true);
        document.addEventListener('touchcancel', onEnd, true);
      }, { passive: true });
    }
    function deepQueryAutonavButton(){
      try {
        function find(root, depth){
          if (!root || depth > 6) return null;
          var direct = null;
          try { direct = root.querySelector('.ytwAutonavToggleButtonHost'); } catch(e) {}
          if (direct) return direct;
          var all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (el.shadowRoot) {
              var hit = find(el.shadowRoot, depth + 1);
              if (hit) return hit;
            }
          }
        }
        return find(document, 0);
      } catch(e) { return null; }
    }
    function disableAutonav(){
      // 关闭手机版观看页的「自动播放下一条」。移动页实际的自动切换逻辑只看
      // 控件里的开关（普通 setAutonavState 不会同步它的内部状态），所以找到
      // 播放器控件（含 shadow DOM）里的开关，在开启状态时点一下关掉。
      try {
        var now = Date.now();
        if (!bridge.autonavClickedAt || now - bridge.autonavClickedAt > 1500) {
          var btn = deepQueryAutonavButton();
          if (btn && btn.getAttribute('aria-pressed') === 'true') {
            bridge.autonavClickedAt = now;
            btn.click();
          }
        }
      } catch(e) {}
      try {
        var p = getPlayer();
        if (p && typeof p.setAutonavState === 'function') p.setAutonavState(2);
      } catch(e) {}
    }
    function bind(){
      if (!bridge.alive) return;
      var v = getVideo();
      if (!v) {
        bindTries++;
        if (bindTries < 14) setTimeout(bind, 700);
        return;
      }
      disableAutonav();
      installPauseGuard(v);
      installGestures(v);
      if (bridge.videoRef !== v) {
        bridge.videoRef = v;
        bridge.frameReady = false;
        if (bridge.startTimer) {
          clearTimeout(bridge.startTimer);
          bridge.startTimer = null;
        }
      }
      applyStart(v);
      enforceQualityIfNeeded();
      sendAvailableQualities();
      if (!v.__kissBound) {
        v.__kissBound = true;
        ['timeupdate','play','playing','pause','ended','durationchange','loadedmetadata','canplay','seeking','seeked','ratechange','resize'].forEach(function(name){
          v.addEventListener(name, function(){
            if (name === 'seeking') bridge.buffering = true;
            if (name === 'playing' || name === 'pause' || name === 'ended' || name === 'seeked') {
              bridge.buffering = false;
            }
            if (name === 'loadedmetadata' || name === 'canplay' || name === 'playing') {
              enforceQualityIfNeeded();
              sendAvailableQualities();
            }
            report(name !== 'timeupdate');
          });
        });
        v.addEventListener('waiting', function(){
          bridge.buffering = true;
          report(true);
        });
        v.addEventListener('stalled', function(){
          bridge.buffering = true;
          report(true);
        });
        v.addEventListener('canplay', function(){
          bridge.buffering = false;
          report(true);
        });
        v.addEventListener('playing', function(){
          bridge.buffering = false;
          scheduleAudio(180);
          setTimeout(ensureAudio, 900);
        });
        v.addEventListener('loadedmetadata', function(){
          scheduleAudio(180);
        });
        var audioStrikes = 0;
        v.addEventListener('volumechange', function(){
          if (v.muted && audioStrikes < 6) {
            audioStrikes++;
            scheduleAudio(120);
          } else if (!v.muted) {
            audioStrikes = 0;
          }
        });
        v.addEventListener('error', function(){
          bridge.problemCheckCount = 0;
          confirmVideoProblem();
        });
        try { v.playsInline = true; } catch(e) {}
        try { v.preload = 'auto'; } catch(e) {}
        report(true);
      }
      bridge.userPaused = bridge.userPaused || !!v.__kissUserPaused;
      if (v.__kissReadyBridge !== bridge) {
        v.__kissReadyBridge = bridge;
        var markReady = function(){
          if (v.__kissReadyBridge !== bridge) return;
          announceReady(v);
          maybeStart(v);
        };
        v.addEventListener('loadeddata', markReady);
        v.addEventListener('canplay', markReady);
      }
      if (isFrameReady(v)) {
        announceReady(v);
        maybeStart(v);
      }
      if (!bridge.timer) {
        // 周期心跳同样走节流（约 1Hz），与 timeupdate 共用 lastReportAt。
        bridge.timer = setInterval(function(){ report(false); }, 900);
      }
    }
    function isCaptionUrl(url){
      var value = String(url || '');
      return value.indexOf('/api/timedtext') >= 0 ||
        value.indexOf('/youtubei/v1/get_transcript') >= 0;
    }

    function findDeepKey(value, key, depth){
      if (!value || typeof value !== 'object' || depth > 8) return null;
      if (value[key]) return value[key];
      for (var name in value) {
        if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
        var found = findDeepKey(value[name], key, depth + 1);
        if (found) return found;
      }
      return null;
    }

    function captionSegmentText(segment){
      if (!segment) return '';
      var snippet = segment.snippet;
      if (snippet) {
        if (typeof snippet.simpleText === 'string') return snippet.simpleText;
        if (snippet.runs && snippet.runs.length) {
          var parts = [];
          for (var i = 0; i < snippet.runs.length; i += 1) {
            parts.push(snippet.runs[i] && snippet.runs[i].text ? snippet.runs[i].text : '');
          }
          return parts.join('');
        }
      }
      return typeof segment.text === 'string' ? segment.text : '';
    }

    function transcriptCuesFromResponse(payload){
      var segments = null;
      try { segments = findDeepKey(payload, 'initialSegments', 0); } catch(e) {}
      if (!segments || !segments.length) {
        try {
          var panel = payload && payload.actions && payload.actions[0] &&
            payload.actions[0].updateEngagementPanelAction;
          var transcript = panel && panel.content && panel.content.transcriptRenderer;
          var search = transcript && transcript.content &&
            transcript.content.transcriptSearchPanelRenderer;
          segments = search && search.body &&
            search.body.transcriptSegmentListRenderer &&
            search.body.transcriptSegmentListRenderer.initialSegments;
        } catch(e) {}
      }
      if (!segments || !segments.length) return [];
      var cues = [];
      for (var i = 0; i < segments.length; i += 1) {
        var segment = segments[i] || {};
        var startMs = Number(
          segment.startMs != null ? segment.startMs : segment.start_time
        );
        var endMs = Number(
          segment.endMs != null ? segment.endMs : segment.end_time
        );
        if (!isFinite(endMs) || endMs <= startMs) {
          var durationMs = Number(
            segment.durationMs != null ? segment.durationMs : segment.duration
          );
          endMs = startMs + (isFinite(durationMs) && durationMs > 0 ? durationMs : 0);
        }
        var text = captionSegmentText(segment).replace(/\s+/g, ' ').trim();
        if (isFinite(startMs) && isFinite(endMs) && endMs > startMs && text) {
          cues.push({ start: startMs / 1000, end: endMs / 1000, text: text });
        }
      }
      return cues;
    }

    function normalizeCaptionPayload(url, text, status){
      if (!text) return null;
      var content = String(text);
      if (!content.trim() || !looksLikeCaptionText(content)) return null;
      var payload = {
        type: 'caption-payload',
        source: 'webview-player',
        url: String(url || ''),
        status: Number(status) || 0,
        text: content.slice(0, 6000000)
      };
      if (String(url || '').indexOf('/get_transcript') >= 0) {
        try {
          var cues = transcriptCuesFromResponse(JSON.parse(content));
          if (cues.length) {
            payload.cues = cues;
            delete payload.text;
            return payload;
          }
        } catch(e) {}
        return null;
      }
      return payload;
    }

    function videoIdFromUrl(value){
      try {
        var match = String(value || '').match(/[?&]v=([^&]+)/);
        if (!match) return '';
        try { return decodeURIComponent(match[1]); } catch(e) { return match[1]; }
      } catch(e) {
        return '';
      }
    }
    function pageVideoId(){
      try {
        return videoIdFromUrl(location.href);
      } catch(e) {
        return '';
      }
    }
    bridge.captionDeliver = function(payload){
      if (!payload) return;
      var videoId = bridge.captionVideoId || pageVideoId() || videoIdFromUrl(payload.url);
      if (payload.url && videoId && String(payload.url).indexOf(videoId) < 0) {
        return;
      }
      if (videoId) payload.videoId = videoId;
      if (typeof bridge.captionFinish === 'function') {
        bridge.captionFinish(payload);
        return;
      }
      // The player often fetches its own caption track before React asks for
      // it (or while the request is still being prepared). Keep the latest
      // payload so a cold start does not lose it and time out.
      bridge.captionCache = payload;
    };

    function installCaptionInterceptors(){
      if (window.__kissCaptionHook) {
        window.__kissCaptionHook.deliver = bridge.captionDeliver;
        return;
      }
      var hook = window.__kissCaptionHook = {
        deliver: bridge.captionDeliver,
        seen: {}
      };
      function remember(url, text, status){
        var payload = normalizeCaptionPayload(url, text, status);
        if (!payload) return;
        var key = String(url) + '|' + (payload.text ? payload.text.length : (payload.cues ? payload.cues.length : 0));
        if (hook.seen[key]) return;
        hook.seen[key] = true;
        hook.deliver(payload);
      }
      var rawFetch = window.fetch;
      if (typeof rawFetch === 'function') {
        window.fetch = function(input, init){
          var url = typeof input === 'string'
            ? input
            : (input && input.url ? input.url : String(input || ''));
          var result = rawFetch.apply(this, arguments);
          if (isCaptionUrl(url)) {
            try {
              result.then(function(response){
                try {
                  response.clone().text().then(function(text){
                    remember(url, text, response.status);
                  }).catch(function(){});
                } catch(e) {}
              }).catch(function(){});
            } catch(e) {}
          }
          return result;
        };
      }
      var rawOpen = XMLHttpRequest.prototype.open;
      var rawSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function(method, url){
        this.__kissCaptionUrl = String(url || '');
        return rawOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function(){
        var xhr = this;
        var url = xhr.__kissCaptionUrl || '';
        if (isCaptionUrl(url)) {
          xhr.addEventListener('load', function(){
            try {
              var text = xhr.responseType === 'json'
                ? JSON.stringify(xhr.response)
                : xhr.responseText;
              remember(url, text, xhr.status);
            } catch(e) {}
          });
        }
        return rawSend.apply(this, arguments);
      };
    }

    function captionUrlWithFormat(baseUrl, format, android){
      var url = String(baseUrl || '').replace(/&amp;/g, '&');
      if (!url) return '';
      if (/[?&]fmt=/.test(url)) {
        url = url.replace(/([?&])fmt=[^&]*/, '$1fmt=' + format);
      } else {
        url += (url.indexOf('?') >= 0 ? '&' : '?') + 'fmt=' + format;
      }
      if (android) {
        if (/[?&]c=/.test(url)) {
          url = url.replace(/([?&])c=[^&]*/, '$1c=ANDROID');
        } else {
          url += '&c=ANDROID';
        }
      }
      return url;
    }

    function looksLikeCaptionText(text){
      var value = String(text || '').trim();
      if (!value) return false;
      return value.indexOf('WEBVTT') === 0 ||
        value.indexOf('"events"') >= 0 ||
        value.indexOf('"initialSegments"') >= 0 ||
        value.indexOf('<transcript') >= 0 ||
        value.indexOf('<tt') >= 0 ||
        value.indexOf('<?xml') === 0;
    }

    function captionTrackUrls(track){
      var base = track && track.baseUrl ? String(track.baseUrl) : '';
      if (!base) return [];
      var formats = ['json3', 'vtt', 'srv3'];
      var urls = [base];
      for (var i = 0; i < formats.length; i += 1) {
        urls.push(captionUrlWithFormat(base, formats[i], true));
        urls.push(captionUrlWithFormat(base, formats[i], false));
      }
      return urls;
    }

    async function fetchCaptionTextFromTracks(tracks){
      var list = Array.isArray(tracks) ? tracks : [];
      for (var i = 0; i < list.length; i += 1) {
        var urls = captionTrackUrls(list[i]);
        for (var j = 0; j < urls.length; j += 1) {
          try {
            var response = await fetch(urls[j], {
              credentials: 'include',
              headers: { Accept: '*/*' }
            });
            var text = await response.text();
            if (response.status === 200 && text && text.trim() && looksLikeCaptionText(text)) {
              return { text: text, url: urls[j], status: response.status };
            }
          } catch(e) {}
        }
      }
      return null;
    }

    function recentTimedtextUrls(videoId, lang){
      var preferred = [];
      var others = [];
      try {
        var entries = performance.getEntriesByType('resource') || [];
        var baseLang = String(lang || '').split('-')[0];
        for (var i = 0; i < entries.length; i += 1) {
          var name = entries[i] && entries[i].name ? entries[i].name : '';
          if (name.indexOf('/api/timedtext') < 0) continue;
          if (videoId && name.indexOf(String(videoId)) < 0) continue;
          if (baseLang && name.indexOf('lang=' + baseLang) >= 0) preferred.push(name);
          else others.push(name);
        }
      } catch(e) {}
      return preferred.concat(others).slice(-6).reverse();
    }

    function getClientVersion(){
      try {
        if (window.ytcfg && window.ytcfg.get) {
          return window.ytcfg.get('INNERTUBE_CLIENT_VERSION') || '';
        }
      } catch(e) {}
      return '';
    }

    function getVisitorData(){
      try {
        if (window.ytcfg && window.ytcfg.get) {
          var value = window.ytcfg.get('VISITOR_DATA');
          if (value) return value;
        }
      } catch(e) {}
      try {
        var match = String(document.documentElement.innerHTML || '')
          .match(/"VISITOR_DATA":"([^"]+)"/);
        return match ? decodeURIComponent(match[1]) : '';
      } catch(e) {}
      return '';
    }

    function getInnertubeContext(){
      var context = null;
      try {
        if (window.ytcfg && window.ytcfg.get) {
          context = window.ytcfg.get('INNERTUBE_CONTEXT');
        }
      } catch(e) {}
      if (!context || typeof context !== 'object') {
        context = {
          client: {
            clientName: 'WEB',
            clientVersion: getClientVersion() || '2.20260101.00.00',
            hl: 'en',
            gl: 'US'
          }
        };
      }
      if (context.client && !context.client.visitorData) {
        context.client.visitorData = getVisitorData();
      }
      return context;
    }

    function findTranscriptParams(){
      try {
        var endpoint = findDeepKey(window.ytInitialData, 'getTranscriptEndpoint', 0);
        if (endpoint && endpoint.params) return endpoint.params;
      } catch(e) {}
      try {
        var playerEndpoint = findDeepKey(window.ytInitialPlayerResponse, 'getTranscriptEndpoint', 0);
        if (playerEndpoint && playerEndpoint.params) return playerEndpoint.params;
      } catch(e) {}
      try {
        var match = String(document.documentElement.innerHTML || '')
          .match(/"getTranscriptEndpoint":\{"params":"([^"]+)"/);
        return match ? match[1] : '';
      } catch(e) {}
      return '';
    }

    async function fetchTranscriptFromPage(videoId, lang){
      var params = findTranscriptParams();
      if (!params) return [];
      try { params = decodeURIComponent(params); } catch(e) {}
      var key = '';
      try {
        if (window.ytcfg && window.ytcfg.get) {
          key = window.ytcfg.get('INNERTUBE_API_KEY') || '';
        }
      } catch(e) {}
      var url = '/youtubei/v1/get_transcript?prettyPrint=false' +
        (key ? '&key=' + encodeURIComponent(key) : '');
      var clientVersion = getClientVersion() || '2.20260101.00.00';
      var clientName = '1';
      try {
        if (window.ytcfg && window.ytcfg.get) {
          clientName = String(window.ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME') || '1');
        }
      } catch(e) {}
      var response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Youtube-Client-Name': clientName,
          'X-Youtube-Client-Version': clientVersion,
          'X-Goog-Visitor-Id': getVisitorData()
        },
        body: JSON.stringify({
          context: getInnertubeContext(),
          params: params
        })
      });
      if (!response.ok) return [];
      var json = await response.json();
      return transcriptCuesFromResponse(json);
    }

    function captionTrackMatches(track, lang){
      var code = String(track && track.languageCode ? track.languageCode : '');
      var target = String(lang || '');
      if (!target || !code) return true;
      return code === target ||
        code.indexOf(target + '-') === 0 ||
        target.indexOf(code + '-') === 0;
    }

    function setCaptionTrack(player, track, attempts){
      try {
        if (player && player.setOption) {
          player.setOption('captions', 'track', track);
        }
      } catch(e) {
        if (attempts > 0) {
          setTimeout(function(){
            setCaptionTrack(player, track, attempts - 1);
          }, 250);
        }
      }
    }

    function activateCaptions(lang){
      var player = getPlayer();
      var activated = false;
      var selected = null;
      if (player) {
        try {
          if (player.loadModule) player.loadModule('captions');
        } catch(e) {}
        var list = null;
        try {
          list = player.getOption('captions', 'tracklist', { includeAsr: true });
        } catch(e) {}
        if (list && list.tracks && list.tracks.length) list = list.tracks;
        if (!list || !list.length) {
          try { list = player.getOption('captions', 'tracklist'); } catch(e) {}
        }
        if (list && list.tracks && list.tracks.length) list = list.tracks;
        if (list && list.length) {
          for (var i = 0; i < list.length; i += 1) {
            if (captionTrackMatches(list[i], lang)) {
              selected = list[i];
              break;
            }
          }
          if (!selected) selected = list[0];
          try { player.setOption('captions', 'track', {}); } catch(e) {}
          setTimeout(function(){
            setCaptionTrack(player, selected, 3);
          }, 300);
          activated = true;
        }
        try {
          var current = player.getOption('captions', 'track');
          if (current && current.languageCode) activated = true;
        } catch(e) {}
      }
      if (activated) return true;
      var selectors = [
        '.ytmClosedCaptioningButtonButton',
        'ytm-closed-captioning-button',
        '.ytmClosedCaptioningButtonHost',
        'yt-closed-captions-toggle-button',
        '.ytp-caption-button',
        '.ytp-subtitles-button',
        'button[aria-label*="字幕"]',
        'button[aria-label*="Captions"]',
        'button[aria-label*="Subtitles"]',
        'button[aria-label*="captions"]',
        'button[aria-label*="subtitles"]'
      ];
      for (var k = 0; k < selectors.length; k += 1) {
        try {
          var button = document.querySelector(selectors[k]);
          if (button) {
            button.click();
            return true;
          }
        } catch(e) {}
      }
      return false;
    }

    installCaptionInterceptors();

    // 画质控制（桌面版 www.youtube.com）：
    // Kissly 不实现 ABR 控制器，也不做定时纠正或重试；只把用户选择翻译成
    // YouTube 原生播放器的一次选档命令，之后完全由原生播放器决定如何加载和升降档。
    // 1. 自动：调用一次 range('auto','auto')，等价于在 YouTube 原生菜单点 Auto；
    // 2. 全局固定档/播放页手选：解析目标档（不可用时自动回退最接近的可用档），
    //    调用一次 range(target,target) + setPlaybackQuality(target)；
    // 3. 每个视频每个偏好只执行一次；手动选择不受“已是高清就保持”限制。
    var QUALITY_HEIGHTS = {
      highres: 4320,
      hd2880: 2880,
      hd2160: 2160,
      hd1440: 1440,
      hd1080: 1080,
      hd720: 720,
      large: 480,
      medium: 360,
      small: 240,
      tiny: 144
    };
    function pickHighestQuality(available) {
      var best = '';
      var bestHeight = 0;
      for (var i = 0; i < available.length; i += 1) {
        var level = available[i];
        var height = QUALITY_HEIGHTS[level];
        if (!height) continue;
        if (height > bestHeight) {
          bestHeight = height;
          best = level;
        }
      }
      return best;
    }
    // 首选档可用就用首选档；不可用时固定自带回退：优先低于首选档的最高可用档，
    // 没有更低档才选高于首选档的最低可用档。
    function pickQualityTarget(pref, available) {
      var target = QUALITY_HEIGHTS[pref];
      if (!target || !available || !available.length) return '';
      // 「最高清晰度」= 当前视频可用的最高档位。YouTube 对 4K 视频上报的是
      // hd2160，不会出现 highres，因此不能要求 highres 必须精确命中。
      if (pref === 'highres') return pickHighestQuality(available);
      if (available.indexOf(pref) >= 0) return pref;
      var below = [];
      var above = [];
      for (var i = 0; i < available.length; i++) {
        var level = available[i];
        var h = QUALITY_HEIGHTS[level];
        if (!h || h === target) continue;
        if (h < target) below.push({ level: level, height: h });
        else above.push({ level: level, height: h });
      }
      below.sort(function(a, b) { return b.height - a.height; });
      above.sort(function(a, b) { return a.height - b.height; });
      if (below.length) return below[0].level;
      if (above.length) return above[0].level;
      return '';
    }
    function sameQualityList(a, b) {
      if (!a || !b || a.length !== b.length) return false;
      for (var qi = 0; qi < a.length; qi += 1) {
        if (a[qi] !== b[qi]) return false;
      }
      return true;
    }
    // 可用档位只在首次绑定、播放器就绪事件、选档和手动打开弹层时上报；
    // 不再跟着 report 心跳每秒查询。
    function sendAvailableQualities(force, levels) {
      try {
        var list = levels;
        if (!list) {
          var pp = getPlayer();
          if (!pp || !pp.getAvailableQualityLevels) return;
          list = pp.getAvailableQualityLevels();
        }
        if (!list || !list.length) return;
        if (!force && sameQualityList(bridge.availableQualities, list)) return;
        bridge.availableQualities = list.slice ? list.slice() : list;
        send({ type: 'qualities', available: bridge.availableQualities });
      } catch (e) {}
    }
    function clearQualityRetry() {
      if (bridge.qualityRetryTimer) {
        clearTimeout(bridge.qualityRetryTimer);
        bridge.qualityRetryTimer = null;
      }
    }
    // 仅在「一次原生选档」尚未执行成功时做有限等待（播放器尚未返回可用档位），
    // 执行完成后立即停止，不参与之后任何 ABR 行为。
    function scheduleQualityRetry() {
      if (!bridge.alive || bridge.qualityRetryTimer) return;
      if ((bridge.qualityRetryCount || 0) >= 20) return;
      bridge.qualityRetryCount = (bridge.qualityRetryCount || 0) + 1;
      bridge.qualityRetryTimer = setTimeout(function(){
        bridge.qualityRetryTimer = null;
        enforceQualityIfNeeded();
      }, 150);
    }
    function clearQualityWatch() {
      if (bridge.qualityWatchTimer) {
        clearInterval(bridge.qualityWatchTimer);
        bridge.qualityWatchTimer = null;
      }
      bridge.qualityFastUntil = 0;
    }
    // 只在用户/设置发起选档后短暂观察实际画质，变化时立即强制上报，
    // 用来同步左上角角标；不做任何画质控制，约 2 秒内必停。
    function startQualityWatch(target) {
      clearQualityWatch();
      if (!target || target === 'auto') return;
      var p = getPlayer();
      if (!p) return;
      var startActual = '';
      try {
        startActual = p.getPlaybackQuality ? p.getPlaybackQuality() : '';
      } catch (e) {}
      if (startActual && startActual === target) return;
      var startedAt = Date.now();
      var ticks = 0;
      bridge.qualityFastUntil = startedAt + 3000;
      bridge.qualityWatchTimer = setInterval(function(){
        if (!bridge.alive) {
          clearQualityWatch();
          return;
        }
        var pp = getPlayer();
        if (!pp) return;
        var actual = '';
        try {
          actual = pp.getPlaybackQuality ? pp.getPlaybackQuality() : '';
        } catch (e) {}
        ticks += 1;
        if ((actual && actual !== startActual) || actual === target) {
          report(true);
          clearQualityWatch();
          return;
        }
        if (Date.now() - startedAt > 2200 || ticks >= 18) {
          clearQualityWatch();
        }
      }, 120);
    }
    function resetAppliedQualityState() {
      bridge.qualityAppliedKey = '';
      bridge.qualityTarget = '';
      bridge.autoApplied = false;
      bridge.autoQualityVideoId = '';
      bridge.autoQualityLevel = '';
      bridge.autoQualityAt = 0;
      bridge.autoQualityStarvingSince = 0;
      bridge.autoQualityBlockedUntil = 0;
      bridge.autoRangeKey = '';
      bridge.lastAutoQualityAt = 0;
      bridge.qualityRetryCount = 0;
      clearQualityRetry();
      clearQualityWatch();
    }
    function qualityHeight(level) {
      if (!level) return 0;
      if (level === 'highres') return 4320;
      return QUALITY_HEIGHTS[level] || 0;
    }
    // 手机版 YouTube 网页（m.youtube.com）原生 auto 在未登录的小窗 WebView 里会
    // 长期停在 360P 不回升。自动档改成给原生播放器设置「画质范围」：
    // 下限 720P（网速很低时 480P）、上限为当前视频最高可用档（最高到 4K）。
    // 范围内由 YouTube 原生 ABR 自己无缝升降档；不再像固定档那样反复调用
    // setPlaybackQualityRange(level, level) 触发流重建，从而避免播放中一次次
    // 闪回缓冲/0:00，也不会把原生 auto 锁死在 360P。
    var AUTO_QUALITY_ORDER = [
      'tiny', 'small', 'medium', 'large', 'hd720', 'hd1080', 'hd1440', 'hd2160', 'hd2880', 'highres'
    ];
    function readBandwidthEstimate(){
      // YouTube 把平滑带宽估计存成 localStorage: yt-player-bandwidth
      // {"data":"{\"byterate\":4932405,...}"}，单位约 bytes/s。
      try {
        var raw = localStorage.getItem('yt-player-bandwidth');
        if (!raw) return 0;
        var outer = JSON.parse(raw);
        var inner = outer && outer.data ? JSON.parse(outer.data) : outer;
        return Number(inner && inner.byterate) || 0;
      } catch (e) {
        return 0;
      }
    }
    function enforceAutoQuality() {
      if (isAdShowing()) return;
      var p = getPlayer();
      var v = getVideo();
      if (!p || !v) return;
      var available = [];
      try { available = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : []; } catch (e) {}
      available = available || [];
      var levels = [];
      for (var i = 0; i < AUTO_QUALITY_ORDER.length; i++) {
        if (available.indexOf(AUTO_QUALITY_ORDER[i]) >= 0) levels.push(AUTO_QUALITY_ORDER[i]);
      }
      if (!levels.length) return;
      var videoIdNow = currentVideoId(p) || 'pending';
      var rate = readBandwidthEstimate();
      var minHeight = rate > 0 && rate < 700000 ? 480 : 720;
      var minIdx = 0;
      for (var s = 0; s < levels.length; s++) {
        if (qualityHeight(levels[s]) <= minHeight) minIdx = s;
      }
      var minLevel = levels[minIdx];
      var maxLevel = levels[levels.length - 1];
      var key = videoIdNow + '|' + minLevel + '|' + maxLevel;
      if (bridge.autoRangeKey === key) return;
      bridge.autoRangeKey = key;
      bridge.autoQualityVideoId = videoIdNow;
      bridge.autoQualityLevel = maxLevel;
      try {
        if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(minLevel, maxLevel);
      } catch (e) {}
    }
    function currentVideoId(p) {
      try {
        return p.getVideoData && p.getVideoData().video_id ? p.getVideoData().video_id : '';
      } catch (e) {
        return '';
      }
    }
    // 把一个偏好翻译成一次 YouTube 原生选档；返回 true 表示本轮已处理完成。
    // 自动档只发一次原生 Auto；固定档/手选只点一次目标档位，之后全交给 YouTube。
    function applyNativeQuality(pref) {
      var p = getPlayer();
      if (!p) return false;
      if (pref === 'auto') {
        enforceAutoQuality();
        bridge.qualityTarget = bridge.autoQualityLevel || '';
        return true;
      }
      var vid = currentVideoId(p);
      if (vid && bridge.qualityVideoId && vid !== bridge.qualityVideoId) {
        resetAppliedQualityState();
      }
      if (vid) bridge.qualityVideoId = vid;
      var key = (vid || '') + '|' + pref;
      if (bridge.qualityAppliedKey === key) return true;
      var available = [];
      try {
        available = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : [];
      } catch (e) {}
      available = available || [];
      if (!available.length) return false;
      sendAvailableQualities(false, available);
      var target = pickQualityTarget(pref, available);
      bridge.qualityTarget = target || '';
      if (!target) {
        bridge.qualityAppliedKey = key;
        return true;
      }
      var current = '';
      try {
        current = p.getPlaybackQuality ? p.getPlaybackQuality() : '';
      } catch (e) {}
      if (current !== target) {
        try {
          if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(target, target);
        } catch (e) {}
        try {
          if (p.setPlaybackQuality) p.setPlaybackQuality(target);
        } catch (e) {}
      }
      bridge.qualityAppliedKey = key;
      return true;
    }
    function enforceQualityIfNeeded() {
      if (!bridge.alive) return;
      var manual = bridge.manualQualityPref || '';
      var globalPref = bridge.globalQualityPref || 'auto';
      var effective = manual || globalPref;
      bridge.qualityPref = effective;
      var done = applyNativeQuality(effective);
      if (done) {
        bridge.qualityRetryCount = 0;
        clearQualityRetry();
      } else {
        scheduleQualityRetry();
      }
      return done;
    }
    window.__kiss = {
      play: function(){
        clearPauseAt();
        bridge.userPaused = false;
        bridge.wantPlay = true;
        var v = getVideo();
        if (v) v.__kissUserPaused = false;
        maybeStart(v);
        scheduleAudio(260);
        setTimeout(ensureAudio, 1000);
        return true;
      },
      pause: function(){
        clearPauseAt();
        bridge.userPaused = true;
        bridge.wantPlay = false;
        if (bridge.startTimer) {
          clearTimeout(bridge.startTimer);
          bridge.startTimer = null;
        }
        var v = getVideo();
        if (v) {
          v.__kissUserPaused = true;
          try { v.pause(); } catch(e) {}
        }
        return true;
      },
      resume: function(){
        if (bridge.userPaused) return true;
        bridge.wantPlay = true;
        var v = getVideo();
        if (!v) return true;
        maybeStart(v);
        scheduleAudio(180);
        setTimeout(function(){ report(true); }, 80);
        return true;
      },
      toggle: function(){
        var v = getVideo();
        if (!v) return true;
        if (v.paused || v.ended) {
          window.__kiss.play();
        } else {
          window.__kiss.pause();
        }
        setTimeout(function(){ report(true); }, 80);
        return true;
      },
      seek: function(seconds){
        clearPauseAt();
        seekPlayerTo(seconds);
        return true;
      },
      pauseAt: function(seconds){
        var target = Number(seconds);
        if (!isFinite(target) || target < 0) {
          clearPauseAt();
          return true;
        }
        clearPauseAt();
        bridge.pauseAtTarget = target;
        bridge.pauseAtTimer = setInterval(function(){
          if (!bridge.alive || bridge.userPaused || !bridge.wantPlay) {
            clearPauseAt();
            return;
          }
          var v = getVideo();
          if (!v) return;
          if (v.ended) {
            clearPauseAt();
            report(true);
            return;
          }
          var now = Number(v.currentTime) || 0;
          if (!bridge.pauseAtSawBeforeEnd) {
            // A seek may not have landed yet. If currentTime is still past the
            // target, wait for it to drop back before considering a pause.
            if (now > target) return;
            bridge.pauseAtSawBeforeEnd = true;
          }
          if (now < target) return;
          clearPauseAt();
          window.__kiss.pause();
          send({ type: 'cue-ended', current: now, cueEnd: target });
        }, 16);
        return true;
      },
      rate: function(rate){ var v=getVideo(); try{ if(v)v.playbackRate=Number(rate)||1; }catch(e){}; return true; },
      // 播放页弹层手选画质：只覆盖当前这次播放，等价于在 YouTube 原生菜单点一次档位。
      quality: function(pref){
        var next = String(pref || 'auto');
        var nextManual = next === 'auto' ? '' : next;
        var before = bridge.manualQualityPref || bridge.globalQualityPref || 'auto';
        bridge.manualQualityPref = nextManual;
        var after = nextManual || bridge.globalQualityPref || 'auto';
        if (after !== before) {
          resetAppliedQualityState();
        }
        enforceQualityIfNeeded();
        startQualityWatch(bridge.qualityTarget || after);
        setTimeout(function(){ report(true); }, 150);
        return true;
      },
      // 全局播放设置（「我的 → 播放设置」）下发画质偏好。
      qualitySettings: function(pref){
        var nextGlobal = String(pref || 'auto');
        var changed = (bridge.globalQualityPref || 'auto') !== nextGlobal;
        if (!changed) {
          enforceQualityIfNeeded();
          startQualityWatch(bridge.qualityTarget || nextGlobal);
          return true;
        }
        bridge.globalQualityPref = nextGlobal;
        bridge.manualQualityPref = '';
        bridge.qualityPref = nextGlobal;
        resetAppliedQualityState();
        enforceQualityIfNeeded();
        startQualityWatch(bridge.qualityTarget || nextGlobal);
        setTimeout(function(){ report(true); }, 150);
        return true;
      },
      // 播放页打开画质弹层时按需刷新当前可用档位（替代每秒轮询）。
      qualities: function(){
        sendAvailableQualities(true);
        return true;
      },
      mute: function(muted){ var v=getVideo(); try{ if(v)v.muted=!!muted; }catch(e){}; return true; },
      audio: function(){ ensureAudio(); return true; },
      audioTracks: function(){ sendAudioTracks(); return true; },
      audioTrack: function(id){ return setAudioTrackById(id); },
      captions: function(lang, tracks, videoId){
        var requestedId = String(videoId || '');
        if (bridge.captionCache) {
          var cachedId = String(
            bridge.captionCache.videoId || videoIdFromUrl(bridge.captionCache.url) || ''
          );
          var cachedUrl = String(bridge.captionCache.url || '');
          if (
            requestedId &&
            cachedId !== requestedId &&
            cachedUrl.indexOf(requestedId) < 0
          ) {
            bridge.captionCache = null;
          }
        }
        if (bridge.captionCache) {
          var cached = bridge.captionCache;
          bridge.captionCache = null;
          // The WebView may have fetched this caption before React asked for
          // it (pageVideoId was briefly empty / SPA URL lagged). Stamp the
          // requested id now so the new cross-video guard can accept it.
          if (requestedId) cached.videoId = requestedId;
          send(cached);
          return true;
        }
        if (bridge.captionBusy) return true;
        bridge.captionBusy = true;
        bridge.captionVideoId = requestedId;
        var finished = false;
        // The player's own caption download is the only path YouTube still
        // serves without a proof-of-origin token. Give a cold start enough
        // time to reach it instead of failing at 15 seconds.
        var timer = setTimeout(function(){
          if (!finished) fail('timeout');
        }, 25000);
        function finish(payload){
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          bridge.captionBusy = false;
          bridge.captionFinish = null;
          bridge.captionVideoId = '';
          if (payload && requestedId) payload.videoId = requestedId;
          send(payload);
        }
        function fail(reason){
          finish({ type: 'caption-error', reason: String(reason || 'captions-unavailable') });
        }
        bridge.captionFinish = function(payload){
          if (payload) finish(payload);
        };
        // Turn on the player's captions immediately. That makes YouTube
        // request its own (servable) timedtext URL while we try the direct
        // metadata URLs in parallel.
        var activatedEarly = false;
        try { activatedEarly = activateCaptions(lang); } catch(e) {}
        (async function(){
          try {
            var direct = await fetchCaptionTextFromTracks(tracks || []);
            if (finished) return;
            if (direct) {
              var payload = normalizeCaptionPayload(direct.url, direct.text, direct.status);
              if (payload) {
                finish(payload);
                return;
              }
            }
          } catch(e) {}
          var recent = recentTimedtextUrls(videoId, lang);
          for (var i = 0; i < recent.length; i += 1) {
            if (finished) return;
            try {
              var response = await fetch(recent[i], {
                credentials: 'include',
                headers: { Accept: '*/*' }
              });
              var text = await response.text();
              if (response.status === 200 && text && text.trim() && looksLikeCaptionText(text)) {
                var payload = normalizeCaptionPayload(recent[i], text, response.status);
                if (payload) {
                  finish(payload);
                  return;
                }
              }
            } catch(e) {}
          }
          if (finished) return;
          try {
            var cues = await fetchTranscriptFromPage(videoId, lang);
            if (!finished && cues && cues.length) {
              finish({
                type: 'caption-payload',
                source: 'webview-transcript',
                url: 'youtubei/get_transcript',
                cues: cues
              });
              return;
            }
          } catch(e) {}
          if (finished) return;
          var activated = activatedEarly || activateCaptions(lang);
          if (!activated) {
            var tries = 0;
            var tryAgain = function(){
              if (finished) return;
              tries += 1;
              if (activateCaptions(lang)) return;
              if (tries < 4) {
                setTimeout(tryAgain, 500);
                return;
              }
              fail('no-player-captions');
            };
            setTimeout(tryAgain, 500);
          }
        })();
        return true;
      }
    };
    bind();
    var lastHref = location.href;
    document.addEventListener('yt-navigate-finish', function(){
      if (!bridge.alive) return;
      if (location.href !== lastHref) {
        lastHref = location.href;
        bridge.userPaused = false;
        bridge.wantPlay = true;
        bridge.frameReady = false;
        bridge.videoRef = null;
        bridge.captionBusy = false;
        bridge.captionFinish = null;
        bridge.captionVideoId = '';
        if (bridge.problemCheckTimer) {
          clearTimeout(bridge.problemCheckTimer);
          bridge.problemCheckTimer = null;
        }
        bridge.problemCheckCount = 0;
        bridge.problemReported = false;
        var nextVideo = getVideo();
        if (nextVideo) {
          nextVideo.__kissUserPaused = false;
        }
      }
      bindTries = 0;
      scheduleInitialProblemCheck();
      setTimeout(bind, 400);
    }, true);
    scheduleInitialProblemCheck();
  } catch (error) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({type:'problem', reason:'bridge', text:String(error)})); } catch(e) {}
  }
})();
true;
`;
}
