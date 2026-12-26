import { SEEK_WATCH_MS } from '../constants';

export function seekSegment(): string {
  return `
    function clearSeekWatch() {
      if (bridge.seekWatchTimer) {
        clearInterval(bridge.seekWatchTimer);
        bridge.seekWatchTimer = null;
      }
      bridge.seekWatchTarget = -1;
      bridge.seekWatchAt = 0;
    }
    function armSeekWatch(target) {
      clearSeekWatch();
      bridge.seekWatchTarget = Math.max(0, Number(target) || 0);
      bridge.seekWatchAt = Date.now();
      bridge.seekWatchTimer = setInterval(function () {
        if (!bridge.alive) { clearSeekWatch(); return; }
        var wanted = bridge.seekWatchTarget;
        if (!isFinite(wanted) || wanted < 0) { clearSeekWatch(); return; }
        var v = getVideo();
        var p = getPlayer();
        if (!v || !p) return;
        if (isAdShowing()) {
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
        if (Date.now() - bridge.seekWatchAt < ${SEEK_WATCH_MS}) return;
        var paused = !!(bridge.userPaused || !bridge.wantPlay);
        clearSeekWatch();
        bridge.buffering = true;
        report(true);
        send({ v: 1, kind: 'seek-stalled', targetSec: wanted, paused: paused });
      }, 350);
    }
    function seekPlayerTo(seconds) {
      var target = Math.max(0, Number(seconds) || 0);
      if (isAdShowing()) {
        reportError('command-rejected', 'seek', 'ad');
        return false;
      }
      var p = getPlayer();
      if (p && typeof p.seekTo === 'function') {
        try {
          p.seekTo(target, true);
          armSeekWatch(target);
          return true;
        } catch (e) {
          reportError('seek-watch-failed', 'seekTo', e);
        }
      }
      var v = getVideo();
      try {
        if (v) v.currentTime = target;
      } catch (e) {
        reportError('seek-watch-failed', 'currentTime', e);
      }
      armSeekWatch(target);
      return true;
    }
  `;
}
