import { PAUSE_AT_INTERVAL_MS } from '../constants';

export function commandsSegment(): string {
  return `
    function clearPauseAt() {
      if (bridge.pauseAtTimer) {
        clearInterval(bridge.pauseAtTimer);
        bridge.pauseAtTimer = null;
      }
      bridge.pauseAtTarget = -1;
      bridge.pauseAtSawBeforeEnd = false;
    }
    window.__kiss = {
      play: function () {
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
      pause: function () {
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
          try { v.pause(); } catch (e) { reportError('unknown', 'pause', e); }
        }
        return true;
      },
      resume: function () {
        if (bridge.userPaused) return true;
        bridge.wantPlay = true;
        var v = getVideo();
        if (!v) return true;
        maybeStart(v);
        scheduleAudio(180);
        setTimeout(function () { report(true); }, 80);
        return true;
      },
      toggle: function () {
        var v = getVideo();
        if (!v) return true;
        if (v.paused || v.ended) window.__kiss.play();
        else window.__kiss.pause();
        setTimeout(function () { report(true); }, 80);
        return true;
      },
      seek: function (seconds) {
        var target = Number(seconds);
        if (!isFinite(target) || target < 0) {
          reportError('command-rejected', 'seek', 'invalid-target');
          return true;
        }
        clearPauseAt();
        seekPlayerTo(target);
        return true;
      },
      pauseAt: function (seconds) {
        var target = Number(seconds);
        if (!isFinite(target) || target < 0) {
          clearPauseAt();
          return true;
        }
        clearPauseAt();
        bridge.pauseAtTarget = target;
        bridge.pauseAtTimer = setInterval(function () {
          if (!bridge.alive || bridge.userPaused || !bridge.wantPlay) {
            clearPauseAt();
            return;
          }
          var v = getVideo();
          if (!v) return;
          if (isAdShowing()) return;
          if (v.ended) {
            clearPauseAt();
            report(true);
            return;
          }
          var now = Number(v.currentTime) || 0;
          if (!bridge.pauseAtSawBeforeEnd) {
            if (now > target) return;
            bridge.pauseAtSawBeforeEnd = true;
          }
          if (now < target) return;
          clearPauseAt();
          window.__kiss.pause();
          send({ v: 1, kind: 'cue-ended', timeSec: now, cueEndSec: target });
        }, ${PAUSE_AT_INTERVAL_MS});
        return true;
      },
      rate: function (rate) {
        var next = Number(rate);
        if (!isFinite(next) || next <= 0) {
          reportError('command-rejected', 'rate', 'invalid-rate');
          return true;
        }
        if (isAdShowing()) {
          reportError('command-rejected', 'rate', 'ad');
          return true;
        }
        var v = getVideo();
        try { if (v) v.playbackRate = next; } catch (e) { reportError('unknown', 'rate', e); }
        return true;
      },
      quality: function (pref) {
        var next = String(pref || 'auto');
        if (!QUALITY_HEIGHTS[next]) {
          reportError('command-rejected', 'quality', 'invalid-pref');
          return true;
        }
        if (isAdShowing()) {
          bridge.manualQualityPref = next === 'auto' ? '' : next;
          bridge.qualityDeferred = true;
          reportError('command-rejected', 'quality', 'ad');
          return true;
        }
        return applyManualQuality(next);
      },
      qualitySettings: function (pref) {
        var next = String(pref || 'auto');
        if (!QUALITY_HEIGHTS[next]) {
          reportError('command-rejected', 'qualitySettings', 'invalid-pref');
          return true;
        }
        return applyGlobalQuality(next);
      },
      qualities: function () {
        sendAvailableQualities(true);
        return true;
      },
      mute: function (muted) {
        var v = getVideo();
        try { if (v) v.muted = !!muted; } catch (e) { reportError('unknown', 'mute', e); }
        return true;
      },
      audio: function () {
        ensureAudio();
        return true;
      },
      audioTracks: function () {
        sendAudioTracks();
        return true;
      },
      audioTrack: function (id) {
        return setAudioTrackById(id);
      },
      captions: function (lang, tracks, videoId) {
        return requestCaptions(lang, tracks, videoId);
      },
      gestures: function (enabled) {
        bridge.gesturesEnabled = !!enabled;
        window.__kissGesturesEnabled = !!enabled;
        return true;
      }
    };
  `;
}
