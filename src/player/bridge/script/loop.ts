import { HEARTBEAT_MS } from '../constants';

export function loopSegment(): string {
  return `
    var bindTries = 0;
    function bind() {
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
        ['timeupdate', 'play', 'playing', 'pause', 'ended', 'durationchange', 'loadedmetadata', 'canplay', 'seeking', 'seeked', 'ratechange', 'resize'].forEach(function (name) {
          v.addEventListener(name, function () {
            if (name === 'seeking') bridge.buffering = true;
            if (name === 'playing' || name === 'pause' || name === 'ended' || name === 'seeked') bridge.buffering = false;
            if (name === 'loadedmetadata' || name === 'canplay' || name === 'playing') {
              enforceQualityIfNeeded();
              sendAvailableQualities();
            }
            report(name !== 'timeupdate');
          });
        });
        v.addEventListener('waiting', function () {
          bridge.buffering = true;
          report(true);
        });
        v.addEventListener('stalled', function () {
          bridge.buffering = true;
          report(true);
        });
        v.addEventListener('canplay', function () {
          bridge.buffering = false;
          report(true);
        });
        v.addEventListener('playing', function () {
          bridge.buffering = false;
          scheduleAudio(180);
          setTimeout(ensureAudio, 900);
        });
        v.addEventListener('loadedmetadata', function () {
          scheduleAudio(180);
        });
        var audioStrikes = 0;
        v.addEventListener('volumechange', function () {
          if (v.muted && audioStrikes < 6) {
            audioStrikes++;
            scheduleAudio(120);
          } else if (!v.muted) {
            audioStrikes = 0;
          }
        });
        v.addEventListener('error', function () {
          bridge.problemCheckCount = 0;
          confirmVideoProblem();
        });
        try { v.playsInline = true; } catch (e) { reportError('unknown', 'playsInline', e); }
        try { v.preload = 'auto'; } catch (e) { reportError('unknown', 'preload', e); }
        report(true);
      }
      bridge.userPaused = bridge.userPaused || !!v.__kissUserPaused;
      if (v.__kissReadyBridge !== bridge) {
        v.__kissReadyBridge = bridge;
        var markReady = function () {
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
        bridge.timer = setInterval(function () { report(false); }, ${HEARTBEAT_MS});
      }
    }
    injectCss();
    bridge.cssTimer = setInterval(injectCss, 3000);
    bind();
    var lastHref = location.href;
    document.addEventListener('yt-navigate-finish', function () {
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
        if (bridge.captionTimer) {
          clearTimeout(bridge.captionTimer);
          bridge.captionTimer = null;
        }
        if (bridge.problemCheckTimer) {
          clearTimeout(bridge.problemCheckTimer);
          bridge.problemCheckTimer = null;
        }
        bridge.problemCheckCount = 0;
        bridge.problemReported = false;
        var nextVideo = getVideo();
        if (nextVideo) nextVideo.__kissUserPaused = false;
      }
      bindTries = 0;
      scheduleInitialProblemCheck();
      setTimeout(bind, 400);
    }, true);
    scheduleInitialProblemCheck();
  `;
}
