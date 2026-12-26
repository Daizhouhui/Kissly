import {
  GESTURE_DOUBLE_WINDOW_MS,
  GESTURE_LONG_PRESS_MS,
  GESTURE_MOVE_CANCEL_PX,
  GESTURE_SEEK_STEP_SEC,
} from '../constants';

export function gesturesSegment(): string {
  return `
    function installGestures(v) {
      if (!v || window.__kissGesturesInstalled) return;
      window.__kissGesturesInstalled = true;
      var longTimer = null;
      var prevRate = null;
      var lastTapAt = 0;
      var lastTapSide = '';
      function clearLong() {
        if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      }
      function endLong() {
        clearLong();
        if (prevRate != null && bridge.alive) {
          var cur = getVideo();
          try { if (cur) cur.playbackRate = prevRate; } catch (e) { reportError('unknown', 'gestureRateRestore', e); }
          prevRate = null;
        }
      }
      function ignoreTarget(target) {
        try {
          return !!(target && target.closest && target.closest('button,a,input,[role="button"],[role="slider"],.ytp-chrome-bottom'));
        } catch (e) {
          reportError('unknown', 'gestureIgnoreTarget', e);
          return false;
        }
      }
      document.addEventListener('touchstart', function (e) {
        if (!bridge.gesturesEnabled || window.__kissGesturesEnabled === false) return;
        if (!e.touches || e.touches.length !== 1 || ignoreTarget(e.target)) return;
        var t = e.touches[0];
        var startX = t.clientX;
        var startY = t.clientY;
        clearLong();
        longTimer = setTimeout(function () {
          longTimer = null;
          var cur = getVideo();
          if (!cur || cur.paused || cur.ended || isAdShowing()) return;
          prevRate = cur.playbackRate || 1;
          try { cur.playbackRate = 2; } catch (e) { reportError('unknown', 'gestureRateHold', e); }
        }, ${GESTURE_LONG_PRESS_MS});
        function onMove(move) {
          if (!move.touches || !move.touches.length) return;
          var m = move.touches[0];
          if (Math.abs(m.clientX - startX) > ${GESTURE_MOVE_CANCEL_PX} || Math.abs(m.clientY - startY) > ${GESTURE_MOVE_CANCEL_PX}) {
            clearLong();
          }
        }
        function onEnd() {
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
          if (side !== 'center' && now - lastTapAt < ${GESTURE_DOUBLE_WINDOW_MS} && side === lastTapSide) {
            try {
              var next = cur.currentTime + (side === 'right' ? ${GESTURE_SEEK_STEP_SEC} : -${GESTURE_SEEK_STEP_SEC});
              var target = Math.max(0, Math.min(cur.duration || next, next));
              seekPlayerTo(target);
              send({ v: 1, kind: 'gesture-seek', side: side, targetSec: target });
            } catch (e) {
              reportError('unknown', 'gestureSeek', e);
            }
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
  `;
}
