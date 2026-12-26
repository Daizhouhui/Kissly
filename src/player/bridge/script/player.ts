import {
  AUTO_QUALITY_THROTTLE_MS,
  HEARTBEAT_MS,
  PROBLEM_CONFIRM_DELAY_MS,
  PROBLEM_CONFIRM_LIMIT,
  PROBLEM_FIRST_CHECK_MS,
  REPORT_THROTTLE_MS,
} from '../constants';

export function playerSegment(): string {
  return `
    function getPlayer() {
      try {
        return document.getElementById('movie_player') || document.querySelector('.html5-video-player');
      } catch (e) {
        reportError('unknown', 'getPlayer', e);
        return null;
      }
    }
    function getVideo() {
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
            var rect = candidate.getBoundingClientRect ? candidate.getBoundingClientRect() : { width: 0, height: 0 };
            var area = Math.max(0, rect.width) * Math.max(0, rect.height);
            if (area > bestArea) {
              bestArea = area;
              best = candidate;
            }
          }
          if (best) return best;
        }
      } catch (e) {
        reportError('unknown', 'getVideo', e);
      }
      try {
        return document.querySelector('#movie_player video') || document.querySelector('video');
      } catch (e) {
        reportError('unknown', 'getVideoFallback', e);
        return null;
      }
    }
    function isAdShowing() {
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
      } catch (e) {
        reportError('unknown', 'isAdShowing', e);
      }
      return false;
    }
    function isFrameReady(v) {
      return !!(v && v.readyState >= 2 && v.videoWidth > 0);
    }
    function bufferedRange(v) {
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
      } catch (e) {
        reportError('unknown', 'bufferedRange', e);
        return { start: current, end: current };
      }
    }
    function installPauseGuard(v) {
      if (!v || v.__kissPauseGuarded) return;
      v.__kissPauseGuarded = true;
      var rawPause = v.pause.bind(v);
      v.pause = function () {
        var active = window.__kissBridge;
        var wantsPlay = active && active.alive && active.wantPlay && !active.userPaused;
        var visible = true;
        try { visible = document.visibilityState !== 'hidden'; } catch (e) { visible = true; }
        if (wantsPlay && visible && !v.ended) {
          return;
        }
        return rawPause.apply(v, arguments);
      };
    }
    function announceReady(v) {
      if (!isFrameReady(v) || bridge.frameReady) return;
      bridge.frameReady = true;
      var payload = { v: 1, kind: 'ready' };
      var id = currentVideoId(getPlayer());
      if (id) payload.videoId = id;
      send(payload);
    }
    function applyStart(v) {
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
      } catch (e) {
        reportError('unknown', 'applyStart', e);
      }
    }
    function maybeStart(v) {
      if (!bridge.alive || !v || bridge.userPaused || !bridge.wantPlay) return;
      announceReady(v);
      if (!isFrameReady(v)) {
        if (!bridge.startTimer) {
          bridge.startTimer = setTimeout(function () {
            bridge.startTimer = null;
            var current = getVideo();
            if (current && !bridge.userPaused && bridge.wantPlay && (current.paused || current.ended)) {
              try {
                var fallback = current.play();
                if (fallback && fallback.catch) fallback.catch(function (e) { reportError('unknown', 'fallbackPlay', e); });
              } catch (e) {
                reportError('unknown', 'fallbackPlay', e);
              }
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
          if (result && result.catch) result.catch(function (e) { reportError('unknown', 'play', e); });
        } catch (e) {
          reportError('unknown', 'play', e);
        }
      }
      scheduleAudio(250);
    }
    function report(force) {
      var v = getVideo();
      var p = getPlayer();
      if (!v) return;
      var nowReport = Date.now();
      if (!force && bridge.lastReportAt && nowReport - bridge.lastReportAt < ${REPORT_THROTTLE_MS}) return;
      bridge.lastReportAt = nowReport;
      installPauseGuard(v);
      var quality = '';
      try { quality = p && p.getPlaybackQuality ? p.getPlaybackQuality() : ''; } catch (e) { reportError('unknown', 'getPlaybackQuality', e); }
      var buffer = bufferedRange(v);
      var ad = isAdShowing();
      send({
        v: 1,
        kind: 'tick',
        timeSec: Number(v.currentTime) || 0,
        durationSec: Number(v.duration) || 0,
        bufferedStart: buffer.start,
        bufferedEnd: buffer.end,
        playing: !v.paused && !v.ended,
        ended: !!v.ended,
        ready: isFrameReady(v),
        buffering: !!(!v.paused && !v.ended && (bridge.buffering || v.seeking || v.readyState < 3)),
        rate: Number(v.playbackRate) || 1,
        adPlaying: ad,
        quality: String(quality || ''),
        qualityPref: bridge.qualityPref || 'auto',
        qualitySwitching: Date.now() < (bridge.qualityFastUntil || 0)
      });
      try {
        var effectivePref = bridge.manualQualityPref || bridge.globalQualityPref || 'auto';
        if (bridge.alive && !ad) {
          if (effectivePref === 'auto') {
            var nowAuto = Date.now();
            if (!bridge.lastAutoQualityAt || nowAuto - bridge.lastAutoQualityAt >= ${AUTO_QUALITY_THROTTLE_MS}) {
              bridge.lastAutoQualityAt = nowAuto;
              enforceAutoQuality();
            }
          } else if (bridge.qualityDeferred) {
            var nowDeferred = Date.now();
            if (!bridge.lastAutoQualityAt || nowDeferred - bridge.lastAutoQualityAt >= ${AUTO_QUALITY_THROTTLE_MS}) {
              bridge.lastAutoQualityAt = nowDeferred;
              enforceQualityIfNeeded();
            }
          }
        }
      } catch (e) {
        reportError('quality-apply-failed', 'reportQuality', e);
      }
    }
    function reportVideoProblem(reason) {
      if (bridge.problemReported || !bridge.alive) return;
      var v = getVideo();
      var p = getPlayer();
      var state = -1;
      try { state = p && p.getPlayerState ? p.getPlayerState() : -1; } catch (e) { state = -1; }
      var text = pageText();
      reportProblem(reason || 'missing-video', {
        state: state,
        code: v && v.error ? v.error.code : 0,
        text: text
      });
    }
    function confirmVideoProblem() {
      if (bridge.problemReported || !bridge.alive) return;
      if (hasUnavailableText(pageText())) {
        reportVideoProblem('unavailable-text');
        return;
      }
      var current = getVideo();
      if (current && !current.error) return;
      bridge.problemCheckCount += 1;
      if (bridge.problemCheckCount > ${PROBLEM_CONFIRM_LIMIT}) {
        reportVideoProblem(current ? 'video-error' : 'missing-video');
        return;
      }
      if (bridge.problemCheckTimer) clearTimeout(bridge.problemCheckTimer);
      bridge.problemCheckTimer = setTimeout(function () {
        bridge.problemCheckTimer = null;
        confirmVideoProblem();
      }, ${PROBLEM_CONFIRM_DELAY_MS});
    }
    function scheduleInitialProblemCheck() {
      var href = '';
      try { href = String(location.href); } catch (e) { href = ''; }
      if (bridge.problemCheckUrl === href) return;
      bridge.problemCheckUrl = href;
      setTimeout(function () {
        if (bridge.problemReported || !bridge.alive) return;
        if (hasUnavailableText(pageText())) {
          reportVideoProblem('unavailable-text');
          return;
        }
        var current = getVideo();
        if (current && !current.error) return;
        bridge.problemCheckCount = ${PROBLEM_CONFIRM_LIMIT};
        if (bridge.problemCheckTimer) clearTimeout(bridge.problemCheckTimer);
        bridge.problemCheckTimer = setTimeout(function () {
          bridge.problemCheckTimer = null;
          confirmVideoProblem();
        }, ${PROBLEM_CONFIRM_DELAY_MS});
      }, ${PROBLEM_FIRST_CHECK_MS});
    }
  `;
}

export const PLAYER_HEARTBEAT_MS = HEARTBEAT_MS;
